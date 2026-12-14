import { describe, expect, it } from "vitest";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";
import type {
  Filter,
  PlainRecord,
  Query,
  RelationDef,
  ResourceDef,
} from "../../src/model/index.js";
import { makeField, makeResource } from "../factories.js";

const BASE = "https://teamflow.test";
const DESIGN = "c1";
const DOCS = "c2";
const TENANT = "org-1";
const JUNCTION = "task_labels";
const query: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 20 } };

const labelsOfTask: RelationDef = {
  name: "labels_via_task_labels",
  label: "Labels",
  resource: "labels",
  foreignKey: "task_id",
  kind: "manyToMany",
  through: JUNCTION,
};
const tasksOfLabel: RelationDef = {
  name: "tasks_via_task_labels",
  label: "Tasks",
  resource: "tasks",
  foreignKey: "label_id",
  kind: "manyToMany",
  through: JUNCTION,
};
const uuid = { type: "string", format: "uuid" } as const;
const tasks = makeResource({
  name: "tasks",
  path: "/tasks",
  fields: [
    makeField({ name: "id", ...uuid }),
    makeField({ name: "organization_id", ...uuid }),
    makeField({ name: "status", type: "string" }),
    makeField({ name: "estimate", type: "number" }),
    makeField({
      name: "labels",
      type: "list",
      items: makeField({ name: "label", type: "object" }),
    }),
  ],
  relations: [labelsOfTask],
});
const labels = makeResource({
  name: "labels",
  path: "/labels",
  fields: [makeField({ name: "id", ...uuid }), makeField({ name: "organization_id", ...uuid })],
  relations: [tasksOfLabel],
});
const taskLabels = makeResource({
  name: JUNCTION,
  path: `/${JUNCTION}`,
  idField: "task_id",
  fields: [
    makeField({ name: "organization_id", ...uuid }),
    makeField({
      name: "task_id",
      type: "relation",
      relation: { kind: "belongsTo", resource: "tasks" },
    }),
    makeField({
      name: "label_id",
      type: "relation",
      relation: { kind: "belongsTo", resource: "labels" },
    }),
  ],
  operations: { list: false, get: false, create: true, update: false, delete: false },
});
const config = {
  dataSource: { kind: "postgrest", baseUrl: BASE },
  operations: [],
  resources: [tasks, labels, taskLabels],
} as const;

function setup(
  options: PostgrestAdapterOptions = {},
  resources: readonly ResourceDef[] = [tasks, labels, taskLabels],
  groups?: readonly PlainRecord[],
) {
  const requests: URL[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push(new URL(request.url));
    const url = new URL(request.url);
    const body = url.searchParams.get("select")?.includes("value:")
      ? (groups ?? [{ value: 3 }])
      : [{ id: "t1", status: "todo" }];
    return Response.json(body, { headers: { "Content-Range": "0-0/1" } });
  };
  const adapter = createPostgrestAdapter(
    { ...config, resources },
    {
      ...options,
      fetch: fetcher,
    },
  );
  return { adapter, requests };
}

function embeds(url: URL): string[] {
  return (url.searchParams.get("select") ?? "")
    .split(",")
    .filter((part) => part.includes(`:${JUNCTION}`));
}

function listed(filter: Filter, options?: PostgrestAdapterOptions) {
  const { adapter, requests } = setup(options);
  return adapter.list(tasks, { ...query, filters: [filter] }).then((result) => ({
    result,
    url: requests[0]!,
  }));
}

