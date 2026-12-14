import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import catalogSpec from "../fixtures/scramble-catalog.openapi.json" with { type: "json" };
import operationsSpec from "../fixtures/scramble-operations.openapi.json" with { type: "json" };
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const BASE = "http://127.0.0.1:8000/admin-api";

function introspect(spec: unknown, mapping = "laravel") {
  const warnings: string[] = [];
  const config = introspectOpenApi(spec, {
    specUrl: `${BASE}/openapi.json`,
    baseUrl: BASE,
    mapping,
    onWarning: (message) => warnings.push(message),
  });
  return { config, warnings };
}

const catalog = introspect(catalogSpec);
const operations = introspect(operationsSpec);

function resourceOf(name: string, config = catalog.config) {
  const resource = config.resources.find((r) => r.name === name);
  if (resource === undefined) throw new Error(`missing resource ${name}`);
  return resource;
}

function fieldOf(resource: string, name: string, config = catalog.config) {
  const field = resourceOf(resource, config).fields.find((f) => f.name === name);
  if (field === undefined) throw new Error(`missing field ${resource}.${name}`);
  return field;
}

function operationOf(id: string, config = catalog.config) {
  const operation = config.operations.find((o) => o.id === id);
  if (operation === undefined) throw new Error(`missing operation ${id}`);
  return operation;
}

describe("list rows, records and request bodies", () => {
  it("should_take_the_id_from_list_rows_when_the_record_schema_has_no_id", () => {
    expect(resourceOf("assistant-attempts").idField).toBe("id");
  });

  it("should_mark_record_only_fields_as_absent_from_the_list", () => {
    expect(fieldOf("assistant-attempts", "output").absentFrom).toEqual(["list"]);
    expect(fieldOf("parcels", "sku", operations.config).absentFrom).toEqual(["list"]);
  });

  it("should_mark_list_only_fields_as_absent_from_the_record", () => {
    expect(fieldOf("assistant-attempts", "status").absentFrom).toEqual(["record"]);
    expect(fieldOf("parcels", "final_price", operations.config).absentFrom).toEqual(["record"]);
  });

  it("should_build_create_fields_from_the_create_body_only", () => {
    expect(fieldOf("product-guides", "product")).toMatchObject({
      writeOnly: true,
      required: true,
      absentFrom: ["list", "record", "update"],
    });
    expect(fieldOf("product-guides", "version")).toMatchObject({ readOnly: true });
  });

  it("should_build_update_fields_from_the_update_body_only", () => {
    expect(fieldOf("product-guides", "expected_version")).toMatchObject({
      writeOnly: true,
      absentFrom: ["list", "record", "create"],
    });
    expect(fieldOf("products", "slug").readOnly).toBe(true);
    expect(fieldOf("products", "name").readOnly).toBe(false);
  });

  it("should_keep_file_and_list_inputs_of_a_multipart_create_body", () => {
    expect(fieldOf("sources", "file")).toMatchObject({ type: "file", writeOnly: true });
    expect(fieldOf("sources", "pages")).toMatchObject({ type: "list", writeOnly: true });
  });

  it("should_take_enum_values_from_the_body_when_the_response_has_plain_strings", () => {
    expect(fieldOf("package-types", "delivery_size", operations.config)).toMatchObject({
      type: "enum",
      enumValues: ["box", "tube"],
    });
  });
});

describe("update routes", () => {
  it("should_route_updates_through_a_patch_operation_as_partial_writes", () => {
    expect(resourceOf("products").writes?.update).toEqual({
      operation: "admin-api.products.update",
      partial: true,
    });
  });

  it("should_route_updates_through_a_member_post_operation", () => {
    const styles = resourceOf("package-types", operations.config);
    expect(styles.operations.update).toBe(true);
    expect(styles.writes?.update).toEqual({ operation: "Admin Package Type Update" });
    expect(operationOf("Admin Package Type Update", operations.config).crud).toBe("update");
  });
});

describe("route keys", () => {
  it("should_take_the_id_field_from_the_item_route_key", () => {
    expect(resourceOf("products").idField).toBe("slug");
    expect(resourceOf("parcels", operations.config).idField).toBe("key");
  });

  it("should_key_a_member_operation_by_its_own_route_key", () => {
    const param = operationOf("admin-api.products.bundles.update").params[0];
    expect(param).toMatchObject({ name: "product", key: "id" });
  });

  it("should_never_pick_a_non_identifier_field_as_the_id", () => {
    expect(resourceOf("assistant-attempts").idField).not.toBe("output");
  });
});

describe("list shapes", () => {
  it("should_import_unpaginated_data_lists_as_read_only_resources", () => {
    const balances = resourceOf("balances");
    expect(balances.listing).toEqual({ paginated: false });
    expect(balances.idField).toBe("provider");
    expect(balances.operations).toEqual({
      list: true,
      get: false,
      create: false,
      update: false,
      delete: false,
    });
  });

  it("should_import_bare_array_lists_and_warn_about_rows_without_schema", () => {
    expect(resourceOf("scan-logs", operations.config).listing).toEqual({
      items: "",
      paginated: false,
    });
    expect(operations.warnings).toContainEqual(expect.stringContaining('"scan-logs"'));
  });

  it("should_key_rows_without_an_id_by_their_identifying_fields", () => {
    const requests = resourceOf("product-content-requests");
    expect(requests.key).toEqual(["product_slug", "kind", "locale"]);
    expect(requests.idField).toBe("_key");
  });

  it("should_mark_a_server_fixed_page_size_when_no_per_page_param_is_declared", () => {
    expect(resourceOf("parcels", operations.config).listing).toMatchObject({ pageSize: "server" });
  });

  it("should_read_the_largest_page_a_list_answers_from_its_page_size_param", () => {
    expect(resourceOf("products").listing).toMatchObject({ maxPageSize: 100 });
  });

  it("should_read_totals_from_the_paginator_meta", () => {
    expect(resourceOf("product-guides").listing).toEqual({ maxPageSize: 100 });
    const generic = introspect(catalogSpec, "generic").config;
    expect(resourceOf("product-guides", generic).listing).toEqual({
      total: "meta.total",
      maxPageSize: 100,
    });
  });
});

