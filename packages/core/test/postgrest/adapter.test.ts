import { describe, expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";
import type { Query } from "../../src/model/index.js";

const inferred = introspectPostgrest(spec, { baseUrl: "https://teamflow.test" });
const tasks = inferred.config.resources.find((r) => r.name === "tasks")!;
const query: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 20 } };
function setup(
  respond: (request: Request) => Response | Promise<Response>,
  options: PostgrestAdapterOptions = {},
) {
  const requests: Request[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    requests.push(req.clone());
    return respond(req);
  };
  return {
    requests,
    adapter: createPostgrestAdapter(inferred.config, {
      resources: inferred.resources,
      ...options,
      fetch: fetcher,
    }),
  };
}
const rows = (data: unknown[], total = data.length) =>
  Response.json(data, {
    headers: { "Content-Range": data.length ? `0-${data.length - 1}/${total}` : `*/${total}` },
  });

describe("PostgREST adapter requests", () => {
  it("should_encode_selection_and_pagination_when_list_query_is_supplied", async () => {
    const { adapter, requests } = setup(() => rows([{ id: "t1" }], 57), {
      resources: { tasks: { select: "*,projects(*)" } },
    });
    expect(
      await adapter.list(tasks, {
        ...query,
        filters: [
          { field: "estimate", op: "gte", value: 2 },
          { field: "estimate", op: "lt", value: 8 },
        ],
        sort: [{ field: "title", dir: "desc" }],
        page: { kind: "offset", page: 3, perPage: 10 },
      }),
    ).toMatchObject({ items: [{ id: "t1" }], total: 57 });
    const url = new URL(requests[0]!.url);
    expect(url.searchParams.getAll("estimate")).toEqual(["gte.2", "lt.8"]);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      select: "*,projects(*)",
      order: "title.desc",
      offset: "20",
      limit: "10",
    });
    expect(requests[0]!.headers.get("Prefer")).toBe("count=exact");
  });

  it("should_read_available_totals_when_range_pagination_is_configured", async () => {
    const { adapter, requests } = setup(
      () => Response.json([], { headers: { "Content-Range": "*/*" } }),
      { pagination: "range", count: "estimated" },
    );
    expect(await adapter.list(tasks, query)).toEqual({ items: [] });
    expect(requests[0]!.headers.get("Range")).toBe("0-19");
    expect(requests[0]!.headers.get("Range-Unit")).toBe("items");
    expect(requests[0]!.headers.get("Prefer")).toBe("count=estimated");
  });

  it("should_restore_requested_order_when_get_many_returns_unordered_rows", async () => {
    const { adapter, requests } = setup(() => rows([{ id: "b" }, { id: 'a,b"c' }]));
    expect(await adapter.getMany!(tasks, ['a,b"c', "b", "missing", "b"])).toEqual({
      records: [{ id: 'a,b"c' }, { id: "b" }],
      missing: ["missing"],
    });
    expect(new URL(requests[0]!.url).searchParams.get("id")).toBe('in.("a,b\\"c","b","missing")');
    expect(requests[0]!.headers.get("Prefer")).toBe("count=exact");
  });

  it("should_follow_capped_pages_when_get_many_spans_chunks", async () => {
    const { adapter, requests } = setup((req) => {
      const url = new URL(req.url);
      const ids = JSON.parse(`[${url.searchParams.get("id")!.slice(4, -1)}]`) as string[];
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return rows(
        ids.slice(offset, offset + 25).map((id) => ({ id })),
        ids.length,
      );
    });
    const ids = Array.from({ length: 101 }, (_, n) => String(n));
    expect((await adapter.getMany!(tasks, ids)).records).toHaveLength(101);
    expect(requests).toHaveLength(5);
  });

  it("should_encode_composite_predicates_when_synthetic_keys_are_supplied", async () => {
    const memberships = inferred.config.resources.find((r) => r.name === "memberships")!;
    const { adapter, requests } = setup(() =>
      rows([{ organization_id: "o", user_id: "u", role: "member" }]),
    );
    const id = '["o","u"]';
    expect(await adapter.get(memberships, id)).toMatchObject({ _postgrestId: id });
    expect(new URL(requests[0]!.url).searchParams.get("or")).toBe(
      '(and(organization_id.eq."o",user_id.eq."u"))',
    );
    await adapter.update!(memberships, id, { _postgrestId: id, role: "member" });
    expect(await requests[1]!.json()).toEqual({ role: "member" });
  });

  it("should_encode_postgrest_operators_when_neutral_filters_are_supplied", async () => {
    const profiles = inferred.config.resources.find((r) => r.name === "profiles")!;
    const { adapter, requests } = setup(() => rows([]), {
      resources: {
        profiles: {
          arrayOperator: "cd",
          patternOperator: "like",
          search: { field: "name", language: "english" },
        },
      },
    });
    await adapter.list(profiles, {
      ...query,
      filters: [
        { field: "name", op: "contains", value: "50%_" },
        { field: "phones", op: "contains", value: ["a,b", 'x"y'] },
        { field: "avatar_url", op: "isNull", value: false },
      ],
      search: "alice & bob",
    });
    const params = new URL(requests[0]!.url).searchParams;
    expect(params.getAll("name")).toEqual(["match.50%_", "wfts(english).alice & bob"]);
    expect(params.get("phones")).toBe('cd.{"a,b","x\\"y"}');
    expect(params.get("avatar_url")).toBe("not.is.null");
  });

  it("should_return_confirmed_representations_when_crud_succeeds", async () => {
    const { adapter, requests } = setup(() => rows([{ id: "t1", title: "New" }]));
    expect(await adapter.create!(tasks, { title: "New" })).toEqual({ id: "t1", title: "New" });
    expect(await adapter.update!(tasks, "t1", { title: "New" })).toEqual({
      id: "t1",
      title: "New",
    });
    await adapter.delete!(tasks, "t1");
    expect(requests.map((r) => r.method)).toEqual(["POST", "PATCH", "DELETE"]);
    expect(requests.every((r) => r.headers.get("Prefer")?.includes("return=representation"))).toBe(
      true,
    );
    const missing = setup(() => rows([])).adapter;
    await expect(missing.get(tasks, "missing")).rejects.toMatchObject({
      kind: "notFound",
      delivery: "answered",
    });
    await expect(missing.update!(tasks, "missing", {})).rejects.toMatchObject({
      kind: "notFound",
      delivery: "answered",
    });
  });

  it("should_apply_selection_filters_when_bulk_query_is_executed", async () => {
    const { adapter, requests } = setup(() => rows([{ id: "t1" }, { id: "t2" }]));
    expect(
      await adapter.updateMany!(
        tasks,
        {
          kind: "query",
          query: { ...query, filters: [{ field: "status", op: "eq", value: "todo" }] },
          except: ["t3"],
        },
        { priority: "high" },
      ),
    ).toEqual({ succeeded: ["t1", "t2"], failed: [], unconfirmed: [] });
    expect(requests).toHaveLength(2);
    expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
      status: "eq.todo",
      id: 'not.in.("t3")',
      select: "id",
    });
    expect(requests[1]!.headers.get("Prefer")).toBe(
      "return=representation,count=exact,handling=strict,max-affected=2",
    );
  });

  it("should_partition_bulk_outcomes_when_chunk_responses_differ", async () => {
    let call = 0;
    const { adapter } = setup(
      () => {
        call++;
        if (call === 1) return rows([{ id: "a" }]);
        if (call === 2)
          return Response.json({ code: "23514", message: "check failed" }, { status: 400 });
        throw new TypeError("connection lost");
      },
      { maxIdsPerRequest: 1 },
    );
    expect(await adapter.deleteMany!(tasks, { kind: "ids", ids: ["a", "b", "c"] })).toMatchObject({
      succeeded: ["a"],
      failed: [{ id: "b", error: { kind: "validation", delivery: "answered" } }],
      unconfirmed: [{ id: "c", error: { kind: "network", delivery: "sent" } }],
    });
    const truncated = setup(() => rows([{ id: "a" }], 2)).adapter;
    const result = await truncated.updateMany!(tasks, { kind: "ids", ids: ["a", "b"] }, {});
    expect(result.succeeded).toEqual([]);
    expect(result.unconfirmed).toHaveLength(2);
    await expect(
      truncated.deleteMany!(tasks, {
        kind: "query",
        query: { ...query, filters: [{ field: "title", op: "eq", value: "x" }] },
        except: [],
      }),
    ).rejects.toMatchObject({ kind: "server", delivery: "sent" });
  });

  it("should_send_rpc_arguments_when_operation_is_invoked", async () => {
    const { adapter, requests } = setup(() =>
      Response.json([{ day: "2026-11-01", task_count: 4 }]),
    );
    const op = inferred.config.operations.find((o) => o.id === "usage_aggregates")!;
    expect(
      await adapter.invoke!(op, {
        body: { p_organization_id: "o", p_from: "2026-11-01", p_to: "2026-11-02" },
      }),
    ).toEqual([{ day: "2026-11-01", task_count: 4 }]);
    expect(new URL(requests[0]!.url).pathname).toBe("/rpc/usage_aggregates");
    expect(requests[0]!.method).toBe("POST");
  });

  it("should_reject_before_dispatch_when_request_inputs_are_invalid", async () => {
    const { adapter, requests } = setup(() => rows([]));
    await expect(
      adapter.list(tasks, { ...query, page: { kind: "cursor", first: 10 } }),
    ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
    await expect(
      adapter.list(tasks, { ...query, filters: [{ field: "or", op: "eq", value: "x" }] }),
    ).rejects.toMatchObject({ delivery: "notSent" });
    await expect(adapter.get({ ...tasks, path: "//evil.test" }, "a")).rejects.toMatchObject({
      delivery: "notSent",
    });
    await expect(adapter.get(tasks, "")).rejects.toMatchObject({ delivery: "notSent" });
    await expect(adapter.get(tasks, "a", { signal: AbortSignal.abort() })).rejects.toMatchObject({
      kind: "network",
      delivery: "notSent",
    });
    expect(requests).toHaveLength(0);
  });
});