describe("PostgREST membership filters", () => {
  it("should_join_the_junction_inner_when_any_linked_record_must_match", async () => {
    const { result, url } = await listed({ field: "labels", op: "hasAny", value: [DESIGN, DOCS] });

    const [embed] = embeds(url);
    const alias = embed!.split(":")[0]!;
    expect(embed).toBe(`${alias}:${JUNCTION}!inner()`);
    expect(alias).not.toBe(JUNCTION);
    expect(url.searchParams.get(`${alias}.label_id`)).toBe(`in.("${DESIGN}","${DOCS}")`);
    expect(result.items).toEqual([{ id: "t1", status: "todo" }]);
  });

  it("should_join_the_junction_once_per_record_when_all_must_match", async () => {
    const { url } = await listed({ field: "labels", op: "hasAll", value: [DESIGN, DOCS] });

    const aliases = embeds(url).map((embed) => embed.split(":")[0]!);
    expect(embeds(url)).toEqual(aliases.map((alias) => `${alias}:${JUNCTION}!inner()`));
    expect(aliases.map((alias) => url.searchParams.get(`${alias}.label_id`))).toEqual([
      `eq.${DESIGN}`,
      `eq.${DOCS}`,
    ]);
  });

  it("should_keep_only_records_without_a_matching_join_when_none_may_match", async () => {
    const { url } = await listed({ field: "labels", op: "hasNone", value: [DESIGN] });

    const [embed] = embeds(url);
    const alias = embed!.split(":")[0]!;
    expect(embed).toBe(`${alias}:${JUNCTION}()`);
    expect(url.searchParams.get(`${alias}.label_id`)).toBe(`in.("${DESIGN}")`);
    expect(url.searchParams.get(alias)).toBe("is.null");
  });

  it("should_keep_the_resource_select_next_to_the_membership_join", async () => {
    const { url } = await listed(
      { field: "labels", op: "hasAny", value: [DESIGN] },
      {
        resources: {
          tasks: { select: `*,labels:${JUNCTION}(...labels(id,name))` },
        },
      },
    );

    expect(url.searchParams.get("select")).toMatch(
      new RegExp(
        `^\\*,labels:${JUNCTION}\\(\\.\\.\\.labels\\(id,name\\)\\),\\w+:${JUNCTION}!inner\\(\\)$`,
      ),
    );
  });

  it("should_scope_the_join_to_the_tenant", async () => {
    const { url } = await listed(
      { field: "labels", op: "hasAny", value: [DESIGN] },
      { scope: { kind: "filter", field: "organization_id", value: TENANT } },
    );

    const alias = embeds(url)[0]!.split(":")[0]!;
    expect(url.searchParams.get(`${alias}.organization_id`)).toBe(`eq.${TENANT}`);
    expect(url.searchParams.get("organization_id")).toBe(`eq.${TENANT}`);
  });

  it("should_offer_membership_where_a_junction_relation_exists", () => {
    const { adapter } = setup();

    expect(adapter.capabilities(tasks).filterOps).toEqual(
      expect.arrayContaining(["hasAny", "hasAll", "hasNone"]),
    );
    expect(adapter.capabilities(labels).filterOps).not.toContain("hasAny");
  });

  it("should_find_the_junction_by_its_links_when_the_relation_is_not_declared", async () => {
    const bare = { ...tasks, relations: [] };
    const { adapter, requests } = setup({}, [bare, labels, taskLabels]);

    await adapter.list(bare, {
      ...query,
      filters: [{ field: "labels", op: "hasAny", value: [DESIGN] }],
    });

    const alias = embeds(requests[0]!)[0]!.split(":")[0]!;
    expect(requests[0]!.searchParams.get(`${alias}.label_id`)).toBe(`in.("${DESIGN}")`);
  });

  it("should_refuse_membership_on_a_list_without_a_junction", async () => {
    const { adapter, requests } = setup({}, [tasks, labels]);
    const filter: Filter = { field: "labels", op: "hasAny", value: [DESIGN] };
    const loose: ResourceDef = { ...tasks, relations: [] };

    expect(adapter.capabilities(loose).filterOps).not.toContain("hasAny");
    await expect(adapter.list(loose, { ...query, filters: [filter] })).rejects.toMatchObject({
      kind: "unsupported",
    });
    expect(requests).toHaveLength(0);
  });

  it("should_count_through_the_membership_join", async () => {
    const { adapter, requests } = setup({ aggregates: true });

    const buckets = await adapter.aggregate(tasks, {
      metric: { fn: "count" },
      filters: [{ field: "labels", op: "hasAny", value: [DESIGN] }],
    });

    const url = requests[0]!;
    const alias = embeds(url)[0]!.split(":")[0]!;
    expect(embeds(url)).toEqual([`${alias}:${JUNCTION}!inner(label_id)`]);
    expect(url.searchParams.get(`${alias}.label_id`)).toBe(`in.("${DESIGN}")`);
    expect(buckets).toEqual([{ key: null, value: 3 }]);
  });

  it("should_fold_the_groups_the_join_splits_when_aggregating", async () => {
    const { adapter, requests } = setup({ aggregates: true }, undefined, [
      { key: "todo", value: 4, n: 2, m: [{ label_id: DESIGN }] },
      { key: "todo", value: 2, n: 1, m: [{ label_id: DOCS }] },
      { key: "done", value: 3, n: 3, m: [{ label_id: DESIGN }] },
    ]);
    const filters: Filter[] = [{ field: "labels", op: "hasAny", value: [DESIGN, DOCS] }];

    const average = await adapter.aggregate(tasks, {
      metric: { fn: "avg", field: "estimate" },
      groupBy: { field: "status" },
      filters,
    });

    expect(requests[0]!.searchParams.get("select")).toContain("n:estimate.count()");
    expect(average).toEqual([
      { key: "todo", value: 2 },
      { key: "done", value: 1 },
    ]);
  });
});
