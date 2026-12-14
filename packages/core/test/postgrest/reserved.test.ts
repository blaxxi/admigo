import { describe, expect, it } from "vitest";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import type { Query } from "../../src/model/index.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";

const reserved = [
  "select",
  "order",
  "limit",
  "offset",
  "and",
  "or",
  "not",
  "columns",
  "on_conflict",
];
const inferred = introspectPostgrest(
  {
    swagger: "2.0",
    paths: { "/items": { get: {}, post: {}, patch: {}, delete: {} } },
    definitions: {
      items: {
        properties: {
          id: { type: "integer", description: "<pk/>" },
          title: { type: "string" },
          ...Object.fromEntries(reserved.map((name) => [name, { type: "string" }])),
        },
      },
    },
  },
  { baseUrl: "https://postgrest.test" },
);
const resource = inferred.config.resources[0]!;
const query: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 10 } };

function setup(options: PostgrestAdapterOptions = {}) {
  const requests: Request[] = [];
  const adapter = createPostgrestAdapter(inferred.config, {
    ...options,
    fetch: async (url, init) => {
      requests.push(new Request(url, init));
      return Response.json([{ id: 1 }, { id: 2 }], { headers: { "Content-Range": "*/2" } });
    },
  });
  return { adapter, requests };
}

describe("PostgREST reserved columns", () => {
  it.each(reserved)(
    "should_refuse_bulk_before_dispatch_when_filter_column_is_%s",
    async (field) => {
      const { adapter, requests } = setup();
      await expect(
        adapter.deleteMany(resource, {
          kind: "query",
          query: { ...query, filters: [{ field, op: "eq", value: "one" }] },
          except: [],
        }),
      ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
      expect(requests).toHaveLength(0);
    },
  );

  it.each(["limit", "offset", "order"])(
    "should_refuse_list_before_dispatch_when_filter_column_is_%s",
    async (field) => {
      const { adapter, requests } = setup();
      await expect(
        adapter.list(resource, {
          ...query,
          filters: [{ field, op: "eq", value: "one" }],
          sort: [{ field: "id", dir: "asc" }],
        }),
      ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
      expect(requests).toHaveLength(0);
    },
  );

  it("should_refuse_search_before_dispatch_when_search_column_is_reserved", async () => {
    const { adapter, requests } = setup({ resources: { items: { search: { field: "select" } } } });
    await expect(adapter.list(resource, { ...query, search: "one" })).rejects.toMatchObject({
      kind: "unsupported",
      delivery: "notSent",
    });
    expect(requests).toHaveLength(0);
  });

  it("should_refuse_creation_when_primary_key_column_is_reserved", () => {
    expect(() =>
      createPostgrestAdapter({
        ...inferred.config,
        resources: [{ ...resource, idField: "select", key: ["select"] }],
      }),
    ).toThrow(/Unsupported PostgREST identifier/);
  });

  it.each([false, true])(
    "should_refuse_creation_when_scope_column_is_reserved_and_mapping_is_%s",
    (mapped) => {
      expect(() =>
        setup({
          scope: {
            kind: "filter",
            field: mapped ? "id" : "select",
            value: "one",
            ...(mapped && { resources: { items: "select" } }),
          },
        }),
      ).toThrow(/Unsupported PostgREST identifier/);
    },
  );

  it("should_refuse_creation_when_composite_identity_overwrites_a_physical_key", () => {
    expect(() =>
      createPostgrestAdapter({
        ...inferred.config,
        resources: [{ ...resource, idField: "id", key: ["id", "title"] }],
      }),
    ).toThrow(/Composite record identity/);
  });
});