describe("PostgREST pagination and JSON edge cases", () => {
  it("should_return_empty_page_when_range_rejection_confirms_total", async () => {
    const { adapter } = setup(
      () =>
        Response.json(
          { code: "PGRST103", message: "Requested range not satisfiable" },
          { status: 416, headers: { "Content-Range": "*/3" } },
        ),
      { count: "exact" },
    );
    expect(
      await adapter.list(tasks, { ...query, page: { kind: "offset", page: 50, perPage: 10 } }),
    ).toEqual({ items: [], total: 3 });
  });
  it("should_encode_json_containment_when_array_field_is_json", async () => {
    const profiles = inferred.config.resources.find((r) => r.name === "profiles")!;
    const shaped = {
      ...profiles,
      fields: profiles.fields.map((f) =>
        f.name === "socials"
          ? { ...f, type: "list" as const, filterOps: ["contains" as const] }
          : f,
      ),
    };
    const { adapter, requests } = setup(() => rows([]), {
      resources: { profiles: { jsonFields: ["socials"] } },
    });
    await adapter.list(shaped, {
      ...query,
      filters: [{ field: "socials", op: "contains", value: [{ url: "https://example.test" }] }],
    });
    expect(new URL(requests[0]!.url).searchParams.get("socials")).toBe(
      'cs.[{"url":"https://example.test"}]',
    );
  });
  it("should_require_exact_totals_when_confirming_missing_ids", async () => {
    const { adapter, requests } = setup(() => Response.json([]));
    expect(await adapter.getMany(tasks, [])).toEqual({ records: [], missing: [] });
    expect(await adapter.deleteMany(tasks, { kind: "ids", ids: [] })).toEqual({
      succeeded: [],
      failed: [],
      unconfirmed: [],
    });
    expect(requests).toHaveLength(0);
    await expect(adapter.getMany(tasks, ["a"])).rejects.toMatchObject({
      kind: "server",
      delivery: "sent",
    });
  });
});

