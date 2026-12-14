import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, ConfigOverrides, FieldDef, OperationDef } from "@admigo/core";
import { createPostgrestAdapter, introspectPostgrest } from "@admigo/core/postgrest";
import { tracked } from "../settled";
import teamflowSpec from "../../../core/test/fixtures/teamflow.postgrest.json" with { type: "json" };

export const TEAMFLOW_BASE_URL = "http://teamflow.test";

type Row = Readonly<Record<string, unknown>>;
export type Tables = Readonly<Record<string, readonly Row[]>>;

export interface TeamflowExtras {
  readonly createOperations?: readonly string[];
  readonly operations?: ConfigOverrides["operations"];
  readonly refuse?: Readonly<Record<string, { readonly status: number; readonly body: unknown }>>;
}

export interface Sent {
  readonly method: string;
  readonly table: string;
  readonly body: unknown;
}

const EMBED = /^(\w+):(\w+)(!inner)?\(\)$/;

function joined(row: Row, tables: Tables, params: URLSearchParams): boolean {
  for (const part of (params.get("select") ?? "").split(",")) {
    const [, alias, junction, inner] = EMBED.exec(part) ?? [];
    if (alias === undefined || junction === undefined) continue;
    const own = new URLSearchParams(
      [...params]
        .filter(([key]) => key.startsWith(`${alias}.`))
        .map(([key, value]) => [key.slice(alias.length + 1), value]),
    );
    const links = (tables[junction] ?? []).filter(
      (link) => Object.values(link).includes(row["id"]) && matches(link, own),
    );
    const empty = params.get(alias) === "is.null";
    if ((inner !== undefined && links.length === 0) || (empty && links.length > 0)) return false;
  }
  return true;
}

function matches(row: Row, params: URLSearchParams): boolean {
  for (const [key, condition] of params) {
    if (["select", "limit", "offset", "order"].includes(key) || key.includes(".")) continue;
    const [op, ...rest] = condition.split(".");
    const value = rest.join(".");
    const cell = String(row[key] ?? "");
    if (op === "eq" && cell !== value) return false;
    if (
      op === "in" &&
      !value
        .slice(1, -1)
        .split(",")
        .map((part) => part.replaceAll('"', ""))
        .includes(cell)
    )
      return false;
  }
  return true;
}

export function teamflowAdmin(
  tables: Tables,
  sent: Sent[] = [],
  fields: Readonly<Record<string, Readonly<Record<string, Partial<FieldDef>>>>> = {},
  added: Readonly<Record<string, readonly FieldDef[]>> = {},
  hidden: Readonly<Record<string, readonly string[]>> = {},
  hold: (table: string) => Promise<void> = async () => undefined,
  extras: TeamflowExtras = {},
): Admin {
  const { config: generated } = introspectPostgrest(teamflowSpec, {
    baseUrl: TEAMFLOW_BASE_URL,
    resources: {
      tasks: {
        foreignKeys: [
          {
            columns: ["organization_id", "project_id"],
            resource: "projects",
            referencedColumns: ["organization_id", "id"],
          },
          { columns: ["created_by"], resource: "profiles", referencedColumns: ["id"] },
        ],
      },
      task_labels: {
        foreignKeys: [
          {
            columns: ["organization_id", "task_id"],
            resource: "tasks",
            referencedColumns: ["organization_id", "id"],
          },
          {
            columns: ["organization_id", "label_id"],
            resource: "labels",
            referencedColumns: ["organization_id", "id"],
          },
        ],
      },
      comments: {
        foreignKeys: [
          {
            columns: ["organization_id", "task_id"],
            resource: "tasks",
            referencedColumns: ["organization_id", "id"],
          },
          { columns: ["author_id"], resource: "profiles", referencedColumns: ["id"] },
        ],
      },
    },
  });
  const created: OperationDef[] = (extras.createOperations ?? []).map((table) => ({
    id: `${table}.create`,
    method: "post",
    path: `/${table}`,
    label: `Create ${table}`,
    tags: [],
    scope: "collection",
    params: [],
    resource: table,
    crud: "create",
  }));
  const withAdded = {
    ...generated,
    operations: [...generated.operations, ...created],
    resources: generated.resources.map((resource) => ({
      ...resource,
      fields: [...resource.fields, ...(added[resource.name] ?? [])],
    })),
  };
  const config = resolveConfig(withAdded, {
    resources: {
      ...Object.fromEntries(
        [...new Set([...Object.keys(fields), ...Object.keys(hidden)])].map((name) => [
          name,
          { fields: fields[name] ?? {}, hiddenFields: hidden[name] ?? [] },
        ]),
      ),
      profiles: { fields: { avatar_url: { type: "image" } } },
    },
    ...(extras.operations === undefined ? {} : { operations: extras.operations }),
  });
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const table = url.pathname.slice(1);
    if (request.method === "PATCH") {
      const body: unknown = await request.json();
      sent.push({ method: request.method, table, body });
      const current = (tables[table] ?? []).find((row) => matches(row, url.searchParams));
      return Response.json([{ ...current, ...(typeof body === "object" ? body : {}) }], {
        headers: { "Content-Range": "0-0/1" },
      });
    }
    const refused = request.method === "POST" ? extras.refuse?.[table] : undefined;
    if (refused !== undefined) return Response.json(refused.body, { status: refused.status });
    if (request.method !== "GET") {
      const body: unknown = await request.json();
      sent.push({ method: request.method, table, body });
      return Response.json([{ id: `${table}-new`, ...(typeof body === "object" ? body : {}) }], {
        status: 201,
        headers: { "Content-Range": "*/1" },
      });
    }
    await hold(table);
    const rows = (tables[table] ?? []).filter(
      (row) => matches(row, url.searchParams) && joined(row, tables, url.searchParams),
    );
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? rows.length);
    const page = rows.slice(offset, offset + limit);
    return Response.json(page, {
      headers: {
        "Content-Range":
          page.length === 0
            ? `*/${rows.length}`
            : `${offset}-${offset + page.length - 1}/${rows.length}`,
      },
    });
  };
  return createAdmin(config, {
    adapter: createPostgrestAdapter(config, { fetch: tracked(fetch) }),
  });
}
