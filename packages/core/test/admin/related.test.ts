import { describe, expect, it } from "vitest";
import type { DataAdapter, RelatedListRequest } from "../../src/adapter/index.js";
import { listRelated } from "../../src/admin/related.js";
import { createQuery } from "../../src/query/create.js";
import type { Query, OperationDef, RelationDef } from "../../src/model/index.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PARENT_ID = 42;
const OTHER_ID = 7;
const PAGE_SIZE = 10;
const RESERVED_PARAM = "__proto__";
const NESTED_PATH = "/customers/42/orders";
const customers = makeResource({ name: "customers", path: "/customers" });
const orders = makeResource({ name: "orders", path: "/orders" });
const filterRelation: RelationDef = {
  name: "orders",
  label: "Orders",
  resource: "orders",
  foreignKey: "customer_id",
  kind: "hasMany",
};
const nestedRelation: RelationDef = { ...filterRelation, operationId: "customers.orders" };

function queryParam(name: string) {
  return { name, in: "query" as const, required: false, field: makeField({ name }) };
}

const nestedOperation = makeOperation({
  id: "customers.orders",
  method: "get",
  path: "/customers/{customer}/orders",
  resource: "customers",
  scope: "member",
  params: [queryParam("filter[status]"), queryParam("sort")],
});
const rows = [{ id: 1 }, { id: 2 }];

function setup(
  routes: Record<string, () => Response>,
  operations: readonly OperationDef[] = [nestedOperation],
) {
  const backend = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig({ operations }), {
    mapping: "laravel",
    fetch: backend.fetch,
  });
  return { adapter, requests: backend.requests };
}

function related(relation: RelationDef, query: Query = createQuery()): RelatedListRequest {
  return { parent: customers, parentId: PARENT_ID, relation, child: orders, query };
}

function pathsOf(requests: readonly { url: string }[]): string[] {
  return requests.map((r) => new URL(r.url).pathname);
}

function queryOf(url: string): URLSearchParams {
  return new URL(url).searchParams;
}