describe("operations", () => {
  it("should_attach_operations_to_the_resource_whose_id_is_the_last_path_param", () => {
    expect(operationOf("admin-api.parcels.final-price", operations.config)).toMatchObject({
      resource: "parcels",
      scope: "member",
    });
    expect(operationOf("admin-api.users.grants.revoke")).toMatchObject({
      resource: "users-grants",
      scope: "member",
    });
    expect(operationOf("admin-api.revisions.reject").resource).toBe("sources-revisions");
  });

  it("should_attach_list_only_resource_operations", () => {
    expect(operationOf("admin-api.product-requests.approve")).toMatchObject({
      resource: "product-requests",
      scope: "member",
    });
    expect(operationOf("admin-api.balances.refresh")).toMatchObject({
      resource: "balances",
      scope: "collection",
    });
  });

  it("should_warn_when_an_operation_needs_ids_that_rows_do_not_carry", () => {
    expect(catalog.warnings).toContainEqual(
      expect.stringContaining("/product-guides/{productGuide}/revisions/{revision}/publish"),
    );
  });

  it("should_label_operations_by_verb_and_object", () => {
    expect(operationOf("admin-api.users.grants.store").label).toBe("Create grant");
    expect(operationOf("Admin Package Type Update", operations.config).label).toBe("Update");
  });
});

describe("sub-collections", () => {
  it("should_expose_member_list_endpoints_as_related_collections", () => {
    expect(resourceOf("users").relations).toEqual([
      expect.objectContaining({
        name: "favorites",
        resource: "users-favorites",
        operationId: "admin-api.users.favorites",
      }),
      expect.objectContaining({
        name: "grants",
        resource: "users-grants",
        operationId: "admin-api.users.grants.index",
      }),
    ]);
    expect(resourceOf("users-grants").operations.list).toBe(false);
  });

  it("should_not_duplicate_a_related_collection_found_by_foreign_key", () => {
    const names = (resourceOf("sources").relations ?? []).map((r) => r.resource);
    expect(names).toEqual(["sources-revisions"]);
  });
});

describe("filters from declared query params", () => {
  it("should_bind_flat_params_to_fields_when_the_template_does_not_match", () => {
    expect(fieldOf("products", "is_accessory")).toMatchObject({
      filterOps: ["eq"],
      filterParams: { eq: "is_accessory" },
    });
    expect(fieldOf("assistant-attempts", "status")).toMatchObject({
      filterParams: { eq: "status" },
    });
  });

  it("should_add_filter_only_fields_for_declared_params_without_a_field", () => {
    expect(fieldOf("assistant-attempts", "feedback")).toMatchObject({
      type: "enum",
      enumValues: ["up", "down"],
      filterOps: ["eq"],
      filterParams: { eq: "feedback" },
      absentFrom: ["list", "record", "create", "update"],
    });
    expect(fieldOf("parcels", "ai_comments", operations.config)).toMatchObject({
      type: "boolean",
      filterParams: { eq: "ai_comments" },
    });
  });

  it("should_bind_a_body_only_field_to_a_same_named_filter_param", () => {
    expect(fieldOf("sources", "product").filterParams).toEqual({ eq: "product" });
  });

  it("should_keep_template_filters_when_the_api_declares_them", () => {
    const lumen = introspect(lumenStoreSpec).config;
    expect(fieldOf("products", "status", lumen).filterParams).toBeUndefined();
    expect(fieldOf("products", "status", lumen).filterOps).toEqual(["eq"]);
  });
});

describe("sibling collections", () => {
  it("should_import_a_sibling_array_of_a_list_response_as_its_own_resource", () => {
    const groups = resourceOf("package-type-groups", operations.config);
    expect(groups).toMatchObject({
      path: "/package-types",
      listing: { items: "groups", paginated: false },
      writes: { update: { operation: "Admin Package Type Group Update" } },
    });
    expect(groups.operations).toMatchObject({ list: true, get: false, update: true });
  });

  it("should_link_foreign_keys_to_the_sibling_resource", () => {
    expect(fieldOf("package-types", "package_type_group_id", operations.config).relation).toEqual({
      resource: "package-type-groups",
      kind: "belongsTo",
      embedding: "id",
    });
  });
});

describe("relation keys", () => {
  it("should_note_the_key_a_foreign_key_holds_when_the_target_is_keyed_otherwise", () => {
    expect(fieldOf("sources", "product_id").relation).toEqual({
      resource: "products",
      kind: "belongsTo",
      embedding: "id",
      key: "id",
    });
  });

  it("should_link_slug_fields_to_the_resource_they_name", () => {
    expect(fieldOf("product-guides", "product_slug")).toMatchObject({
      type: "relation",
      relation: { resource: "products", kind: "belongsTo", embedding: "id" },
    });
  });
});

describe("rows keyed by a nested record", () => {
  it("should_key_rows_by_the_id_of_the_record_they_embed", () => {
    expect(resourceOf("users-favorites")).toMatchObject({ idField: "_key", key: ["product.id"] });
  });
});
