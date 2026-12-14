import { describe, expect, it } from "vitest";
import { createRestAdapter, presets } from "../../src/openapi/index.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createQuery } from "../../src/query/create.js";
import { isRecord } from "../../src/primitives/value.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";

const resource = makeResource();
const config = {
  dataSource: { kind: "rest", baseUrl: "https://api.test" },
  operations: [],
  resources: [resource],
};
const decode = (raw: unknown) => {
  const value = raw as { key: number; title: string };
  return { id: value.key, name: value.title };
};
const encode = (data: Readonly<Record<string, unknown>>, mode: "create" | "update") => ({
  title: data["name"],
  mode,
});

function bulkOperation(kind: "update" | "delete") {
  const selection = makeField({ name: "selection", type: "json", required: true });
  return makeOperation({
    id: `products.bulk${kind === "update" ? "Update" : "Delete"}`,
    path: `/products/bulk-${kind}`,
    body: {
      contentTypes: ["application/json"],
      fields: [selection],
      fieldsByContentType: { "application/json": [selection] },
      required: true,
    },
  });
}

it("should_disable_undeclared_query_features_when_list_params_are_custom", () => {
  const adapter = createRestAdapter(config, {
    resources: { products: { listParams: () => ({ offset: "0" }) } },
  });

  expect(adapter.capabilities(resource)).toMatchObject({
    search: false,
    cursor: false,
    total: false,
    filterOps: [],
    getMany: "fanout",
    selectAllMatching: false,
  });
});

it("should_report_resource_capabilities_when_they_are_declared", () => {
  const adapter = createRestAdapter(config, {
    resources: {
      products: {
        listParams: () => ({ offset: "0" }),
        search: true,
        cursor: true,
        total: true,
        filterOps: ["eq"],
      },
    },
  });

  expect(adapter.capabilities(resource)).toMatchObject({
    search: true,
    cursor: true,
    total: true,
    filterOps: ["eq"],
    getMany: "fanout",
  });
});

it.each([{ filterOps: [] }, { filterOps: ["eq"] }] as const)(
  "should_report_fanout_when_declared_filter_operators_are_$filterOps",
  ({ filterOps }) => {
    const adapter = createRestAdapter(config, { resources: { products: { filterOps } } });

    expect(adapter.capabilities(resource).getMany).toBe("fanout");
  },
);

it("should_fetch_individual_records_when_declared_filters_exclude_in", async () => {
  const fake = fakeFetch({
    "GET https://api.test/products/7": () => jsonResponse({ id: 7, name: "Desk" }),
    "GET https://api.test/products/8": () => jsonResponse({ id: 8, name: "Chair" }),
  });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    resources: { products: { filterOps: ["eq"] } },
  });

  expect(await adapter.getMany(resource, [7, 8])).toEqual({
    records: [
      { id: 7, name: "Desk" },
      { id: 8, name: "Chair" },
    ],
    missing: [],
  });
});

it.each([false, true])(
  "should_reject_async_list_params_before_transport_when_promise_rejects_is_%s",
  async (rejects) => {
    const fake = fakeFetch({
      "GET https://api.test/products": () => jsonResponse({ data: [] }),
    });
    const settings = { listParams: () => ({ filter_status: "draft" }) };
    Reflect.set(settings, "listParams", () =>
      rejects
        ? Promise.reject(new Error("Invalid asynchronous parameters"))
        : Promise.resolve(new URLSearchParams({ filter_status: "draft" })),
    );
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: { products: settings },
    });

    await expect(adapter.list(resource, createQuery())).rejects.toMatchObject({
      delivery: "notSent",
    });
    expect(fake.requests).toEqual([]);
  },
);

it("should_disable_select_all_when_native_bulk_uses_custom_list_params", () => {
  const adapter = createRestAdapter(
    { ...config, operations: [bulkOperation("update"), bulkOperation("delete")] },
    { resources: { products: { listParams: () => ({ filter_status: "draft" }) } } },
  );

  expect(adapter.capabilities(resource)).toMatchObject({
    bulk: "native",
    selectAllMatching: false,
  });
});