describe("PostgREST response identity", () => {
  it.each(["get", "update", "delete"] as const)(
    "should_reject_%s_when_response_identifies_another_row",
    async (method) => {
      const { adapter } = setup(() => rows([{ id: "wrong" }], 1));
      const operation =
        method === "update"
          ? adapter.update(tasks, "wanted", {})
          : adapter[method](tasks, "wanted");
      await expect(operation).rejects.toMatchObject({ kind: "server", delivery: "sent" });
    },
  );
  it("should_reject_single_record_when_response_is_truncated", async () => {
    const { adapter } = setup(() => rows([{ id: "wanted" }], 2));
    await expect(adapter.update(tasks, "wanted", {})).rejects.toMatchObject({
      kind: "server",
      delivery: "sent",
    });
  });
});

it("should_reject_record_when_numeric_key_exceeds_safe_integer_range", async () => {
  const activity = inferred.config.resources.find((r) => r.name === "activity_log")!;
  const { adapter } = setup(
    () => new Response('[{"id":9007199254740993}]', { headers: { "Content-Range": "0-0/1" } }),
  );
  await expect(adapter.list(activity, query)).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
});

it("should_preserve_identity_when_related_select_has_only_display_fields", async () => {
  const parent = inferred.config.resources.find((r) => r.name === "organizations")!;
  const child = inferred.config.resources.find((r) => r.name === "profiles")!;
  const relation = parent.relations!.find(
    (r) => r.resource === "profiles" && r.kind === "manyToMany",
  )!;
  const { adapter } = setup(
    (request) => {
      const select = new URL(request.url).searchParams.get("select")!;
      return rows([
        select.split(",").includes("id") ? { id: "p1", name: "Maya" } : { name: "Maya" },
      ]);
    },
    {
      resources: {
        ...inferred.resources,
        profiles: { ...inferred.resources["profiles"], select: "name" },
      },
    },
  );
  expect(
    (await adapter.listRelated({ parent, parentId: "o", relation, child, query })).items,
  ).toEqual([{ id: "p1", name: "Maya" }]);
});

