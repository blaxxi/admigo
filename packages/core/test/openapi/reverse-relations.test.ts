import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { withReverseRelations } from "../../src/openapi/relations.js";
import { makeField, makeOperation, makeResource } from "../factories.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const options: Parameters<typeof introspectOpenApi>[1] = {
  specUrl: "http://localhost:8080/docs/api.json",
  baseUrl: "http://localhost:8080/api",
};
const ID_PROPERTY = { type: "integer" };

type Properties = Record<string, unknown>;

function jsonResponse(schema: unknown) {
  return {
    responses: { "200": { description: "OK", content: { "application/json": { schema } } } },
  };
}

function collectionPaths(name: string, properties: Properties) {
  const item = { type: "object", required: ["id"], properties: { id: ID_PROPERTY, ...properties } };
  return {
    [`/${name}`]: { get: jsonResponse({ type: "array", items: item }) },
    [`/${name}/{id}`]: { get: jsonResponse(item) },
  };
}

function specOf(resources: Record<string, Properties>, extraPaths: Record<string, unknown> = {}) {
  const paths = Object.entries(resources).reduce(
    (all, [name, properties]) => ({ ...all, ...collectionPaths(name, properties) }),
    extraPaths,
  );
  return { openapi: "3.1.0", paths };
}

function relationsOf(spec: unknown, resourceName: string) {
  const resource = introspectOpenApi(spec, options).resources.find((r) => r.name === resourceName);
  if (!resource) throw new Error(`missing resource ${resourceName}`);
  return resource.relations;
}

const nestedOrders = {
  "/customers/{customer}/orders": { get: { operationId: "customers.orders", ...jsonResponse({}) } },
};
const customerOrderResources = {
  customers: {},
  orders: { customer_id: ID_PROPERTY },
};

describe("reverse relations", () => {
  it("should_emit_products_relation_when_products_reference_categories", () => {
    const relations = relationsOf(lumenStoreSpec, "categories");

    expect(relations).toEqual([
      expect.objectContaining({
        name: "products",
        resource: "products",
        foreignKey: "category_id",
        kind: "hasMany",
      }),
    ]);
  });

  it("should_emit_orders_relation_when_orders_reference_customers", () => {
    const relations = relationsOf(lumenStoreSpec, "customers");

    expect(relations).toEqual([
      expect.objectContaining({ name: "orders", resource: "orders", foreignKey: "customer_id" }),
    ]);
  });

  it("should_omit_relations_when_no_resource_references_it", () => {
    expect(relationsOf(lumenStoreSpec, "orders")).toBeUndefined();
    expect(relationsOf(lumenStoreSpec, "products")).toBeUndefined();
  });

  it("should_leave_operation_id_unset_when_no_nested_route_exists", () => {
    expect(relationsOf(lumenStoreSpec, "customers")?.[0]).not.toHaveProperty("operationId");
  });

  it("should_set_operation_id_when_nested_list_route_exists", () => {
    const relations = relationsOf(specOf(customerOrderResources, nestedOrders), "customers");

    expect(relations?.[0]).toMatchObject({ name: "orders", operationId: "customers.orders" });
  });

  it("should_ignore_nested_route_when_method_is_not_get", () => {
    const post = {
      "/customers/{customer}/orders": { post: { operationId: "customers.addOrder" } },
    };

    const relations = relationsOf(specOf(customerOrderResources, post), "customers");

    expect(relations?.[0]).not.toHaveProperty("operationId");
  });

  it("should_ignore_nested_route_when_segment_differs_from_child", () => {
    const other = {
      "/customers/{customer}/invoices": nestedOrders["/customers/{customer}/orders"],
    };

    const relations = relationsOf(specOf(customerOrderResources, other), "customers");

    expect(relations?.[0]).not.toHaveProperty("operationId");
  });

  it("should_ignore_nested_route_when_segment_differs_only_in_case", () => {
    const upper = {
      "/customers/{customer}/Orders": nestedOrders["/customers/{customer}/orders"],
    };

    const relations = relationsOf(specOf(customerOrderResources, upper), "customers");

    expect(relations?.[0]).not.toHaveProperty("operationId");
  });

  it("should_set_operation_id_when_nested_route_has_a_trailing_slash", () => {
    const slashed = {
      "/customers/{customer}/orders/": nestedOrders["/customers/{customer}/orders"],
    };

    const relations = relationsOf(specOf(customerOrderResources, slashed), "customers");

    expect(relations?.[0]).toMatchObject({ operationId: "customers.orders" });
  });

  it("should_emit_relation_when_foreign_key_is_camel_case", () => {
    const spec = specOf({ customers: {}, orders: { customerId: ID_PROPERTY } });

    expect(relationsOf(spec, "customers")).toEqual([
      expect.objectContaining({ name: "orders", foreignKey: "customerId" }),
    ]);
  });

  it("should_sort_relations_by_name_when_several_children_reference_parent", () => {
    const spec = specOf({
      customers: {},
      reviews: { customer_id: ID_PROPERTY },
      orders: { customer_id: ID_PROPERTY },
    });

    expect(relationsOf(spec, "customers")?.map((r) => r.name)).toEqual(["orders", "reviews"]);
  });

  it("should_label_relation_from_name_when_emitted", () => {
    expect(relationsOf(lumenStoreSpec, "customers")?.[0]?.label).toBe("Orders");
  });
});