it.each(["update", "delete"] as const)(
  "should_refuse_query_selection_before_transport_when_%s_uses_custom_list_params",
  async (kind) => {
    const fake = fakeFetch({
      [`POST https://api.test/products/bulk-${kind}`]: () =>
        jsonResponse({ succeeded: [7], failed: [], unconfirmed: [] }),
    });
    const adapter = createRestAdapter(
      { ...config, operations: [bulkOperation(kind)] },
      {
        fetch: fake.fetch,
        resources: { products: { listParams: () => ({ filter_status: "draft" }) } },
      },
    );
    const selection = {
      kind: "query",
      query: createQuery({ filters: [{ field: "status", op: "eq", value: "draft" }] }),
      except: [8],
    } as const;

    await expect(
      kind === "update"
        ? adapter.updateMany(resource, selection, { status: "published" })
        : adapter.deleteMany(resource, selection),
    ).rejects.toMatchObject({ delivery: "notSent" });
    expect(fake.requests).toEqual([]);
  },
);

it("should_reject_unknown_resource_options_when_creating_adapter", () => {
  expect(() => createRestAdapter(config, { resources: { prodcuts: {} } })).toThrow(
    /Unknown.*prodcuts/,
  );
});

it("should_resolve_sideloads_and_headers_when_list_response_hook_is_configured", async () => {
  const fake = fakeFetch({
    "GET https://api.test/products?page=1&per_page=25&tenant=store": () =>
      new Response(
        JSON.stringify({
          records: [{ key: 7, author: "a" }],
          included: { a: "Ada" },
        }),
        { headers: { "X-Count": "2", "X-Next": "cursor-2" } },
      ),
  });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    query: () => ({ tenant: "store" }),
    resources: {
      products: {
        list: (body, headers) => {
          if (!isRecord(body) || !Array.isArray(body["records"]) || !isRecord(body["included"]))
            throw new Error("Invalid document");
          const included = body["included"];
          return {
            items: body["records"].map((raw: unknown) => {
              if (!isRecord(raw) || typeof raw["author"] !== "string")
                throw new Error("Invalid record");
              return { key: raw["key"], title: included[raw["author"]] };
            }),
            total: Number(headers.get("X-Count")),
            nextCursor: headers.get("X-Next") ?? undefined,
          };
        },
        decode,
      },
    },
  });

  expect(await adapter.list(resource, createQuery())).toEqual({
    items: [{ id: 7, name: "Ada" }],
    total: 2,
    nextCursor: "cursor-2",
  });
});

it("should_classify_list_hook_failures_as_sent_when_response_arrives", async () => {
  const fake = fakeFetch({
    "GET https://api.test/products?page=1&per_page=25": () => jsonResponse({ data: [] }),
  });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    resources: {
      products: {
        list: () => {
          throw new Error("Cannot decode document");
        },
      },
    },
  });

  await expect(adapter.list(resource, createQuery())).rejects.toMatchObject({ delivery: "sent" });
});

it.each([Number.NaN, -1, Number.POSITIVE_INFINITY, 1.5, Number.MAX_SAFE_INTEGER + 1])(
  "should_reject_invalid_total_when_list_hook_returns_%s",
  async (total) => {
    const fake = fakeFetch({
      "GET https://api.test/products?page=1&per_page=25": () => jsonResponse({ data: [] }),
    });
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: { products: { list: () => ({ items: [], total }) } },
    });

    await expect(adapter.list(resource, createQuery())).rejects.toMatchObject({ delivery: "sent" });
  },
);

it.each([
  ["items", () => ({ items: "bad" })],
  ["async", () => Promise.reject(new Error("Async list hook"))],
  ["cursor", () => ({ items: [], nextCursor: 5 })],
  [
    "pagination",
    () => ({ items: [], pagination: { next: { kind: "offset", page: -1, perPage: 0 } } }),
  ],
] as const)("should_reject_malformed_list_result_when_hook_returns_%s", async (_name, hook) => {
  const fake = fakeFetch({
    "GET https://api.test/products?page=1&per_page=25": () => jsonResponse({ data: [] }),
  });
  const settings = { list: () => ({ items: [] }) };
  Reflect.set(settings, "list", hook);
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    resources: { products: settings },
  });

  await expect(adapter.list(resource, createQuery())).rejects.toMatchObject({ delivery: "sent" });
});

