import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import legacySpec from "../fixtures/legacy.openapi.json" with { type: "json" };
import lumenSpec from "../fixtures/lumen.openapi.json" with { type: "json" };

const options: Parameters<typeof introspectOpenApi>[1] = {
  specUrl: "https://api.example.com/openapi.json",
  baseUrl: "https://api.example.com",
};

interface MutableSpec {
  paths: Record<string, unknown>;
  components: {
    schemas: Record<
      string,
      { properties?: Record<string, unknown>; $ref?: string; [key: string]: unknown }
    >;
    responses?: Record<string, unknown>;
  };
}

function jsonResponse(schema: unknown) {
  return { description: "OK", content: { "application/json": { schema } } };
}

function addResource(spec: MutableSpec, name: string) {
  const item = {
    type: "object",
    required: ["id"],
    properties: { id: { type: "integer" }, title: { type: "string" } },
  };
  spec.paths[`/api/${name}`] = getPath(item);
  spec.paths[`/api/${name}/{id}`] = getPath(item);
}

function getPath(schema: unknown) {
  return { get: { responses: { "200": jsonResponse(schema) } } };
}

function setItemResponses(spec: MutableSpec, responses: Record<string, unknown>) {
  spec.paths["/api/orders/{order}"] = { get: { responses } };
}

function withOrderProperty(name: string, schema: unknown) {
  const spec = cloneLumen();
  spec.components.schemas.Order!.properties![name] = schema;
  return introspectOpenApi(spec, options);
}

function cloneLumen(): MutableSpec {
  return structuredClone(lumenSpec) as unknown as MutableSpec;
}

function lumen() {
  return introspectOpenApi(lumenSpec, options);
}

function resourceOf(name: string, config = lumen()) {
  const resource = config.resources.find((r) => r.name === name);
  if (!resource) throw new Error(`missing resource ${name}`);
  return resource;
}

function fieldOf(resourceName: string, fieldName: string, config = lumen()) {
  const field = resourceOf(resourceName, config).fields.find((f) => f.name === fieldName);
  if (!field) throw new Error(`missing field ${resourceName}.${fieldName}`);
  return field;
}