describe("listRelated", () => {
  it("should_filter_child_list_by_foreign_key_when_relation_has_no_operation", async () => {
    const url = `${BASE}/orders?filter%5Bcustomer_id%5D=42&page=1&per_page=10`;
    const { adapter, requests } = setup({ [`GET ${url}`]: () => jsonResponse({ data: rows }) });
    const query = createQuery({ page: { kind: "offset", page: 1, perPage: PAGE_SIZE } });

    const result = await listRelated(adapter, related(filterRelation, query));

    expect(result.items).toEqual(rows);
    expect(requests).toHaveLength(1);
  });

  it("should_replace_existing_filters_on_foreign_key_when_filtering", async () => {
    const { adapter, requests } = setup({
      [`GET ${BASE}/orders?filter%5Bstatus%5D=paid&filter%5Bcustomer_id%5D=42&page=1&per_page=25`]:
        () => jsonResponse({ data: rows }),
    });
    const query = createQuery({
      filters: [
        { field: "customer_id", op: "eq", value: OTHER_ID },
        { field: "status", op: "eq", value: "paid" },
      ],
    });

    await listRelated(adapter, related(filterRelation, query));

    const params = queryOf(requests[0]?.url ?? "");
    expect(params.getAll("filter[customer_id]")).toEqual([String(PARENT_ID)]);
    expect(params.get("filter[status]")).toBe("paid");
  });

  it("should_call_nested_route_with_parent_id_when_relation_has_operation", async () => {
    const { adapter, requests } = setup({
      [`GET ${BASE}${NESTED_PATH}?page=1&per_page=25`]: () => jsonResponse({ data: rows }),
    });

    const result = await listRelated(adapter, related(nestedRelation));

    expect(result.items).toEqual(rows);
    expect(pathsOf(requests)).toEqual([NESTED_PATH]);
  });

  it("should_parse_total_when_nested_response_has_meta", async () => {
    const total = 31;
    const { adapter } = setup({
      [`GET ${BASE}${NESTED_PATH}?page=1&per_page=25`]: () =>
        jsonResponse({ data: rows, meta: { total } }),
    });

    const result = await listRelated(adapter, related(nestedRelation));

    expect(result.total).toBe(total);
  });

  it("should_send_declared_filters_and_sort_when_nested_route_accepts_them", async () => {
    const { adapter, requests } = setup({
      [`GET ${BASE}${NESTED_PATH}?filter%5Bstatus%5D=paid&sort=-total&page=1&per_page=25`]: () =>
        jsonResponse({ data: rows }),
    });
    const query = createQuery({
      filters: [
        { field: "status", op: "eq", value: "paid" },
        { field: "customer_id", op: "eq", value: OTHER_ID },
      ],
      sort: [{ field: "total", dir: "desc" }],
    });

    await listRelated(adapter, related(nestedRelation, query));

    expect(pathsOf(requests)).toEqual([NESTED_PATH]);
  });

  it("should_use_filter_path_when_nested_route_does_not_declare_a_filter", async () => {
    const { adapter, requests } = setup({
      [`GET ${BASE}/orders?filter%5Bplaced_on%5D=2026-01-01&filter%5Bcustomer_id%5D=42&page=1&per_page=25`]:
        () => jsonResponse({ data: rows }),
    });
    const query = createQuery({
      filters: [{ field: "placed_on", op: "eq", value: "2026-01-01" }],
    });

    await listRelated(adapter, related(nestedRelation, query));

    expect(pathsOf(requests)).toEqual(["/orders"]);
  });

  it("should_use_filter_path_when_nested_route_does_not_accept_sort", async () => {
    const withoutSort = makeOperation({ ...nestedOperation, params: [] });
    const { adapter, requests } = setup(
      {
        [`GET ${BASE}/orders?filter%5Bcustomer_id%5D=42&sort=total&page=1&per_page=25`]: () =>
          jsonResponse({ data: rows }),
      },
      [withoutSort],
    );
    const query = createQuery({ sort: [{ field: "total", dir: "asc" }] });

    await listRelated(adapter, related(nestedRelation, query));

    expect(pathsOf(requests)).toEqual(["/orders"]);
  });

  it("should_call_nested_route_without_unaccepted_params_when_the_child_path_is_nested", async () => {
    const withoutSort = makeOperation({ ...nestedOperation, params: [] });
    const { adapter, requests } = setup(
      { [`GET ${BASE}${NESTED_PATH}?page=1&per_page=25`]: () => jsonResponse({ data: rows }) },
      [withoutSort],
    );
    const nestedOrders = makeResource({ name: "orders", path: "/customers/{customer}/orders" });
    const query = createQuery({ sort: [{ field: "total", dir: "desc" }] });

    await listRelated(adapter, { ...related(nestedRelation, query), child: nestedOrders });

    expect(pathsOf(requests)).toEqual([NESTED_PATH]);
  });

  it("should_use_filter_path_when_the_relation_operation_is_unknown", async () => {
    const { adapter, requests } = setup({
      [`GET ${BASE}/orders?filter%5Bcustomer_id%5D=42&page=1&per_page=25`]: () =>
        jsonResponse({ data: rows }),
    });
    const relation = { ...nestedRelation, operationId: "customers.listOrders" };

    await listRelated(adapter, related(relation));

    expect(pathsOf(requests)).toEqual(["/orders"]);
  });

  it("should_use_filter_path_when_the_relation_operation_is_not_under_the_parent", async () => {
    const unrelated = makeOperation({
      ...nestedOperation,
      id: "warehouses.orders",
      path: "/warehouses/{warehouse}/orders",
    });
    const { adapter, requests } = setup(
      {
        [`GET ${BASE}/orders?filter%5Bcustomer_id%5D=42&page=1&per_page=25`]: () =>
          jsonResponse({ data: rows }),
      },
      [unrelated],
    );
    const relation = { ...nestedRelation, operationId: unrelated.id };

    await listRelated(adapter, related(relation));

    expect(pathsOf(requests)).toEqual(["/orders"]);
  });

  it("should_forward_request_options_when_calling_nested_route", async () => {
    const { adapter, requests } = setup({
      [`GET ${BASE}${NESTED_PATH}?page=1&per_page=25&locale=en`]: () =>
        jsonResponse({ data: rows }),
    });

    await listRelated(adapter, { ...related(nestedRelation), meta: { query: { locale: "en" } } });

    expect(requests).toHaveLength(1);
  });

  it("should_send_a_reserved_param_name_when_the_nested_route_declares_it", async () => {
    const reserved = makeOperation({ ...nestedOperation, params: [queryParam(RESERVED_PARAM)] });
    const mapping = { ...presets.laravel, search: { param: RESERVED_PARAM } };
    const backend = fakeFetch({
      [`GET ${BASE}${NESTED_PATH}?__proto__=tea&page=1&per_page=25`]: () =>
        jsonResponse({ data: rows }),
    });
    const adapter = createRestAdapter(restConfig({ operations: [reserved] }), {
      mapping,
      fetch: backend.fetch,
    });

    await listRelated(adapter, related(nestedRelation, createQuery({ search: "tea" })));

    expect(pathsOf(backend.requests)).toEqual([NESTED_PATH]);
  });

  it("should_list_by_foreign_key_when_the_adapter_has_no_related_listing", async () => {
    const { adapter: rest, requests } = setup({
      [`GET ${BASE}/orders?filter%5Bcustomer_id%5D=42&page=1&per_page=25`]: () =>
        jsonResponse({ data: rows }),
    });
    const adapter: DataAdapter = { ...rest, listRelated: undefined };

    const result = await listRelated(adapter, related(nestedRelation));

    expect(result.items).toEqual(rows);
    expect(pathsOf(requests)).toEqual(["/orders"]);
  });
});