it.each([
  { scenario: "list_resolves", operation: "list", rejects: false },
  { scenario: "list_rejects", operation: "list", rejects: true },
  { scenario: "get_resolves", operation: "get", rejects: false },
  { scenario: "get_rejects", operation: "get", rejects: true },
] as const)(
  "should_reject_async_decoder_as_sent_when_$scenario",
  async ({ operation, rejects }) => {
    const fake = fakeFetch({
      "GET https://api.test/products?page=1&per_page=25": () => jsonResponse({ data: [{ id: 7 }] }),
      "GET https://api.test/products/7": () => jsonResponse({ id: 7 }),
    });
    const settings = { decode: () => ({ id: 7 }) };
    Reflect.set(settings, "decode", () =>
      rejects ? Promise.reject(new Error("Async decoder")) : Promise.resolve({ id: 7 }),
    );
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: { products: settings },
    });

    await expect(
      operation === "list" ? adapter.list(resource, createQuery()) : adapter.get(resource, 7),
    ).rejects.toMatchObject({ kind: "server", delivery: "sent" });
  },
);

describe("resource functions", () => {
  it("should_map_queries_and_decode_records_when_resource_hooks_are_configured", async () => {
    const fake = fakeFetch({
      "GET https://api.test/products?sort_by=name&sort_direction=desc&tag=a&tag=b": () =>
        jsonResponse({ results: [{ key: 7, title: "Desk" }] }),
      "GET https://api.test/products/7": () => jsonResponse({ data: { key: 7, title: "Desk" } }),
    });
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: {
        products: {
          mapping: {
            ...presets.generic,
            response: { itemsPath: "results", itemEnvelope: presets.laravel.response.itemEnvelope },
          },
          listParams: (q) => ({
            sort_by: q.sort[0]!.field,
            sort_direction: q.sort[0]!.dir,
            tag: ["a", "b"],
          }),
          decode,
        },
      },
    });
    expect(
      await adapter.list(resource, createQuery({ sort: [{ field: "name", dir: "desc" }] })),
    ).toEqual({ items: [{ id: 7, name: "Desk" }] });
    expect(await adapter.get(resource, 7)).toEqual({ id: 7, name: "Desk" });
  });

  it("should_encode_writes_and_validation_when_resource_encoder_is_configured", async () => {
    const fake = fakeFetch({
      "POST https://api.test/products": (req) =>
        req.headers.has("X-Validate")
          ? new Response(null, { status: 204, headers: { "X-Validated": "yes" } })
          : jsonResponse({ key: 7, title: "Desk" }),
      "PUT https://api.test/products/7": () => jsonResponse({ key: 7, title: "Chair" }),
    });
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      validateOnly: {
        headers: { "X-Validate": "yes" },
        confirm: { header: "X-Validated", value: "yes" },
      },
      resources: { products: { encode, decode } },
    });
    expect(await adapter.create(resource, { name: "Desk" })).toEqual({ id: 7, name: "Desk" });
    expect(await adapter.update(resource, 7, { name: "Chair" })).toEqual({ id: 7, name: "Chair" });
    await adapter.validate(
      resource,
      { mode: "create", data: { name: "Unsaved" } },
      { meta: { headers: { "X-Validate": "no" } } },
    );
    expect(fake.requests.map((r) => JSON.parse(r.body))).toEqual([
      { title: "Desk", mode: "create" },
      { title: "Chair", mode: "update" },
      { title: "Unsaved", mode: "create" },
    ]);
    expect(fake.requests[2]?.headers.get("X-Validate")).toBe("yes");
  });

  it("should_classify_hook_errors_when_preparing_or_decoding_requests", async () => {
    const fake = fakeFetch({ "PUT https://api.test/products/7": () => jsonResponse({ key: 7 }) });
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: {
        products: {
          encode: () => {
            throw new Error("bad input");
          },
        },
      },
    });
    await expect(adapter.update(resource, 7, {})).rejects.toMatchObject({ delivery: "notSent" });
    expect(fake.requests).toHaveLength(0);
    const broken = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: {
        products: {
          decode: () => {
            throw new Error("bad response");
          },
        },
      },
    });
    await expect(broken.update(resource, 7, {})).rejects.toMatchObject({ delivery: "sent" });
  });

  it("should_fan_out_reads_and_encode_bulk_writes_when_list_params_are_custom", async () => {
    const fake = fakeFetch({
      "GET https://api.test/products/7": () => jsonResponse({ key: 7, title: "Desk" }),
      "GET https://api.test/products/8": () => jsonResponse({ key: 8, title: "Chair" }),
      "PUT https://api.test/products/7": () => jsonResponse({ key: 7, title: "Updated" }),
      "PUT https://api.test/products/8": () => jsonResponse({ message: "Invalid" }, 422),
      "PUT https://api.test/products/9": () => {
        throw new Error("lost");
      },
    });
    const adapter = createRestAdapter(config, {
      fetch: fake.fetch,
      resources: {
        products: {
          listParams: (q) =>
            new URLSearchParams({ ids: (q.filters[0]!.value as number[]).join(",") }),
          encode,
          decode,
        },
      },
    });
    expect(await adapter.getMany(resource, [7, 8])).toEqual({
      records: [
        { id: 7, name: "Desk" },
        { id: 8, name: "Chair" },
      ],
      missing: [],
    });
    const result = await adapter.updateMany(
      resource,
      { kind: "ids", ids: [7, 8, 9] },
      { name: "Updated" },
    );
    expect(result.succeeded).toEqual([7]);
    expect(result.failed.map((f) => f.id)).toEqual([8]);
    expect(result.unconfirmed.map((f) => f.id)).toEqual([9]);
    expect(fake.requests.slice(2).map((r) => JSON.parse(r.body))).toEqual(
      Array.from({ length: 3 }, () => ({ title: "Updated", mode: "update" })),
    );
  });
});

