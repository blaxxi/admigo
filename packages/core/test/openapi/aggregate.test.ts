import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import type { OperationDef } from "../../src/model/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const AGGREGATE_URL = `${BASE}/api/orders/aggregate`;
const ORDERS = makeResource({
  name: "orders",
  path: "/api/orders",
  fields: [
    makeField({ name: "status", type: "enum", enumValues: ["pending", "paid"] }),
    makeField({ name: "total", type: "money" }),
    makeField({ name: "placed_on", type: "date" }),
  ],
});
const METRICS = ["count", "sum:total"];
const GROUPS = ["status", "placed_on:day"];
const SUM_BY_DAY = {
  metric: { fn: "sum", field: "total" },
  groupBy: { field: "placed_on", bucket: "day" },
} as const;
const BUCKETS = [
  { key: "2026-11-01", value: 184.5 },
  { key: "2026-11-02", value: 42 },
];

function enumParam(name: string, values: readonly string[]): OperationDef["params"][number] {
  return {
    name,
    in: "query",
    required: false,
    field: makeField({ name, type: "enum", enumValues: values }),
  };
}

function aggregateOperation(params: OperationDef["params"] = []): OperationDef {
  return makeOperation({
    id: "orders.aggregate",
    method: "get",
    path: "/api/orders/aggregate",
    resource: "orders",
    scope: "collection",
    params,
  });
}

function adapterFor(routes: Record<string, Route>, operations: readonly OperationDef[]) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig({ operations }), {
    mapping: "laravel",
    fetch: fake.fetch,
  });
  return { adapter, requests: fake.requests };
}

