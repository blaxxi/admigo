import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/index.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const options: Parameters<typeof introspectOpenApi>[1] = {
  specUrl: "http://localhost:8080/docs/api.json",
  baseUrl: "http://localhost:8080/api",
};
const MAX_MONEY = 21474836.47;
const CENT = 0.01;

const config = introspectOpenApi(lumenStoreSpec, options);

function resourceOf(name: string) {
  const resource = config.resources.find((r) => r.name === name);
  if (!resource) throw new Error(`missing resource ${name}`);
  return resource;
}

function fieldOf(resourceName: string, fieldName: string) {
  const field = resourceOf(resourceName).fields.find((f) => f.name === fieldName);
  if (!field) throw new Error(`missing field ${resourceName}.${fieldName}`);
  return field;
}

function operationOf(id: string) {
  const operation = config.operations.find((o) => o.id === id);
  if (!operation) throw new Error(`missing operation ${id}`);
  return operation;
}

function bodyFieldOf(operationId: string, fieldName: string) {
  const field = operationOf(operationId).body?.fields.find((f) => f.name === fieldName);
  if (!field) throw new Error(`missing body field ${operationId}.${fieldName}`);
  return field;
}

describe("introspectOpenApi on the exported Lumen Store spec", () => {
  it("should_find_shop_resources_when_scramble_export_given", () => {
    expect(config.resources.map((r) => [r.name, r.path])).toEqual([
      ["api-keys", "/api-keys"],
      ["categories", "/categories"],
      ["customers", "/customers"],
      ["orders", "/orders"],
      ["products", "/products"],
      ["tags", "/tags"],
      ["users", "/users"],
    ]);
  });

  it("should_map_crud_operations_when_routes_differ_per_resource", () => {
    expect(resourceOf("categories").operations).toEqual({
      list: true,
      get: true,
      create: false,
      update: false,
      delete: false,
    });
    expect(resourceOf("orders").operations).toEqual({
      list: true,
      get: true,
      create: false,
      update: true,
      delete: false,
    });
    expect(resourceOf("products").operations).toEqual({
      list: true,
      get: true,
      create: true,
      update: true,
      delete: true,
    });
  });

  it("should_expose_every_named_operation_when_scramble_export_given", () => {
    expect(config.operations.map((o) => o.id).sort()).toEqual(
      [
        "api-keys.index",
        "api-keys.store",
        "api-keys.destroy",
        "jobs.show",
        "orders.update",
        "products.images.store",
        "products.images.order",
        "products.images.destroy",
        "products.tags.store",
        "products.tags.update",
        "products.tags.destroy",
        "products.reindex",
        "tags.index",
        "tags.store",
        "tags.show",
        "tags.update",
        "tags.destroy",
        "categories.index",
        "categories.show",
        "customers.aggregate",
        "customers.checkEmail",
        "customers.destroy",
        "customers.index",
        "customers.show",
        "customers.store",
        "customers.update",
        "me",
        "orders.aggregate",
        "orders.index",
        "orders.refund",
        "orders.refundRules",
        "orders.show",
        "products.aggregate",
        "products.bulkArchive",
        "products.bulkDelete",
        "products.bulkUpdate",
        "products.destroy",
        "products.index",
        "products.show",
        "products.store",
        "products.update",
        "users.index",
      ].sort(),
    );
  });

  it("should_report_native_aggregates_for_orders_and_products_when_scramble_export_given", () => {
    const adapter = createRestAdapter(resolveConfig(config));
    const aggregates = Object.fromEntries(
      config.resources.map((r) => [r.name, adapter.capabilities(r).aggregate]),
    );

    expect(aggregates).toEqual({
      "api-keys": undefined,
      tags: undefined,
      categories: undefined,
      customers: "native",
      orders: "native",
      products: "native",
    });
  });

  it("should_type_payment_union_as_nullable_json_when_order_has_payment", () => {
    expect(fieldOf("orders", "payment")).toMatchObject({ type: "json", nullable: true });
  });

  it("should_type_placed_on_as_date_and_timestamps_as_datetime", () => {
    expect(fieldOf("orders", "placed_on")).toMatchObject({ type: "date", nullable: false });
    expect(fieldOf("orders", "created_at").type).toBe("datetime");
  });

  it("should_read_enums_and_relations_when_resources_reference_each_other", () => {
    expect(fieldOf("orders", "status").enumValues).toEqual([
      "pending",
      "paid",
      "shipped",
      "refunded",
      "cancelled",
    ]);
    expect(fieldOf("products", "category_id").relation).toEqual({
      resource: "categories",
      kind: "belongsTo",
      embedding: "id",
    });
  });

  it("should_describe_bulk_operations_as_collection_posts_on_products", () => {
    for (const id of ["products.bulkArchive", "products.bulkUpdate", "products.bulkDelete"]) {
      expect(operationOf(id)).toMatchObject({
        method: "post",
        scope: "collection",
        resource: "products",
      });
    }
    expect(bodyFieldOf("products.bulkArchive", "ids")).toMatchObject({
      type: "list",
      items: { type: "integer" },
      required: true,
    });
    expect(operationOf("products.bulkUpdate").body?.fields.map((f) => [f.name, f.type])).toEqual([
      ["selection", "json"],
      ["data", "object"],
    ]);
  });

  it("should_read_money_constraints_when_writing_prices_and_refunds", () => {
    expect(bodyFieldOf("products.store", "price").constraints).toEqual({
      minimum: 0,
      maximum: MAX_MONEY,
      multipleOf: CENT,
    });
    expect(bodyFieldOf("orders.refund", "amount").constraints).toEqual({
      exclusiveMinimum: 0,
      maximum: MAX_MONEY,
      multipleOf: CENT,
    });
  });

  it("should_offer_multipart_image_upload_when_storing_products", () => {
    const body = operationOf("products.store").body;

    expect(body?.contentTypes).toEqual(["multipart/form-data", "application/json"]);
    expect(bodyFieldOf("products.store", "image")).toMatchObject({ type: "image", nullable: true });
    expect(body?.fieldsByContentType["application/json"]?.map((f) => f.name)).not.toContain(
      "image",
    );
  });

  it("should_read_product_meta_as_read_only_when_resource_carries_rules", () => {
    expect(fieldOf("products", "meta")).toMatchObject({ readOnly: true, required: false });
  });

  it("should_describe_validation_operations_when_scramble_export_given", () => {
    expect(operationOf("customers.checkEmail")).toMatchObject({ method: "post" });
    expect(bodyFieldOf("customers.checkEmail", "except")).toMatchObject({
      type: "integer",
      nullable: true,
    });
    expect(operationOf("orders.refundRules")).toMatchObject({
      method: "get",
      scope: "member",
      resource: "orders",
    });
  });

  it("should_scope_refund_to_one_order_when_path_has_order_param", () => {
    const refund = operationOf("orders.refund");

    expect(refund).toMatchObject({ scope: "member", resource: "orders" });
    expect(refund.params.map((p) => [p.name, p.in, p.required])).toEqual([["order", "path", true]]);
  });
});