describe("neutral config migration", () => {
  it("should_keep_transport_conventions_separate_when_resolving_config", () => {
    expect(resolveConfig(makeGenerated()).dataSource).not.toHaveProperty("mapping");
  });
  it.each(["mapping", "validateOnly"])(
    "should_report_migration_guidance_when_data_source_contains_%s",
    (key) => {
      expect(() => resolveConfig(makeGenerated(), { dataSource: { [key]: "laravel" } })).toThrow(
        /RestAdapterOptions/,
      );
    },
  );
  it("should_reject_json_api_mapping_when_creating_adapter", () => {
    expect(presets).not.toHaveProperty("jsonApi");
    expect(() => createRestAdapter(config, { mapping: "jsonApi" })).toThrow(/Unknown REST mapping/);
  });
});

it("should_validate_decoded_records_when_encoder_returns_null", async () => {
  const fake = fakeFetch({ "POST https://api.test/products": () => jsonResponse({ id: 7 }) });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    resources: { products: { encode: () => null } },
  });
  await adapter.create(resource, { name: "Desk" });
  expect(fake.requests[0]?.body).toBe("null");
  const invalid = createRestAdapter(config, {
    fetch: fake.fetch,
    resources: {
      products: {
        decode: () => null as unknown as Record<string, unknown>,
      },
    },
  });
  await expect(invalid.create(resource, {})).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
});