describe("rest aggregate", () => {
  it("should_report_native_aggregate_when_the_resource_declares_an_aggregate_operation", () => {
    const { adapter } = adapterFor({}, [aggregateOperation()]);

    expect(adapter.capabilities(ORDERS).aggregate).toBe("native");
  });

  it("should_not_report_native_aggregate_when_the_operation_is_missing", () => {
    const { adapter } = adapterFor({}, [aggregateOperation()]);
    const customers = makeResource({ name: "customers", path: "/api/customers" });

    expect(adapter.capabilities(customers).aggregate).toBeUndefined();
  });

  it("should_send_metric_group_and_filters_in_the_list_encoding", async () => {
    const url = `${AGGREGATE_URL}?metric=sum%3Atotal&groupBy=placed_on%3Aday&filter%5Bstatus%5D=paid`;
    const { adapter, requests } = adapterFor(
      { [`GET ${url}`]: () => jsonResponse({ data: BUCKETS }) },
      [aggregateOperation()],
    );

    const buckets = await adapter.aggregate(ORDERS, {
      ...SUM_BY_DAY,
      filters: [{ field: "status", op: "eq", value: "paid" }],
    });

    expect(requests.map((request) => request.url)).toEqual([url]);
    expect(buckets).toEqual(BUCKETS);
  });

  it("should_send_a_date_range_through_the_params_the_field_declares", async () => {
    const dated = makeResource({
      name: "orders",
      path: "/api/orders",
      fields: [
        makeField({
          name: "placed_on",
          type: "date",
          filterOps: ["gte", "lt"],
          filterParams: { gte: "placed_from", lt: "placed_before" },
        }),
      ],
    });
    const url = `${AGGREGATE_URL}?metric=count&placed_from=2026-10-01&placed_before=2026-11-01`;
    const { adapter, requests } = adapterFor(
      { [`GET ${url}`]: () => jsonResponse({ data: [{ key: null, value: 3 }] }) },
      [aggregateOperation()],
    );

    await adapter.aggregate(dated, {
      metric: { fn: "count" },
      filters: [
        { field: "placed_on", op: "gte", value: "2026-10-01" },
        { field: "placed_on", op: "lt", value: "2026-11-01" },
      ],
    });

    expect(requests.map((request) => request.url)).toEqual([url]);
  });

  it("should_offer_hour_buckets_when_the_operation_lists_an_hourly_grouping", async () => {
    const url = `${AGGREGATE_URL}?metric=count&groupBy=placed_on%3Ahour`;
    const { adapter, requests } = adapterFor(
      { [`GET ${url}`]: () => jsonResponse({ data: [{ key: "2026-11-01T09:00:00Z", value: 2 }] }) },
      [aggregateOperation([enumParam("groupBy", ["placed_on:day", "placed_on:hour"])])],
    );

    const buckets = await adapter.aggregate(ORDERS, {
      metric: { fn: "count" },
      groupBy: { field: "placed_on", bucket: "hour" },
    });

    expect(adapter.capabilities(ORDERS).hourBuckets).toBe(true);
    expect(requests.map((request) => request.url)).toEqual([url]);
    expect(buckets).toEqual([{ key: "2026-11-01T09:00:00Z", value: 2 }]);
  });

  it("should_not_offer_hour_buckets_without_a_declared_hourly_grouping", () => {
    const { adapter } = adapterFor({}, [aggregateOperation()]);

    expect(adapter.capabilities(ORDERS).hourBuckets).toBeFalsy();
  });

  it("should_send_only_the_metric_when_ungrouped", async () => {
    const url = `${AGGREGATE_URL}?metric=count`;
    const { adapter } = adapterFor(
      { [`GET ${url}`]: () => jsonResponse({ data: [{ key: null, value: 12 }] }) },
      [aggregateOperation()],
    );

    await expect(adapter.aggregate(ORDERS, { metric: { fn: "count" } })).resolves.toEqual([
      { key: null, value: 12 },
    ]);
  });

  it("should_read_numeric_keys_and_numeric_strings_as_buckets", async () => {
    const url = `${AGGREGATE_URL}?metric=count&groupBy=status`;
    const { adapter } = adapterFor(
      { [`GET ${url}`]: () => jsonResponse({ data: [{ key: 7, value: "3" }] }) },
      [aggregateOperation()],
    );

    const buckets = await adapter.aggregate(ORDERS, {
      metric: { fn: "count" },
      groupBy: { field: "status" },
    });

    expect(buckets).toEqual([{ key: "7", value: 3 }]);
  });

  it.each([
    ["a metric", { metric: { fn: "avg", field: "total" } }],
    ["a grouping", { metric: { fn: "count" }, groupBy: { field: "placed_on", bucket: "week" } }],
  ] as const)(
    "should_reject_unsupported_without_a_request_when_the_spec_does_not_declare_%s",
    async (_, request) => {
      const { adapter, requests } = adapterFor({}, [
        aggregateOperation([enumParam("metric", METRICS), enumParam("groupBy", GROUPS)]),
      ]);

      await expect(adapter.aggregate(ORDERS, request)).rejects.toEqual(
        expect.objectContaining({ kind: "unsupported", delivery: "notSent" }),
      );
      expect(requests).toHaveLength(0);
    },
  );

  it.each([
    ["no list", { data: { key: "a", value: 1 } }],
    ["a bucket without value", { data: [{ key: "a" }] }],
    ["a non-numeric value", { data: [{ key: "a", value: "many" }] }],
    ["an object key", { data: [{ key: { id: 1 }, value: 1 }] }],
  ])("should_reject_server_error_when_the_answer_has_%s", async (_, body) => {
    const url = `${AGGREGATE_URL}?metric=count`;
    const { adapter } = adapterFor({ [`GET ${url}`]: () => jsonResponse(body) }, [
      aggregateOperation(),
    ]);

    await expect(adapter.aggregate(ORDERS, { metric: { fn: "count" } })).rejects.toEqual(
      expect.objectContaining({ kind: "server" }),
    );
  });

  it("should_reject_unsupported_when_the_resource_has_no_aggregate_operation", async () => {
    const { adapter } = adapterFor({}, []);

    await expect(adapter.aggregate(ORDERS, { metric: { fn: "count" } })).rejects.toEqual(
      expect.objectContaining({ kind: "unsupported", delivery: "notSent" }),
    );
  });

  it("should_detect_the_aggregate_endpoint_from_an_openapi_spec", () => {
    const list = { get: { responses: { "200": { description: "ok" } } } };
    const spec = {
      openapi: "3.1.0",
      paths: {
        "/orders": list,
        "/orders/{order}": list,
        "/orders/aggregate": {
          get: { operationId: "orders.aggregate", responses: { "200": { description: "ok" } } },
        },
      },
    };
    const config = resolveConfig(
      introspectOpenApi(spec, { specUrl: `${BASE}/spec.json`, baseUrl: BASE }),
    );

    const admin = createAdmin(config, { adapter: createRestAdapter(config) });

    expect(admin.resources.map((resource) => resource.def.name)).toEqual(["orders"]);
    expect(admin.resource("orders").capabilities().aggregate).toBe("native");
  });
});