it("should_report_unconfirmed_when_representation_conflicts_with_total", async () => {
  const empty = setup(() => rows([], 1)).adapter;
  await expect(empty.update(tasks, "wanted", {})).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
  const created = setup(() => rows([{ id: "new" }], 2)).adapter;
  await expect(created.create(tasks, {})).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
});

it("should_reject_before_dispatch_when_numeric_id_is_unsafe", async () => {
  const { adapter, requests } = setup(() => rows([]));
  await expect(adapter.get(tasks, Number.MAX_SAFE_INTEGER + 1)).rejects.toMatchObject({
    delivery: "notSent",
  });
  expect(requests).toHaveLength(0);
});

it("should_filter_the_join_under_its_own_alias_when_the_select_embeds_the_same_join", async () => {
  const parent = inferred.config.resources.find((r) => r.name === "organizations")!;
  const child = inferred.config.resources.find((r) => r.name === "profiles")!;
  const relation = parent.relations!.find(
    (r) => r.resource === "profiles" && r.kind === "manyToMany",
  )!;
  const inner = (request: Request) =>
    new URL(request.url).searchParams
      .get("select")!
      .split(",")
      .filter((part) => part.includes("!inner"));
  const { adapter, requests } = setup(
    (request) => {
      const [alias] = inner(request).map((embed) => embed.split(":")[0]!);
      return rows([{ id: "p1", teams: [], [alias!]: [{ [relation.foreignKey]: "o" }] }]);
    },
    { resources: { profiles: { select: `*,teams:${relation.through}(*)` } } },
  );
  const result = await adapter.listRelated({ parent, parentId: "o", relation, child, query });
  const [embed] = inner(requests[0]!);
  const alias = embed!.split(":")[0]!;
  expect(inner(requests[0]!)).toHaveLength(1);
  expect(alias).not.toBe(relation.through);
  expect(new URL(requests[0]!.url).searchParams.get(`${alias}.${relation.foreignKey}`)).toBe(
    "eq.o",
  );
  expect(result.items).toEqual([{ id: "p1", teams: [] }]);
});