it("should_encode_record_payload_when_bulk_update_is_native", async () => {
  const selection = {
    name: "selection",
    type: "json",
    label: "Selection",
    required: true,
    readOnly: false,
    nullable: false,
  } as const;
  const operation = {
    id: "products.bulkUpdate",
    method: "post",
    path: "/products/bulk-update",
    label: "Bulk update",
    tags: [],
    params: [],
    resource: "products",
    scope: "collection",
    body: {
      contentTypes: ["application/json"],
      fields: [selection],
      fieldsByContentType: { "application/json": [selection] },
      required: true,
    },
  } as const;
  const fake = fakeFetch({
    "POST https://api.test/products/bulk-update": () =>
      jsonResponse({ succeeded: [7], failed: [], unconfirmed: [] }),
  });
  const adapter = createRestAdapter(
    { ...config, operations: [operation] },
    {
      fetch: fake.fetch,
      resources: { products: { encode } },
    },
  );
  expect(
    (await adapter.updateMany(resource, { kind: "ids", ids: [7] }, { name: "Updated" })).succeeded,
  ).toEqual([7]);
  expect(JSON.parse(fake.requests[0]!.body)).toEqual({
    selection: { ids: [7] },
    data: { title: "Updated", mode: "update" },
  });
});

it("should_decode_records_when_listing_nested_relations", async () => {
  const parent = makeResource({ name: "categories", path: "/categories" });
  const operation = {
    id: "categories.products",
    method: "get",
    path: "/categories/{id}/products",
    label: "Products",
    tags: [],
    params: [],
    resource: "categories",
    scope: "member",
  } as const;
  const fake = fakeFetch({
    "GET https://api.test/categories/1/products?page=1&per_page=25": () =>
      jsonResponse({ results: [{ key: 7, title: "Desk" }] }),
  });
  const adapter = createRestAdapter(
    { ...config, operations: [operation] },
    {
      fetch: fake.fetch,
      resources: {
        products: { mapping: { ...presets.generic, response: { itemsPath: "results" } }, decode },
      },
    },
  );
  const result = await adapter.listRelated({
    parent,
    parentId: 1,
    child: resource,
    relation: {
      name: "products",
      kind: "hasMany",
      label: "Products",
      resource: "products",
      foreignKey: "category_id",
      operationId: operation.id,
    },
    query: createQuery(),
  });
  expect(result.items).toEqual([{ id: 7, name: "Desk" }]);
});

it("should_apply_resource_mapping_when_aggregating_records", async () => {
  const operation = {
    id: "products.aggregate",
    method: "get",
    path: "/products/aggregate",
    label: "Aggregate",
    tags: [],
    params: [],
    resource: "products",
    scope: "collection",
  } as const;
  const fake = fakeFetch({
    "GET https://api.test/products/aggregate?metric=count&groupBy=name&filter%5Bname%5D=Desk": () =>
      jsonResponse({ results: [{ key: "Desk", value: 1 }] }),
  });
  const adapter = createRestAdapter(
    { ...config, operations: [operation] },
    {
      fetch: fake.fetch,
      resources: {
        products: { mapping: { ...presets.laravel, response: { itemsPath: "results" } } },
      },
    },
  );
  expect(
    await adapter.aggregate(resource, {
      metric: { fn: "count" },
      groupBy: { field: "name" },
      filters: [{ field: "name", op: "eq", value: "Desk" }],
    }),
  ).toEqual([{ key: "Desk", value: 1 }]);
});

it("should_apply_resource_error_mapping_when_recovering_operations", async () => {
  const operation = {
    id: "products.publish",
    method: "post",
    path: "/products/publish",
    label: "Publish",
    tags: [],
    params: [],
    resource: "products",
    scope: "collection",
  } as const;
  let recovered = false;
  const fake = fakeFetch({
    "POST https://api.test/products/publish": () =>
      recovered ? jsonResponse({ ok: true }) : jsonResponse({ message: "Expired" }, 419),
  });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    recover: async () => {
      recovered = true;
      return true;
    },
    resources: { products: { mapping: "laravel" } },
  });
  expect(await adapter.invoke(operation)).toEqual({ ok: true });
  expect(fake.requests).toHaveLength(2);
});