describe("introspectOpenApi", () => {
  it("should_find_four_resources_when_lumen_spec_given", () => {
    const config = lumen();

    expect(config.resources.map((r) => r.name)).toEqual([
      "categories",
      "customers",
      "orders",
      "products",
    ]);
    expect(config.dataSource).toEqual({ kind: "openapi", ...options });
  });

  it("should_describe_resource_when_collection_found", () => {
    const products = resourceOf("products");

    expect(products.label).toBe("Products");
    expect(products.path).toBe("/api/products");
    expect(products.idField).toBe("id");
  });

  it("should_map_operations_when_methods_present", () => {
    expect(resourceOf("orders").operations).toEqual({
      list: true,
      get: true,
      create: false,
      update: false,
      delete: false,
    });
    expect(resourceOf("customers").operations).toEqual({
      list: true,
      get: true,
      create: true,
      update: true,
      delete: true,
    });
  });

  it("should_unwrap_data_envelope_when_item_response_wrapped", () => {
    const names = resourceOf("products").fields.map((f) => f.name);

    expect(names).toContain("price");
    expect(names).not.toContain("data");
  });

  it("should_mark_nullable_when_type_array_includes_null", () => {
    expect(fieldOf("products", "description").nullable).toBe(true);
    expect(fieldOf("products", "name").nullable).toBe(false);
  });

  it("should_mark_nullable_when_nullable_flag_set", () => {
    const legacy = introspectOpenApi(legacySpec, options);

    expect(fieldOf("users", "nickname", legacy).nullable).toBe(true);
  });

  it("should_mark_required_when_listed_in_required_array", () => {
    expect(fieldOf("categories", "name").required).toBe(true);
    expect(fieldOf("orders", "total").required).toBe(false);
  });

  it("should_type_temporal_fields_when_date_formats_present", () => {
    expect(fieldOf("products", "created_at")).toMatchObject({
      type: "datetime",
      readOnly: true,
      label: "Created at",
    });
    expect(fieldOf("orders", "placed_on").type).toBe("date");
  });

  it("should_type_string_fields_when_string_formats_present", () => {
    expect(fieldOf("customers", "email").type).toBe("email");
    expect(fieldOf("products", "image_url").type).toBe("url");
    expect(fieldOf("products", "description").type).toBe("text");
    expect(fieldOf("products", "name").type).toBe("string");
  });

  it("should_type_enum_field_when_enum_values_present", () => {
    expect(fieldOf("products", "status")).toMatchObject({
      type: "enum",
      enumValues: ["draft", "active", "archived"],
    });
  });

  it("should_type_numeric_fields_when_number_types_present", () => {
    expect(fieldOf("products", "price").type).toBe("number");
    expect(fieldOf("products", "id").type).toBe("integer");
  });

  it("should_type_json_field_when_plain_object_present", () => {
    const legacy = introspectOpenApi(legacySpec, options);

    expect(fieldOf("users", "meta", legacy).type).toBe("json");
    expect(fieldOf("users", "nickname", legacy).type).toBe("string");
  });

  it("should_fall_back_to_string_when_format_is_prototype_key", () => {
    const config = withOrderProperty("note", { type: "string", format: "constructor" });

    expect(fieldOf("orders", "note", config).type).toBe("string");
  });

  it("should_fall_back_to_string_when_type_is_prototype_key", () => {
    const config = withOrderProperty("note", { type: "toString" });

    expect(fieldOf("orders", "note", config).type).toBe("string");
  });

  it("should_drop_null_from_enum_values_when_enum_contains_null", () => {
    const config = withOrderProperty("state", {
      type: "string",
      nullable: true,
      enum: ["open", "closed", null],
    });

    expect(fieldOf("orders", "state", config)).toMatchObject({
      type: "enum",
      enumValues: ["open", "closed"],
      nullable: true,
    });
  });

  it("should_mark_nullable_when_enum_contains_null_without_flag", () => {
    const config = withOrderProperty("state", { type: "string", enum: ["open", null] });

    expect(fieldOf("orders", "state", config).nullable).toBe(true);
  });

  it("should_mark_nullable_when_inline_any_of_includes_null", () => {
    const config = withOrderProperty("note", { anyOf: [{ type: "string" }, { type: "null" }] });

    expect(fieldOf("orders", "note", config)).toMatchObject({ type: "string", nullable: true });
  });

  it("should_use_sentence_case_label_when_resource_name_has_underscore", () => {
    const spec = cloneLumen();
    addResource(spec, "order_items");

    const config = introspectOpenApi(spec, options);

    expect(resourceOf("order_items", config).label).toBe("Order items");
  });

  it("should_read_item_schema_when_response_code_is_fallback", () => {
    const order = { $ref: "#/components/schemas/Order" };
    for (const code of ["201", "2XX", "default"]) {
      const spec = cloneLumen();
      setItemResponses(spec, { [code]: jsonResponse(order) });

      const config = introspectOpenApi(spec, options);

      expect(fieldOf("orders", "total", config).type).toBe("number");
    }
  });

  it("should_follow_response_ref_when_response_is_in_components", () => {
    const spec = cloneLumen();
    spec.components.responses = {
      OrderResponse: jsonResponse({ $ref: "#/components/schemas/Order" }),
    };
    setItemResponses(spec, { "200": { $ref: "#/components/responses/OrderResponse" } });

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config).type).toBe("number");
  });

  it("should_detect_belongs_to_when_field_ends_with_id", () => {
    expect(fieldOf("products", "category_id")).toMatchObject({
      type: "relation",
      relation: { resource: "categories", kind: "belongsTo" },
    });
    expect(fieldOf("orders", "customer_id").relation).toEqual({
      resource: "customers",
      kind: "belongsTo",
      embedding: "id",
    });
  });

  it("should_detect_belongs_to_when_plural_takes_es_suffix", () => {
    const spec = cloneLumen();
    addResource(spec, "boxes");
    spec.components.schemas.Order!.properties!.box_id = { type: "integer" };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "box_id", config).relation).toEqual({
      resource: "boxes",
      kind: "belongsTo",
      embedding: "id",
    });
  });

  it("should_keep_plain_field_when_id_suffix_has_no_matching_resource", () => {
    const spec = cloneLumen();
    spec.components.schemas.Order!.properties!.customer_id = { type: "integer" };
    spec.components.schemas.Order!.properties!.warehouse_id = { type: "integer" };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "warehouse_id", config)).toMatchObject({ type: "integer" });
    expect(fieldOf("orders", "warehouse_id", config).relation).toBeUndefined();
  });

  it("should_terminate_and_mark_relation_when_ref_is_cyclic", () => {
    expect(fieldOf("categories", "parent")).toMatchObject({
      type: "relation",
      nullable: true,
      relation: { resource: "categories", kind: "belongsTo" },
    });
  });

  it("should_not_hang_when_ref_chain_loops", () => {
    const spec = cloneLumen();
    spec.components.schemas.LoopA = { $ref: "#/components/schemas/LoopB" };
    spec.components.schemas.LoopB = { $ref: "#/components/schemas/LoopA" };
    spec.components.schemas.Order!.properties!.total = { $ref: "#/components/schemas/LoopA" };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config).type).toBe("string");
  });

  it("should_throw_admin_error_when_ref_is_external", () => {
    const act = () =>
      withOrderProperty("total", { $ref: "https://example.com/schemas.json#/Total" });

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/External \$ref not supported/);
  });

  it("should_throw_admin_error_when_ref_is_root_pointer", () => {
    const act = () => withOrderProperty("total", { $ref: "#" });

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/Invalid local \$ref: #/);
  });

  it("should_throw_admin_error_when_ref_has_malformed_escape", () => {
    const act = () => withOrderProperty("total", { $ref: "#/components/schemas/%E0%A4%A" });

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/Malformed \$ref/);
  });

  it("should_throw_admin_error_when_spec_is_not_openapi", () => {
    const act = () => introspectOpenApi({ foo: 1 }, options);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/openapi/);
  });

  it("should_disable_get_and_read_list_fields_when_item_path_has_no_get", () => {
    const spec = cloneLumen();
    spec.paths["/api/orders/{order}"] = { put: { responses: { "204": { description: "OK" } } } };

    const config = introspectOpenApi(spec, options);

    expect(resourceOf("orders", config).operations).toMatchObject({ get: false, update: true });
    expect(fieldOf("orders", "total", config).type).toBe("number");
    expect(fieldOf("orders", "id", config).required).toBe(true);
  });

  it("should_read_fields_from_top_level_array_when_list_has_no_envelope", () => {
    const spec = cloneLumen();
    spec.paths["/api/orders"] = getPath({
      type: "array",
      items: { $ref: "#/components/schemas/Order" },
    });
    spec.paths["/api/orders/{order}"] = { delete: { responses: { "204": { description: "OK" } } } };

    const config = introspectOpenApi(spec, options);

    expect(resourceOf("orders", config).operations).toMatchObject({ get: false, delete: true });
    expect(fieldOf("orders", "placed_on", config).type).toBe("date");
  });

  it.each([
    ["type_array_includes_null", { type: ["array", "null"] }],
    ["nullable_flag_set", { type: "array", nullable: true }],
  ])("should_read_list_item_fields_when_list_array_is_%s", (_case, arrayType) => {
    const spec = cloneLumen();
    spec.paths["/api/orders"] = getPath({
      type: "object",
      properties: { data: { ...arrayType, items: { $ref: "#/components/schemas/Order" } } },
    });
    spec.paths["/api/orders/{order}"] = { delete: { responses: { "204": { description: "OK" } } } };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config).type).toBe("number");
  });

  it("should_skip_collection_when_path_is_nested_under_parameter", () => {
    const spec = cloneLumen();
    const order = { $ref: "#/components/schemas/Order" };
    spec.paths["/api/customers/{customer}/notes"] = getPath({ type: "array", items: order });
    spec.paths["/api/customers/{customer}/notes/{note}"] = getPath(order);

    const config = introspectOpenApi(spec, options);

    expect(config.resources.map((r) => r.name)).not.toContain("notes");
  });

  it("should_keep_shortest_path_when_resource_names_collide", () => {
    const spec = cloneLumen();
    const order = { $ref: "#/components/schemas/Order" };
    spec.paths["/api/v2/orders"] = getPath({ type: "array", items: order });
    spec.paths["/api/v2/orders/{order}"] = getPath(order);

    const config = introspectOpenApi(spec, options);

    expect(config.resources.filter((r) => r.name === "orders").map((r) => r.path)).toEqual([
      "/api/orders",
    ]);
  });

  it("should_keep_lexicographically_first_path_when_colliding_paths_have_equal_length", () => {
    const spec = cloneLumen();
    for (const version of ["v2", "v1"]) {
      addResource(spec, `${version}/widgets`);
    }

    const config = introspectOpenApi(spec, options);

    expect(config.resources.filter((r) => r.name === "widgets").map((r) => r.path)).toEqual([
      "/api/v1/widgets",
    ]);
  });

  it("should_mark_relation_when_field_ref_is_alias_of_resource_schema", () => {
    const spec = cloneLumen();
    spec.components.schemas.CustomerAlias = { $ref: "#/components/schemas/Customer" };
    spec.components.schemas.Order!.properties!.buyer = {
      $ref: "#/components/schemas/CustomerAlias",
    };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "buyer", config)).toMatchObject({
      type: "relation",
      relation: { resource: "customers", kind: "belongsTo" },
    });
  });

  it("should_merge_all_of_members_when_item_schema_composes_base", () => {
    const spec = cloneLumen();
    spec.components.schemas.Base = {
      type: "object",
      required: ["id"],
      properties: { id: { type: "integer" } },
    };
    setItemResponses(spec, {
      "200": jsonResponse({
        allOf: [
          { $ref: "#/components/schemas/Base" },
          { type: "object", required: ["note"], properties: { note: { type: "string" } } },
        ],
      }),
    });

    const config = introspectOpenApi(spec, options);

    const record = resourceOf("orders", config).fields.filter(
      (f) => f.absentFrom?.includes("record") !== true,
    );
    expect(record.map((f) => f.name)).toEqual(["id", "note"]);
    expect(fieldOf("orders", "id", config)).toMatchObject({ type: "integer", required: true });
    expect(fieldOf("orders", "note", config).required).toBe(true);
  });

  it("should_merge_all_of_members_when_field_schema_composes_ref", () => {
    const spec = cloneLumen();
    spec.components.schemas.Money = { type: "number", readOnly: true };
    spec.components.schemas.Order!.properties!.total = {
      allOf: [{ $ref: "#/components/schemas/Money" }, { description: "Total" }],
    };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config)).toMatchObject({ type: "number", readOnly: true });
  });

  it("should_mark_relation_when_field_all_of_wraps_resource_ref", () => {
    const spec = cloneLumen();
    spec.components.schemas.Order!.properties!.buyer = {
      allOf: [{ $ref: "#/components/schemas/Customer" }, { description: "Buyer" }],
    };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "buyer", config).relation).toEqual({
      resource: "customers",
      kind: "belongsTo",
      embedding: "object",
    });
  });

  it("should_resolve_ref_when_pointer_indexes_array", () => {
    const spec = cloneLumen();
    spec.components.schemas.Mixed = { allOf: [{ type: "number" }, { type: "object" }] };
    spec.components.schemas.Order!.properties!.total = {
      $ref: "#/components/schemas/Mixed/allOf/0",
    };

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config).type).toBe("number");
  });

  it("should_read_item_schema_when_success_code_is_unlisted_2xx", () => {
    const spec = cloneLumen();
    setItemResponses(spec, {
      "204": { description: "No content" },
      "203": jsonResponse({ $ref: "#/components/schemas/Order" }),
    });

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config).type).toBe("number");
  });

  it("should_prefer_lowest_success_code_when_several_2xx_have_schemas", () => {
    const spec = cloneLumen();
    setItemResponses(spec, {
      "201": jsonResponse({ $ref: "#/components/schemas/Customer" }),
      "200": jsonResponse({ $ref: "#/components/schemas/Order" }),
      default: jsonResponse({ $ref: "#/components/schemas/Customer" }),
    });

    const config = introspectOpenApi(spec, options);

    expect(fieldOf("orders", "total", config).type).toBe("number");
  });
});