function foreignKey(name: string, resource: string) {
  return makeField({ name, type: "relation", relation: { resource, kind: "belongsTo" } });
}

describe("withReverseRelations", () => {
  const customers = makeResource({ name: "customers", path: "/customers" });
  const twoKeyOrders = makeResource({
    name: "orders",
    path: "/orders",
    fields: [foreignKey("customer_id", "customers"), foreignKey("billing_id", "customers")],
  });
  const nestedOperation = makeOperation({
    id: "customers.orders",
    method: "get",
    path: "/customers/{customer}/orders",
  });

  it("should_name_relations_by_foreign_key_when_child_has_two_keys_to_parent", () => {
    const [parent] = withReverseRelations([customers, twoKeyOrders], []);

    expect(parent?.relations?.map((r) => [r.name, r.foreignKey])).toEqual([
      ["orders_by_billing_id", "billing_id"],
      ["orders_by_customer_id", "customer_id"],
    ]);
  });

  it("should_skip_operation_id_when_child_has_two_keys_to_parent", () => {
    const [parent] = withReverseRelations([customers, twoKeyOrders], [nestedOperation]);

    expect(parent?.relations?.every((r) => r.operationId === undefined)).toBe(true);
  });

  it("should_ignore_embedded_relation_when_field_name_is_not_a_key", () => {
    const embedded = makeResource({
      name: "orders",
      path: "/orders",
      fields: [foreignKey("customer", "customers")],
    });

    const [parent] = withReverseRelations([customers, embedded], []);

    expect(parent?.relations).toBeUndefined();
  });

  it("should_relate_resource_to_itself_when_it_references_its_own_parent", () => {
    const categories = makeResource({
      name: "categories",
      path: "/categories",
      fields: [foreignKey("parent_id", "categories")],
    });

    const [parent] = withReverseRelations([categories], []);

    expect(parent?.relations).toEqual([
      expect.objectContaining({ name: "categories", foreignKey: "parent_id" }),
    ]);
  });
  it("should_skip_a_relation_when_the_cursor_paged_child_list_cannot_filter_by_its_key", () => {
    const orders = makeResource({
      name: "orders",
      path: "/orders",
      fields: [{ ...foreignKey("customer_id", "customers"), filterOps: [] }],
      listing: { page: { kind: "cursor", afterParam: "after", firstParam: "first" } },
    });

    const [parent] = withReverseRelations([customers, orders], []);

    expect(parent?.relations).toBeUndefined();
  });

  it("should_keep_a_relation_matched_by_page_when_the_child_list_cannot_filter_by_its_key", () => {
    const orders = makeResource({
      name: "orders",
      path: "/orders",
      fields: [{ ...foreignKey("customer_id", "customers"), filterOps: [] }],
      listing: { page: { kind: "offset", pageParam: "page", perPageParam: "pageSize" } },
    });

    const [parent] = withReverseRelations([customers, orders], []);

    expect(parent?.relations).toEqual([
      expect.objectContaining({ name: "orders", foreignKey: "customer_id", kind: "hasMany" }),
    ]);
  });

  it("should_relate_a_child_whose_paged_list_declares_no_filters", () => {
    const paged = { parameters: [{ name: "page", in: "query", schema: { type: "integer" } }] };
    const spec = specOf(customerOrderResources);
    const ordersList = spec.paths["/orders"] as { get: object };
    ordersList.get = { ...ordersList.get, ...paged };

    const config = introspectOpenApi(spec, { ...options, mapping: "laravel" });
    const orders = config.resources.find((resource) => resource.name === "orders");

    expect(orders?.fields.find((field) => field.name === "customer_id")?.filterOps).toEqual([]);
    expect(relationsOf(spec, "customers")).toEqual([
      expect.objectContaining({ name: "orders", foreignKey: "customer_id" }),
    ]);
  });

  it("should_keep_a_relation_the_parent_lists_through_a_nested_route", () => {
    const orders = makeResource({
      name: "orders",
      path: "/orders",
      fields: [{ ...foreignKey("customer_id", "customers"), filterOps: [] }],
    });

    const [parent] = withReverseRelations([customers, orders], [nestedOperation]);

    expect(parent?.relations).toEqual([
      expect.objectContaining({ name: "orders", operationId: "customers.orders" }),
    ]);
  });
});
