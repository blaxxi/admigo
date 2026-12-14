import type { ConfigIssue, GeneratedConfig } from "../config/types.js";
import type { OperationDef, RelationDef, ResourceDef } from "../model/index.js";
import { AdminError } from "../errors.js";
import { fields, issue, object } from "./schema.js";
import type { ForeignKey, PostgrestIntrospectionOptions, ResourceOptions } from "./types.js";
import { labelFromName } from "../primitives/name.js";

interface Introspection {
  readonly config: GeneratedConfig;
  readonly issues: readonly ConfigIssue[];
  readonly resources: Readonly<Record<string, ResourceOptions>>;
}

function dereference(value: unknown, spec: Record<string, unknown>): Record<string, unknown> {
  const node = object(value);
  const ref = node["$ref"];
  if (typeof ref !== "string" || !ref.startsWith("#/")) return node;
  let target: unknown = spec;
  for (const part of ref.slice(2).split("/"))
    target = object(target)[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  return object(target);
}

function rpc(
  path: string,
  raw: unknown,
  spec: Record<string, unknown>,
  issues: ConfigIssue[],
): OperationDef | undefined {
  const post = object(object(raw)["post"]);
  if (!Object.hasOwn(object(raw), "post")) return undefined;
  const name = path.slice(5);
  const params = Array.isArray(post["parameters"]) ? post["parameters"] : [];
  const body = params.map((p) => dereference(p, spec)).find((p) => p["in"] === "body");
  const args = fields(dereference(body?.["schema"], spec), name, issues, 0, false);
  return {
    id: name,
    method: "post",
    path,
    label: labelFromName(name),
    tags: ["rpc"],
    params: [],
    scope: "other",
    body: {
      contentTypes: ["application/json"],
      fields: args,
      fieldsByContentType: { "application/json": args },
      required: body?.["required"] === true,
    },
  };
}

function schemaKey(
  spec: Record<string, unknown>,
  name: string,
  opts: PostgrestIntrospectionOptions,
): readonly string[] {
  return (
    opts.resources?.[name]?.primaryKey ??
    Object.entries(object(object(object(spec["definitions"])[name])["properties"]))
      .filter(([, raw]) => String(object(raw)["description"] ?? "").includes("<pk/>"))
      .map(([name]) => name)
  );
}

function foreignKeysOf(
  spec: Record<string, unknown>,
  name: string,
  properties: Record<string, unknown>,
  opts: PostgrestIntrospectionOptions,
  issues: ConfigIssue[],
): readonly ForeignKey[] {
  const annotated: ForeignKey[] = Object.entries(properties).flatMap(([column, raw]) => {
    const match = /<fk table=['"]([^'"]+)['"] column=['"]([^'"]+)['"]\/>/.exec(
      String(object(raw)["description"] ?? ""),
    );
    const [, resource, referenced] = match ?? [];
    return resource !== undefined && referenced !== undefined
      ? [{ columns: [column], resource, referencedColumns: [referenced] }]
      : [];
  });
  const foreignKeys = opts.resources?.[name]?.foreignKeys ?? annotated;
  for (const fk of foreignKeys) {
    const targetKey = schemaKey(spec, fk.resource, opts);
    if (
      fk.columns.length === 0 ||
      fk.columns.length !== fk.referencedColumns.length ||
      !targetKey.length ||
      !targetKey.every((col) => fk.referencedColumns.includes(col))
    )
      issues.push(
        issue(
          name,
          fk.columns[0] ?? "",
          "Foreign key does not identify a known primary key; configure embedding explicitly.",
        ),
      );
  }
  return foreignKeys;
}

function resourceFieldsOf(
  spec: Record<string, unknown>,
  schema: Record<string, unknown>,
  name: string,
  primaryKey: readonly string[],
  foreignKeys: readonly ForeignKey[],
  opts: PostgrestIntrospectionOptions,
  issues: ConfigIssue[],
) {
  return fields(schema, name, issues).map((field) => {
    const fk = foreignKeys.find((key) => {
      const [parentKey, ...rest] = schemaKey(spec, key.resource, opts);
      return (
        key.columns.length === key.referencedColumns.length &&
        parentKey !== undefined &&
        rest.length === 0 &&
        key.columns[key.referencedColumns.indexOf(parentKey)] === field.name
      );
    });
    if (
      !fk &&
      field.name.endsWith("_id") &&
      !primaryKey.includes(field.name) &&
      !foreignKeys.some((key) => key.columns.includes(field.name))
    )
      issues.push(
        issue(
          name,
          field.name,
          "Foreign key metadata is absent, possibly a composite constraint; configure foreignKeys explicitly.",
        ),
      );
    return fk
      ? {
          ...field,
          type: "relation" as const,
          relation: {
            kind: "belongsTo" as const,
            resource: fk.resource,
            embedding: "id" as const,
          },
        }
      : field;
  });
}

function relationsOf(
  r: ResourceDef,
  resources: readonly ResourceDef[],
  settings: Readonly<Record<string, ResourceOptions>>,
  issues: ConfigIssue[],
): RelationDef[] {
  const relations: RelationDef[] = [];
  let compositeParentReported = false;
  for (const child of resources) {
    const info = settings[child.name] ?? {};
    for (const fk of info.foreignKeys ?? []) {
      if (fk.resource !== r.name) continue;

      if ((settings[r.name]?.primaryKey?.length ?? 0) !== 1) {
        if (!compositeParentReported) {
          issues.push(
            issue(
              r.name,
              "",
              "Reverse relations for composite parent keys require explicit embedding.",
            ),
          );
          compositeParentReported = true;
        }
        continue;
      }
      const foreignKey = fk.columns[fk.referencedColumns.indexOf(r.idField)];
      if (!foreignKey || fk.columns.length !== fk.referencedColumns.length) continue;
      relations.push({
        name: `${child.name}_${foreignKey}`,
        label: child.label,
        resource: child.name,
        foreignKey,
        kind: "hasMany",
      });
      const key = info.primaryKey ?? [];
      for (const other of info.foreignKeys ?? []) {
        if (
          other === fk ||
          other.resource === r.name ||
          !resources.some((r) => r.name === other.resource)
        )
          continue;
        if (
          key.length < 2 ||
          !key.every((col) => fk.columns.includes(col) || other.columns.includes(col))
        )
          continue;
        relations.push({
          name: `${other.resource}_via_${child.name}`,
          label: labelFromName(other.resource),
          resource: other.resource,
          foreignKey,
          kind: "manyToMany",
          through: child.name,
          pivot: child.fields.filter((f) => !key.includes(f.name) && f.name !== "_postgrestId"),
        });
      }
    }
  }
  return relations;
}

export function introspectPostgrest(
  input: unknown,
  opts: PostgrestIntrospectionOptions,
): Introspection {
  const spec = object(input);
  if (spec["swagger"] !== "2.0" || !spec["paths"] || !spec["definitions"])
    throw new AdminError("unsupported", "Expected a PostgREST OpenAPI 2 document", {
      delivery: "notSent",
    });
  const issues: ConfigIssue[] = [];
  const settings: Record<string, ResourceOptions> = {};
  const resources: ResourceDef[] = [];
  const operations: OperationDef[] = [];
  const paths = Object.entries(object(spec["paths"])).sort(([a], [b]) => a.localeCompare(b));
  for (const [path, raw] of paths) {
    if (path.startsWith("/rpc/")) {
      const op = rpc(path, raw, spec, issues);
      if (op) operations.push(op);
      continue;
    }
    if (!/^\/[^/]+$/.test(path)) continue;
    const name = path.slice(1);
    const route = object(raw);
    const schema = object(object(spec["definitions"])[name]);
    if (!schema["properties"]) continue;
    const properties = object(schema["properties"]);
    const primaryKey = schemaKey(spec, name, opts);
    const foreignKeys = foreignKeysOf(spec, name, properties, opts, issues);
    settings[name] = {
      primaryKey,
      foreignKeys,
      jsonFields: Object.entries(properties)
        .filter(([, raw]) => ["json", "jsonb"].includes(String(object(raw)["format"])))
        .map(([name]) => name),
    };
    if (primaryKey.length === 0)
      issues.push(
        issue(
          name,
          "",
          "No primary key is exposed; member reads and writes are disabled. Configure primaryKey explicitly.",
        ),
      );
    const resourceFields = resourceFieldsOf(
      spec,
      schema,
      name,
      primaryKey,
      foreignKeys,
      opts,
      issues,
    );
    if (primaryKey.length > 1)
      resourceFields.push({
        name: "_postgrestId",
        label: "Key",
        type: "string",
        nullable: false,
        required: false,
        readOnly: true,
        sortable: false,
        filterOps: ["eq", "in"],
      });
    resources.push({
      name,
      label: labelFromName(name),
      path,
      idField: primaryKey.length > 1 ? "_postgrestId" : (primaryKey[0] ?? "id"),
      key: primaryKey,
      origin: "openapi",
      fields: resourceFields,
      operations: {
        list: Object.hasOwn(route, "get"),
        get: primaryKey.length > 0 && Object.hasOwn(route, "get"),
        create: Object.hasOwn(route, "post"),
        update: primaryKey.length > 0 && Object.hasOwn(route, "patch"),
        delete: primaryKey.length > 0 && Object.hasOwn(route, "delete"),
      },
    });
  }
  const withRelations = resources.map((r): ResourceDef => ({
    ...r,
    relations: relationsOf(r, resources, settings, issues),
  }));
  issues.push(
    issue(
      "",
      "",
      "OpenAPI exposes grants, not per-user RLS, CHECK constraints or trigger permissions. RLS remains authoritative.",
    ),
  );
  return {
    config: {
      version: 1,
      dataSource: {
        kind: "postgrest",
        baseUrl: opts.baseUrl,
        specUrl: opts.specUrl ?? `${opts.baseUrl.replace(/\/$/, "")}/`,
      },
      resources: withRelations,
      operations,
    },
    issues,
    resources: settings,
  };
}
