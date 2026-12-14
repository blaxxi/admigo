import { describe, expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import { responseError } from "../../src/postgrest/errors.js";
import type { Query, ResourceDef } from "../../src/model/index.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";

const inferred = introspectPostgrest(spec, { baseUrl: "https://postgrest.test" });
const labels = inferred.config.resources.find((r) => r.name === "labels")!;
const query: Query = {
  filters: [{ field: "name", op: "startsWith", value: "probe" }],
  sort: [],
  page: { kind: "offset", page: 9, perPage: 1 },
};
const selection = { kind: "query" as const, query, except: ["excluded"] };
const rows = (data: unknown[], total = data.length) =>
  Response.json(data, { headers: { "Content-Range": `*/${total}` } });
function setup(
  respond: (req: Request) => Response | Promise<Response>,
  resource: ResourceDef = labels,
  options: PostgrestAdapterOptions = {},
) {
  const requests: Request[] = [];
  const adapter = createPostgrestAdapter(
    { ...inferred.config, resources: [resource] },
    {
      ...options,
      fetch: async (input, init) => {
        const request = new Request(input, init);
        requests.push(request.clone());
        return respond(request);
      },
    },
  );
  return { adapter, requests };
}

describe("bounded PostgREST writes", () => {
  it.each(
    (
      [
        [],
        [{ field: "name", op: "contains", value: "" }],
        [{ field: "name", op: "startsWith", value: "" }],
      ] as Query["filters"][]
    ).map((filters) => ({ filters })),
  )("should_refuse_mutations_when_selection_is_unrestricted_%j", async ({ filters }) => {
    const { adapter, requests } = setup(() => rows([]));
    const unsafe = { ...selection, query: { ...query, filters } };
    await expect(adapter.updateMany(labels, unsafe, {})).rejects.toMatchObject({
      delivery: "notSent",
    });
    await expect(adapter.deleteMany(labels, unsafe)).rejects.toMatchObject({ delivery: "notSent" });
    expect(requests).toHaveLength(0);
  });
  it("should_bound_mutations_when_counting_the_scoped_selection", async () => {
    let scopeReads = 0;
    const { adapter, requests } = setup(
      (req) => (req.method === "GET" ? rows([], 2) : rows([{ id: "a" }, { id: "b" }])),
      labels,
      {
        scope: {
          kind: "filter",
          field: "organization_id",
          value: () => {
            scopeReads++;
            return "org";
          },
        },
      },
    );
    expect(await adapter.updateMany(labels, selection, {})).toEqual({
      succeeded: ["a", "b"],
      failed: [],
      unconfirmed: [],
    });
    expect(requests.map((r) => r.method)).toEqual(["GET", "PATCH"]);
    expect(new URL(requests[0]!.url).searchParams.get("limit")).toBe("0");
    expect(requests[0]!.headers.get("Prefer")).toBe("count=exact");
    expect(requests[1]!.headers.get("Prefer")).toBe(
      "return=representation,count=exact,handling=strict,max-affected=2",
    );
    for (const req of requests) {
      expect(new URL(req.url).searchParams.get("id")).toBe('not.in.("excluded")');
      expect(new URL(req.url).searchParams.get("organization_id")).toBe("eq.org");
    }
    expect(scopeReads).toBe(1);
    expect(new URL(requests[1]!.url).searchParams.has("limit")).toBe(false);
  });
  it("should_refuse_large_selections_when_max_selectable_is_exceeded", async () => {
    const resource = { ...labels, bulk: { maxSelectable: 1 } };
    const { adapter, requests } = setup(() => rows([], 2), resource);
    await expect(adapter.deleteMany(resource, selection)).rejects.toMatchObject({
      kind: "validation",
      message: "Select at most 1 records",
      delivery: "notSent",
    });
    expect(requests.map((r) => r.method)).toEqual(["GET"]);
  });
  it("should_refuse_writes_when_exact_count_is_unavailable", async () => {
    const { adapter, requests } = setup(() => Response.json([]));
    await expect(adapter.deleteMany(labels, selection)).rejects.toMatchObject({
      delivery: "notSent",
    });
    expect(requests.map((r) => r.method)).toEqual(["GET"]);
  });
  it("should_report_denial_when_rls_hides_all_writable_rows", async () => {
    const { adapter } = setup((req) => rows([], req.method === "GET" ? 2 : 0));
    await expect(adapter.deleteMany(labels, selection)).rejects.toMatchObject({
      kind: "forbidden",
      delivery: "answered",
    });
  });
  it("should_list_denied_ids_when_rls_allows_only_part_of_a_query", async () => {
    const { adapter } = setup((req) =>
      req.method !== "GET"
        ? rows([{ id: "a" }])
        : new URL(req.url).searchParams.get("limit") === "0"
          ? rows([], 2)
          : rows([{ id: "a" }, { id: "b" }]),
    );
    expect(await adapter.updateMany(labels, selection, {})).toMatchObject({
      succeeded: ["a"],
      failed: [{ id: "b", error: { kind: "forbidden", delivery: "answered" } }],
      unconfirmed: [],
    });
  });
  it.each(["update", "delete"] as const)(
    "should_bound_%s_when_the_key_is_not_unique",
    async (method) => {
      const { adapter, requests } = setup(() =>
        Response.json({ code: "PGRST124", message: "Too many rows" }, { status: 400 }),
      );
      await expect(
        method === "update" ? adapter.update(labels, "x", {}) : adapter.delete(labels, "x"),
      ).rejects.toMatchObject({ kind: "conflict", delivery: "answered" });
      expect(requests[0]!.headers.get("Prefer")).toContain("handling=strict,max-affected=1");
    },
  );
  it("should_report_no_success_when_an_id_chunk_exceeds_its_bound", async () => {
    const { adapter, requests } = setup(() => Response.json({ code: "PGRST124" }, { status: 400 }));
    expect(await adapter.deleteMany(labels, { kind: "ids", ids: ["a", "b"] })).toMatchObject({
      succeeded: [],
      unconfirmed: [],
      failed: [
        { id: "a", error: { kind: "conflict", delivery: "answered" } },
        { id: "b", error: { kind: "conflict", delivery: "answered" } },
      ],
    });
    expect(requests[0]!.headers.get("Prefer")).toContain("max-affected=2");
  });
  it("should_confirm_uuid_identity_when_the_caller_uses_uppercase", async () => {
    const id = "abcdef01-1234-4000-8000-000000000001";
    const { adapter } = setup(() => rows([{ id }]));
    expect(await adapter.get(labels, id.toUpperCase())).toEqual({ id });
    expect(await adapter.update(labels, id.toUpperCase(), {})).toEqual({ id });
    expect(await adapter.getMany(labels, [id.toUpperCase(), id])).toEqual({
      records: [{ id }],
      missing: [],
    });
    expect(await adapter.updateMany(labels, { kind: "ids", ids: [id.toUpperCase()] }, {})).toEqual({
      succeeded: [id.toUpperCase()],
      failed: [],
      unconfirmed: [],
    });
  });
});

describe("honest PostgREST query capabilities", () => {
  it("should_request_exact_totals_when_count_is_not_configured", async () => {
    const { adapter, requests } = setup(() => rows([]));
    await adapter.list(labels, query);
    expect(requests[0]!.headers.get("Prefer")).toBe("count=exact");
    expect(adapter.capabilities(labels).total).toBe(true);
  });
  it.each(["planned", "estimated"] as const)(
    "should_disclaim_exact_totals_when_using_%s",
    (count) => {
      const { adapter } = setup(() => rows([]), labels, { count });
      expect(adapter.capabilities(labels).total).toBe(false);
      expect(adapter.capabilities(labels).aggregate).toBe("none");
    },
  );
  it("should_offer_counted_aggregates_when_totals_are_exact", () => {
    const { adapter } = setup(() => rows([]));
    expect(adapter.capabilities(labels).aggregate).toBe("counts");
  });
  it("should_report_only_declared_operators_when_fields_are_restricted", () => {
    const resource = {
      ...labels,
      fields: labels.fields.map((f) => ({ ...f, filterOps: ["eq" as const] })),
    };
    expect(setup(() => rows([]), resource).adapter.capabilities(resource).filterOps).toEqual([
      "eq",
    ]);
  });
  it("should_use_websearch_when_input_contains_multiple_words", async () => {
    const { adapter, requests } = setup(() => rows([]), labels, {
      resources: { labels: { search: { field: "name" } } },
    });
    await adapter.list(labels, { ...query, filters: [], search: "design review" });
    expect(new URL(requests[0]!.url).searchParams.get("name")).toBe("wfts.design review");
  });
  it.each(["a*b", "a%b", "a_b", "a\\b", "a.b", "a[b]"])(
    "should_encode_literal_patterns_when_searching_%s",
    async (value) => {
      const { adapter, requests } = setup(() => rows([]));
      await adapter.list(labels, { ...query, filters: [{ field: "name", op: "contains", value }] });
      const expression = new URL(requests[0]!.url).searchParams.get("name")!;
      expect(expression.startsWith("imatch.")).toBe(true);
      const regex = new RegExp(expression.slice(7), "i");
      expect(regex.test(value)).toBe(true);
      expect(regex.test(value.replace(/[^a-z]/g, "x"))).toBe(false);
    },
  );
});

it.each([
  ["PGRST100", "unsupported"],
  ["PGRST204", "unsupported"],
  ["42703", "server"],
  ["42883", "server"],
  ["PGRST124", "conflict"],
  ["PGRST116", "notFound"],
])("should_classify_%s_when_the_server_rejects_a_request", (code, kind) => {
  const error = responseError(400, { code, message: "Rejected" }, labels);
  expect(error).toMatchObject({ kind, delivery: "answered" });
  expect(error.formError).toBeUndefined();
});

it.each(["GET", "PATCH", "POST", "DELETE"])(
  "should_classify_invalid_uuid_when_method_is_%s",
  (method) => {
    const error = responseError(
      400,
      { code: "22P02", message: 'invalid input syntax for type uuid: "broken"' },
      labels,
      { method, keyLookup: method === "GET", fields: ["organization_id"] },
    );
    expect(error.kind).toBe(method === "GET" ? "notFound" : "validation");
    if (method !== "GET")
      expect(error.fieldErrors).toEqual({
        organization_id: ['invalid input syntax for type uuid: "broken"'],
      });
  },
);
it.each(["POST", "PATCH", "DELETE"])("should_classify_foreign_keys_when_method_is_%s", (method) => {
  const error = responseError(
    409,
    {
      code: "23503",
      message: "Reference failed",
      details: "Key (organization_id)=(x) is not present.",
    },
    labels,
    { method },
  );
  expect(error.kind).toBe(method === "DELETE" ? "conflict" : "validation");
  if (method !== "DELETE")
    expect(error.fieldErrors).toEqual({ organization_id: ["Reference failed"] });
});

it("should_refuse_scalar_key_mismatches_when_constructing_the_adapter", () => {
  expect(() => setup(() => rows([]), { ...labels, idField: "name" })).toThrow(
    /primary key|identity/i,
  );
});
it("should_preserve_composite_and_json_metadata_when_options_are_omitted", async () => {
  const membership = inferred.config.resources.find((r) => r.name === "memberships")!;
  const { adapter, requests } = setup(
    () => rows([{ organization_id: "org", user_id: "user" }]),
    membership,
  );
  expect(await adapter.get(membership, '["org","user"]')).toMatchObject({
    _postgrestId: '["org","user"]',
  });
  expect(new URL(requests[0]!.url).searchParams.has("_postgrestId")).toBe(false);
});
it("should_reject_missing_composite_keys_when_metadata_is_incomplete", () => {
  const membership = inferred.config.resources.find((r) => r.name === "memberships")!;
  expect(() => setup(() => rows([]), { ...membership, key: undefined })).toThrow(/primary key/i);
});

it("should_scope_and_strip_junctions_when_the_name_contains_via", async () => {
  const original = inferred.config.resources.find((r) => r.name === "memberships")!;
  const through = "members_via_roles";
  const junction = { ...original, name: through, path: `/${through}` };
  const child = inferred.config.resources.find((r) => r.name === "profiles")!;
  const relation = {
    name: `profiles_via_${through}`,
    label: "Profiles",
    kind: "manyToMany" as const,
    resource: child.name,
    foreignKey: "organization_id",
    through,
  };
  const parent = {
    ...inferred.config.resources.find((r) => r.name === "organizations")!,
    relations: [relation],
  };
  const requests: Request[] = [];
  const adapter = createPostgrestAdapter(
    { ...inferred.config, resources: [junction, child, parent] },
    {
      scope: {
        kind: "filter",
        field: "organization_id",
        value: "org",
        resources: { profiles: null, organizations: "id" },
      },
      fetch: async (input, init) => {
        requests.push(new Request(input, init));
        return rows([{ id: "profile", [`${through}_scope`]: [{ organization_id: "org" }] }]);
      },
    },
  );
  expect(
    await adapter.listRelated({
      parent,
      parentId: "org",
      relation,
      child,
      query: { ...query, filters: [] },
    }),
  ).toEqual({ items: [{ id: "profile" }], total: 1 });
  const params = new URL(requests[0]!.url).searchParams;
  expect(params.get("select")).toBe(`*,${through}_scope:${through}!inner(organization_id)`);
  expect(params.getAll(`${through}_scope.organization_id`)).toEqual(["eq.org", "eq.org"]);
});
