import { beforeAll, describe, expect, it } from "vitest";
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { teamflowPostgrestResources } from "./example-resources.js";
import type { PlainRecord } from "../../src/model/index.js";
import {
  authenticate,
  authUrl,
  cleanupLabels,
  client,
  createPostgrestAdapter,
  matching,
  org,
  otherOrg,
  query,
  raw,
  resource,
  restUrl,
  running,
  schema,
  seedLabels,
  signIn,
  tag,
} from "./live.js";

const tasks = resource("tasks");
const labels = resource("labels");

describe.skipIf(!running)("PostgREST Teamflow RLS integration", () => {
  beforeAll(authenticate, 30000);

  it("should_introspect_relations_when_authenticated_live_metadata_is_configured", async () => {
    const response = await raw("/");
    expect(response.ok).toBe(true);
    const live = introspectPostgrest(await response.json(), {
      baseUrl: restUrl,
      resources: teamflowPostgrestResources,
    });
    expect(live.config.resources.map((r) => r.name).sort()).toEqual(
      schema.config.resources.map((r) => r.name).sort(),
    );
    expect(live.config.operations.map((o) => o.id).sort()).toEqual(
      schema.config.operations.map((o) => o.id).sort(),
    );
    expect(
      live.config.resources
        .find((r) => r.name === "tasks")
        ?.fields.find((f) => f.name === "project_id")?.relation,
    ).toMatchObject({ resource: "projects" });
  });

  it.each(["owner", "member", "viewer"])("should_isolate_reads_when_role_is_%s", async (role) => {
    const a = client(role);
    const own = await a.list(tasks, {
      ...query,
      filters: [{ field: "organization_id", op: "eq", value: org }],
    });
    expect(own.items).toHaveLength(5);
    expect(own.total).toBe(600);
    expect(own.items.every((row) => row["organization_id"] === org)).toBe(true);
    expect(
      await a.list(tasks, {
        ...query,
        filters: [{ field: "organization_id", op: "eq", value: otherOrg }],
      }),
    ).toEqual({ items: [], total: 0 });
  });

  it("should_return_exact_totals_when_no_count_option_is_configured", async () => {
    const response = await raw("/tasks?select=id&limit=0", "owner", {
      headers: { Prefer: "count=exact" },
    });
    expect(response.ok).toBe(true);
    const total = Number(response.headers.get("content-range")!.split("/")[1]);
    expect(total).toBe(600);
    expect((await client("owner").list(tasks, query)).total).toBe(total);
  });

  it("should_aggregate_in_one_request_when_the_server_enables_aggregates", async () => {
    const owner = client("owner", { aggregates: true });
    const [{ total }, byStatus, byWeek, [average], [weighted], [counted]] = await Promise.all([
      owner.list(tasks, query),
      owner.aggregate(tasks, { metric: { fn: "count" }, groupBy: { field: "status" } }),
      owner.aggregate(tasks, {
        metric: { fn: "count" },
        groupBy: { field: "created_at", bucket: "week" },
      }),
      owner.aggregate(tasks, { metric: { fn: "avg", field: "estimate" } }),
      owner.aggregate(tasks, { metric: { fn: "sum", field: "estimate" } }),
      owner.aggregate(tasks, { metric: { fn: "count", field: "estimate" } }),
    ]);
    const sumOf = (buckets: readonly { value: number }[]) =>
      buckets.reduce((sum, bucket) => sum + bucket.value, 0);
    expect(sumOf(byStatus)).toBe(total);
    expect(sumOf(byWeek)).toBe(total);
    expect(byWeek.every(({ key }) => new Date(`${key}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
    expect(byWeek.map(({ key }) => key)).toEqual(byWeek.map(({ key }) => key).sort());
    expect(average!.value).toBeCloseTo(weighted!.value / counted!.value);
  });

  it("should_reject_viewer_insert_when_rls_denies_writes", async () => {
    await expect(
      client("viewer").create(labels, {
        organization_id: org,
        name: `${tag()} rejected`,
        color: "#112233",
      }),
    ).rejects.toMatchObject({ kind: "forbidden", status: 403, delivery: "answered" });
  });

  it("should_return_foreign_ids_as_missing_when_get_many_crosses_organizations", async () => {
    const own = (await client("owner").list(tasks, query)).items[0]!;
    const foreign = (await client("outsider").list(tasks, query)).items[0]!;
    expect(
      await client("owner").getMany(tasks, [String(own["id"]), String(foreign["id"])]),
    ).toEqual({ records: [own], missing: [foreign["id"]] });
  });

  it("should_preserve_rows_when_member_single_and_bulk_writes_are_blocked", async () => {
    const prefix = tag();
    const records = await seedLabels(prefix);
    const ids = records.map((row) => String(row["id"]));
    const owner = client("owner"),
      member = client("member");
    try {
      await expect(member.update(labels, ids[0]!, { color: "#445566" })).rejects.toMatchObject({
        kind: "notFound",
        delivery: "answered",
      });
      expect(await owner.get(labels, ids[0]!)).toEqual(records[0]);
      await expect(
        member.deleteMany(labels, { kind: "query", query: matching(prefix), except: [] }),
      ).rejects.toMatchObject({ kind: "forbidden", delivery: "answered" });
      expect((await owner.getMany(labels, ids)).records).toEqual(records);
      const result = await member.updateMany(labels, { kind: "ids", ids }, { color: "#445566" });
      expect(result.succeeded).toEqual([]);
      expect(result.unconfirmed).toEqual([]);
      expect(result.failed.map((failure) => failure.id)).toEqual(ids);
      expect(result.failed.every((failure) => failure.error.kind === "notFound")).toBe(true);
      expect((await owner.getMany(labels, ids)).records).toEqual(records);
    } finally {
      await cleanupLabels(prefix);
    }
  });

  it("should_confirm_owner_crud_when_ids_are_uppercase_uuids", async () => {
    const prefix = tag();
    const records = await seedLabels(prefix);
    const a = client("owner"),
      ids = records.map((row) => String(row["id"]));
    try {
      expect(await a.get(labels, ids[0]!.toUpperCase())).toEqual(records[0]);
      expect(await a.update(labels, ids[0]!.toUpperCase(), { color: "#abcdef" })).toMatchObject({
        id: ids[0],
        color: "#abcdef",
      });
      expect((await a.get(labels, ids[0]!))["color"]).toBe("#abcdef");
      const selection = {
        kind: "query" as const,
        query: { ...matching(prefix), page: { kind: "offset" as const, page: 9, perPage: 1 } },
        except: [ids[2]!],
      };
      expect(
        (await a.updateMany(labels, selection, { color: "#445566" })).succeeded.toSorted(),
      ).toEqual(ids.slice(0, 2).sort());
      expect((await a.get(labels, ids[2]!))["color"]).toBe("#112233");
      expect((await a.deleteMany(labels, selection)).succeeded.toSorted()).toEqual(
        ids.slice(0, 2).sort(),
      );
      expect((await a.getMany(labels, ids)).missing.toSorted()).toEqual(ids.slice(0, 2).sort());
    } finally {
      await cleanupLabels(prefix);
    }
  });

  it("should_enforce_max_selectable_when_a_bulk_query_matches_too_many_rows", async () => {
    const prefix = tag();
    const records = await seedLabels(prefix);
    const bounded = { ...labels, bulk: { maxSelectable: 2 } };
    try {
      await expect(
        client("owner").updateMany(
          bounded,
          { kind: "query", query: matching(prefix), except: [] },
          { color: "#abcdef" },
        ),
      ).rejects.toMatchObject({ kind: "validation", delivery: "notSent" });
      expect(
        (
          await client("owner").getMany(
            labels,
            records.map((r) => String(r["id"])),
          )
        ).records,
      ).toEqual(records);
    } finally {
      await cleanupLabels(prefix);
    }
  });

  it("should_rollback_bulk_writes_when_selection_widens_after_the_exact_count", async () => {
    const prefix = tag();
    const records = await seedLabels(prefix, 2);
    const logs: string[] = [];
    let widened: PlainRecord | undefined;
    const a = client("owner", {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        logs.push(new Headers(init?.headers).get("Prefer") ?? "");
        const response = await fetch(input, init);
        if (
          init?.method === "GET" &&
          url.pathname === "/labels" &&
          url.searchParams.get("limit") === "0" &&
          !widened
        )
          widened = await client("owner").create(labels, {
            organization_id: org,
            name: `${prefix} widened`,
            color: "#112233",
          });
        return response;
      },
    });
    try {
      await expect(
        a.updateMany(
          labels,
          { kind: "query", query: matching(prefix), except: [] },
          { color: "#abcdef" },
        ),
      ).rejects.toMatchObject({ kind: "conflict", delivery: "answered" });
      expect(widened).toBeDefined();
      expect(logs).toContain("return=representation,count=exact,handling=strict,max-affected=2");
      const after = await client("owner").list(labels, matching(prefix));
      expect(after.items).toHaveLength(3);
      expect(after.items.every((r) => r["color"] === "#112233")).toBe(true);
      expect(
        (
          await client("owner").getMany(
            labels,
            records.map((r) => String(r["id"])),
          )
        ).records,
      ).toEqual(records);
    } finally {
      await cleanupLabels(prefix);
    }
  });

  it.each(["*", "%", "_", "\\"])(
    "should_match_literal_patterns_when_input_contains_%s",
    async (literal) => {
      const prefix = tag();
      const a = client("owner");
      try {
        const exact = await a.create(labels, {
          organization_id: org,
          name: `${prefix} a${literal}b`,
          color: "#112233",
        });
        await a.create(labels, { organization_id: org, name: `${prefix} aXb`, color: "#112233" });
        await a.create(labels, {
          organization_id: org,
          name: `${prefix} a%b decoy`,
          color: "#112233",
        });
        for (const op of ["contains", "startsWith"] as const) {
          const result = await a.list(labels, {
            ...query,
            filters: [{ field: "name", op, value: `${prefix} a${literal}b` }],
          });
          expect(result.items.map((r) => r["id"])).toEqual(
            literal === "%" ? expect.arrayContaining([exact["id"]]) : [exact["id"]],
          );
          if (literal === "%") expect(result.items).toHaveLength(2);
        }
      } finally {
        await cleanupLabels(prefix);
      }
    },
  );

  it("should_search_multiple_words_when_the_user_enters_websearch_text", async () => {
    const a = client("owner", { resources: { tasks: { search: { field: "title" } } } });
    const expected = await raw("/tasks?select=id&title=wfts.design%20review&limit=1000", "owner", {
      headers: { Prefer: "count=exact" },
    });
    expect(expected.ok).toBe(true);
    const expectedRows = (await expected.json()) as PlainRecord[];
    const actual = await a.list(tasks, {
      ...query,
      search: "design review",
      page: { kind: "offset", page: 1, perPage: 1000 },
    });
    expect(actual.total).toBe(expectedRows.length);
    expect(actual.items.map((r) => r["id"]).sort()).toEqual(
      expectedRows.map((r) => r["id"]).sort(),
    );
  });

  it("should_embed_task_project_labels_and_comments_when_tenant_foreign_keys_are_configured", async () => {
    const prefix = tag();
    const a = client("owner");
    const task = (await a.list(tasks, query)).items[0]!;
    const created = await seedLabels(prefix, 1);
    const pivot = resource("task_labels");
    let pivotId: string | undefined;
    try {
      const row = await a.create(pivot, {
        organization_id: org,
        task_id: task["id"],
        label_id: created[0]!["id"],
      });
      pivotId = String(row[pivot.idField]);
      expect(await a.get(pivot, pivotId)).toEqual(row);
      const selected = client("owner", {
        resources: {
          tasks: { select: "*,projects!tasks_organization_id_project_id_fkey(id)" },
          comments: { select: "*,tasks!comments_organization_id_task_id_fkey(id)" },
        },
      });
      expect((await selected.get(tasks, String(task["id"])))["projects"]).toEqual({
        id: task["project_id"],
      });
      const comment = (
        await selected.list(resource("comments"), {
          ...query,
          filters: [{ field: "task_id", op: "eq", value: task["id"] }],
        })
      ).items[0]!;
      expect(comment["tasks"]).toEqual({ id: task["id"] });
      const relation = tasks.relations!.find(
        (r) => r.resource === "labels" && r.kind === "manyToMany",
      )!;
      const related = await a.listRelated({
        parent: tasks,
        parentId: String(task["id"]),
        relation,
        child: labels,
        query: { ...query, page: { kind: "offset", page: 1, perPage: 100 } },
      });
      expect(related.items).toContainEqual(created[0]);
      expect(related.items.every((r) => !Object.hasOwn(r, "task_labels"))).toBe(true);
    } finally {
      if (pivotId) await a.delete(pivot, pivotId);
      await cleanupLabels(prefix);
    }
  });

  it("should_scope_mapped_resources_and_junctions_when_rls_exemptions_are_declared", async () => {
    const logs: URL[] = [];
    const make = (value: string) =>
      client("member", {
        scope: {
          kind: "filter",
          field: "organization_id",
          value,
          resources: {
            tasks: "organization_id",
            organizations: "id",
            profiles: null,
            memberships: "organization_id",
          },
        },
        fetch: async (input, init) => {
          logs.push(new URL(String(input)));
          return fetch(input, init);
        },
      });
    const own = await make(org).list(tasks, query);
    expect(own.items).toHaveLength(5);
    expect(own.items.every((r) => r["organization_id"] === org)).toBe(true);
    expect(logs.at(-1)!.searchParams.get("organization_id")).toBe(`eq.${org}`);
    expect(await make(otherOrg).list(tasks, query)).toEqual({ items: [], total: 0 });
    expect(logs.at(-1)!.searchParams.get("organization_id")).toBe(`eq.${otherOrg}`);
    const organizations = resource("organizations"),
      profiles = resource("profiles");
    const relation = organizations.relations!.find(
      (r) => r.kind === "manyToMany" && r.resource === "profiles",
    )!;
    const related = await make(org).listRelated({
      parent: organizations,
      parentId: org,
      relation,
      child: profiles,
      query,
    });
    expect(related.items).toHaveLength(5);
    expect(related.items.every((r) => !Object.hasOwn(r, "memberships_scope"))).toBe(true);
    expect(logs.at(-1)!.searchParams.get("memberships_scope.organization_id")).toBe(`eq.${org}`);
    expect(logs.at(-1)!.searchParams.has("tenant_id")).toBe(false);
  });

  it("should_refresh_gotrue_once_when_two_live_requests_receive_unauthorized", async () => {
    const original = await signIn("maya.chen@northstar.test");
    let session = { ...original, access_token: "expired.invalid.token" };
    let refreshes = 0,
      unauthorized = 0;
    let release: () => void = () => undefined;
    const bothUnauthorized = new Promise<void>((resolve) => {
      release = resolve;
    });
    const a = createPostgrestAdapter(schema.config, {
      gotrue: {
        url: authUrl,
        getSession: () => session,
        setSession: (next) => {
          session = next;
        },
      },
      fetch: async (input, init) => {
        if (String(input).includes("grant_type=refresh_token")) {
          refreshes++;
          await bothUnauthorized;
        }
        const response = await fetch(input, init);
        if (response.status === 401) {
          unauthorized++;
          if (unauthorized === 2) release();
        }
        return response;
      },
    });
    const result = await Promise.all([a.list(tasks, query), a.list(tasks, query)]);
    expect(result.every((r) => r.items.length === 5)).toBe(true);
    expect(unauthorized).toBe(2);
    expect(refreshes).toBe(1);
    expect(session.access_token).not.toBe("expired.invalid.token");
    expect(session.refresh_token).not.toBe("");
  });

  it("should_apply_rpc_rls_when_usage_is_requested_for_another_organization", async () => {
    const op = schema.config.operations.find((o) => o.id === "usage_aggregates")!;
    const a = client("member");
    const body = { p_organization_id: org, p_from: "2026-10-01", p_to: "2026-11-30" };
    const rows = await a.invoke(op, { body });
    expect(Array.isArray(rows)).toBe(true);
    expect((rows as unknown[]).length).toBeGreaterThan(0);
    await expect(
      a.invoke(op, { body: { ...body, p_organization_id: otherOrg } }),
    ).rejects.toMatchObject({ kind: "forbidden", delivery: "answered" });
  });
});