describe("children whose list cannot filter by the parent key", () => {
  const FIRST = { id: 1, customer_id: PARENT_ID };
  const THIRD = { id: 3, customer_id: PARENT_ID };
  const OWN = [FIRST, THIRD];
  const ALL = [FIRST, { id: 2, customer_id: OTHER_ID }, THIRD, { id: 4, customer_id: OTHER_ID }];
  const unfiltered = makeResource({
    name: "orders",
    path: "/orders",
    fields: [
      makeField({ name: "id", type: "integer" }),
      makeField({
        name: "customer_id",
        type: "relation",
        filterOps: [],
        relation: { resource: "customers", kind: "belongsTo" },
      }),
    ],
  });

  function ignoringFilters(): { readonly adapter: DataAdapter; readonly seen: Query[] } {
    const seen: Query[] = [];
    const adapter: DataAdapter = {
      capabilities: () => ({
        getMany: "fanout",
        bulk: "none",
        selectAllMatching: false,
        search: false,
        cursor: false,
        total: true,
      }),
      list: (_def, query) => {
        seen.push(query);
        const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: ALL.length };
        const items = ALL.slice((page.page - 1) * page.perPage, page.page * page.perPage);
        return Promise.resolve({ items, total: ALL.length });
      },
      get: () => Promise.resolve({}),
    };
    return { adapter, seen };
  }

  it("should_match_the_rows_locally_when_the_list_declares_no_filter_by_the_key", async () => {
    const { adapter, seen } = ignoringFilters();
    const query = createQuery({ page: { kind: "offset", page: 1, perPage: PAGE_SIZE } });

    const result = await listRelated(adapter, {
      ...related(filterRelation, query),
      child: unfiltered,
    });

    expect(result.items).toEqual(OWN);
    expect(result.total).toBe(OWN.length);
    expect(seen.flatMap((sent) => sent.filters)).toEqual([]);
  });

  it("should_refuse_a_cursor_list_that_cannot_filter_by_the_key", async () => {
    const { adapter } = ignoringFilters();
    const query = createQuery({ page: { kind: "cursor", first: PAGE_SIZE } });

    await expect(
      listRelated(adapter, { ...related(filterRelation, query), child: unfiltered }),
    ).rejects.toMatchObject({ kind: "unsupported" });
  });
});