it("should_reject_missing_parameters_when_listing_nested_relations", async () => {
  const parent = makeResource({ name: "categories", path: "/categories" });
  const tenant = {
    name: "tenant",
    in: "query",
    required: true,
    field: {
      name: "tenant",
      type: "string",
      label: "Tenant",
      required: true,
      readOnly: false,
      nullable: false,
    },
  } as const;
  const operation = {
    id: "categories.products",
    method: "get",
    path: "/categories/{id}/products",
    label: "Products",
    tags: [],
    params: [tenant],
    resource: "categories",
    scope: "member",
  } as const;
  const fake = fakeFetch({
    "GET https://api.test/categories/1/products?page=1&per_page=25": () =>
      jsonResponse({ data: [] }),
  });
  const adapter = createRestAdapter({ ...config, operations: [operation] }, { fetch: fake.fetch });
  await expect(
    adapter.listRelated({
      parent,
      parentId: 1,
      child: resource,
      relation: {
        name: "products",
        kind: "hasMany",
        label: "Products",
        resource: "products",
        foreignKey: "category_id",
        operationId: operation.id,
      },
      query: createQuery(),
    }),
  ).rejects.toMatchObject({ delivery: "notSent" });
  expect(fake.requests).toHaveLength(0);
});

it.each([false, true])("should_decode_non_object_records_when_wrapped_is_%s", async (wrapped) => {
  const tuple = [7, "Desk"];
  const fake = fakeFetch({
    "GET https://api.test/products?page=1&per_page=25": () => jsonResponse({ data: [tuple] }),
    "GET https://api.test/products/7": () => jsonResponse(wrapped ? { data: tuple } : tuple),
    "POST https://api.test/products": () => jsonResponse(wrapped ? { data: tuple } : tuple),
    "PUT https://api.test/products/7": () => jsonResponse(wrapped ? { data: tuple } : tuple),
  });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    mapping: "laravel",
    resources: {
      products: {
        decode: (raw) => {
          if (!Array.isArray(raw)) throw new Error("Expected tuple");
          return { id: raw[0], name: raw[1] };
        },
      },
    },
  });
  const expected = { id: 7, name: "Desk" };
  expect((await adapter.list(resource, createQuery())).items).toEqual([expected]);
  expect(await adapter.get(resource, 7)).toEqual(expected);
  expect(await adapter.create(resource, { name: "Desk" })).toEqual(expected);
  expect(await adapter.update(resource, 7, { name: "Desk" })).toEqual(expected);
});

it("should_reject_async_encoders_when_preparing_writes", async () => {
  const fake = fakeFetch({ "POST https://api.test/products": () => jsonResponse({ id: 7 }) });
  const adapter = createRestAdapter(config, {
    fetch: fake.fetch,
    resources: {
      products: {
        encode: async () => ({ title: "Desk" }),
      },
    },
  });
  await expect(adapter.create(resource, { name: "Desk" })).rejects.toMatchObject({
    delivery: "notSent",
  });
  expect(fake.requests).toHaveLength(0);
});

it("should_warn_once_when_list_params_drop_a_requested_sort", async () => {
  const warnings: string[] = [];
  const adapter = createRestAdapter(config, {
    fetch: async () => jsonResponse({ data: [] }),
    warn: (message) => warnings.push(message),
    resources: { products: { listParams: () => ({ page: "1" }) } },
  });
  const sorted = { ...createQuery(), sort: [{ field: "dispatch_date", dir: "desc" as const }] };

  await adapter.list(resource, sorted);
  await adapter.list(resource, sorted);

  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain("dispatch_date");
  expect(warnings[0]).toContain("products");
});

it("should_stay_quiet_when_list_params_send_the_sort", async () => {
  const warnings: string[] = [];
  const adapter = createRestAdapter(config, {
    fetch: async () => jsonResponse({ data: [] }),
    warn: (message) => warnings.push(message),
    resources: {
      products: { listParams: (query) => ({ sort_by: query.sort.map((s) => s.field).join(",") }) },
    },
  });

  await adapter.list(resource, { ...createQuery(), sort: [{ field: "year", dir: "asc" }] });

  expect(warnings).toEqual([]);
});
