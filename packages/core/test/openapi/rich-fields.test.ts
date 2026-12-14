import { describe, expect, it } from "vitest";
import { introspectedOrderField } from "../order-field.js";
import { buildField } from "../../src/openapi/fields.js";

describe("rich field metadata", () => {
  it("should_preserve_children_and_constraints_when_an_object_is_typed", () => {
    const field = introspectedOrderField("address", {
      type: "object",
      required: ["postcode"],
      properties: {
        postcode: { type: "string", minLength: 4 },
        coordinates: {
          type: "object",
          properties: { latitude: { type: "number", minimum: -90, maximum: 90 } },
        },
      },
    });

    expect(field).toMatchObject({
      type: "object",
      fields: [
        { name: "postcode", type: "string", required: true, constraints: { minLength: 4 } },
        {
          name: "coordinates",
          type: "object",
          fields: [
            { name: "latitude", type: "number", constraints: { minimum: -90, maximum: 90 } },
          ],
        },
      ],
    });
  });

  it("should_separate_constraints_when_list_items_have_their_own_limits", () => {
    const field = introspectedOrderField("phones", {
      type: "array",
      minItems: 1,
      items: { type: "string", pattern: "^\\+[0-9]+$", nullable: true },
    });

    expect(field).toMatchObject({
      type: "list",
      constraints: { minItems: 1 },
      items: { type: "string", nullable: true, constraints: { pattern: "^\\+[0-9]+$" } },
    });
  });

  it("should_preserve_children_when_list_items_are_objects", () => {
    const field = introspectedOrderField("socials", {
      type: "array",
      items: {
        type: "object",
        required: ["url"],
        properties: { url: { type: "string", format: "uri" } },
      },
    });

    expect(field).toMatchObject({
      type: "list",
      items: { type: "object", fields: [{ name: "url", type: "url", required: true }] },
    });
  });

  it("should_describe_locale_values_when_translations_are_explicit", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      properties: { en: { type: "string" }, "pt-PT": { type: "string" } },
    });

    expect(field).toMatchObject({
      type: "translatable",
      locales: ["en", "pt-PT"],
      items: { type: "string" },
    });
  });

  it("should_keep_required_locales_when_translations_declare_required_keys", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      properties: { en: { type: "string" }, de: { type: "string" }, ru: { type: "string" } },
      required: ["en", "de"],
    });

    expect(field).toMatchObject({
      type: "translatable",
      locales: ["en", "de", "ru"],
      requiredLocales: ["en", "de"],
    });
  });

  it("should_omit_required_locales_when_translations_require_none", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      properties: { en: { type: "string" } },
    });

    expect(field.requiredLocales).toBeUndefined();
  });

  it("should_describe_locale_values_when_an_open_map_is_translatable", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      additionalProperties: { type: "string", minLength: 2 },
    });

    expect(field).toMatchObject({
      type: "translatable",
      items: { type: "string", constraints: { minLength: 2 } },
    });
  });

  it("should_use_json_when_objects_or_arrays_are_untyped", () => {
    expect(introspectedOrderField("data", { type: "object" }).type).toBe("json");
    expect(introspectedOrderField("data", { type: "array" }).type).toBe("json");
  });

  it("should_stop_expansion_when_object_references_are_recursive", () => {
    const field = introspectedOrderField(
      "tree",
      { $ref: "#/components/schemas/Node" },
      {
        Node: {
          type: "object",
          properties: { title: { type: "string" }, child: { $ref: "#/components/schemas/Node" } },
        },
      },
    );

    expect(field.type).toBe("object");
    expect(field.fields?.find((child) => child.name === "child")).toMatchObject({ type: "json" });
  });

  it("should_stop_expansion_when_array_items_contain_recursive_all_of_refs", () => {
    const field = introspectedOrderField(
      "tree",
      { $ref: "#/components/schemas/Node" },
      {
        Node: {
          type: "object",
          properties: {
            children: {
              type: "array",
              items: { allOf: [{ $ref: "#/components/schemas/Node" }, { type: "object" }] },
            },
          },
        },
      },
    );

    expect(field.fields?.[0]?.items).toMatchObject({ type: "json" });
  });

  it("should_preserve_objects_when_translatable_is_false", () => {
    const field = introspectedOrderField("codes", {
      type: "object",
      "x-translatable": false,
      properties: { en: { type: "string" }, fr: { type: "string" } },
    });

    expect(field.type).toBe("object");
  });

  it("should_preserve_translatable_metadata_when_a_nullable_wrapper_is_annotated", () => {
    const field = introspectedOrderField("title", {
      "x-translatable": true,
      anyOf: [{ type: "object", additionalProperties: { type: "string" } }, { type: "null" }],
    });

    expect(field).toMatchObject({
      type: "translatable",
      nullable: true,
      items: { type: "string" },
    });
  });

  it("should_distinguish_relation_embeddings_when_ids_objects_and_links_are_declared", () => {
    const id = introspectedOrderField("product_id", { type: "integer" });
    const object = introspectedOrderField("product", { $ref: "#/components/schemas/Product" });
    const link = introspectedOrderField("product_link", {
      type: "string",
      format: "uri",
      "x-relation": { resource: "products", embedding: "link" },
    });

    expect(id.relation).toMatchObject({ resource: "products", embedding: "id" });
    expect(object.relation).toMatchObject({ resource: "products", embedding: "object" });
    expect(link).toMatchObject({
      type: "relation",
      relation: { resource: "products", embedding: "link" },
    });
  });

  it("should_describe_embedded_relation_items_when_an_array_references_a_resource", () => {
    const field = introspectedOrderField("products", {
      type: "array",
      items: { $ref: "#/components/schemas/Product" },
    });

    expect(field).toMatchObject({
      type: "list",
      items: {
        type: "relation",
        relation: { resource: "products", kind: "belongsTo", embedding: "object" },
      },
    });
  });

  it("should_describe_relation_items_when_many_to_many_values_are_declared", () => {
    const field = introspectedOrderField("products", {
      type: "array",
      items: { type: "integer" },
      "x-relation": {
        resource: "products",
        kind: "manyToMany",
        attachOperationId: "orders.attachProduct",
        detachOperationId: "orders.detachProduct",
      },
    });

    expect(field).toMatchObject({
      type: "list",
      items: {
        type: "relation",
        relation: { resource: "products", kind: "belongsTo", embedding: "id" },
      },
    });
  });

  it("should_detect_polymorphic_relations_when_variants_contain_a_type_and_id", () => {
    const field = introspectedOrderField("subject", {
      oneOf: [
        {
          type: "object",
          required: ["type", "id"],
          properties: { type: { const: "products" }, id: { type: "integer" } },
        },
        {
          type: "object",
          required: ["type", "id"],
          properties: { type: { enum: ["orders"] }, id: { type: "integer" } },
        },
      ],
      discriminator: { propertyName: "type" },
    });

    expect(field).toMatchObject({
      type: "relation",
      relation: {
        kind: "belongsTo",
        polymorphic: {
          location: "value",
          typeField: "type",
          idField: "id",
          resources: { products: "products", orders: "orders" },
        },
      },
    });
  });

  it("should_preserve_unions_when_discriminated_payloads_lack_an_id", () => {
    const field = introspectedOrderField("subject", {
      oneOf: [
        { type: "object", properties: { type: { const: "products" }, title: { type: "string" } } },
        { type: "object", properties: { type: { const: "orders" }, title: { type: "string" } } },
      ],
      discriminator: { propertyName: "type" },
    });

    expect(field.type).toBe("json");
    expect(field.relation).toBeUndefined();
  });

  it.each(["minor", "decimal"])("should_keep_numeric_type_when_money_scale_is_%s", (scale) => {
    const field = introspectedOrderField("price", { type: "number", "x-money": { scale } });

    expect(field).toMatchObject({ type: "number" });
  });
  it.each([
    ["to", "cc"],
    ["id", "it"],
    ["en", "fr", "pt"],
  ])("should_keep_ordinary_objects_when_locale_like_keys_are_undeclared", (...keys) => {
    const field = introspectedOrderField("metadata", {
      type: "object",
      properties: Object.fromEntries(keys.map((key) => [key, { type: "string" }])),
    });
    expect(field.type).toBe("object");
  });

  it("should_preserve_numeric_values_when_money_extension_lacks_ui_support", () => {
    expect(
      introspectedOrderField("amount", {
        type: "number",
        "x-money": { scale: "minor", currency: "KWD", fractionDigits: 3 },
      }),
    ).toMatchObject({ type: "number" });
  });

  it("should_describe_relation_items_when_an_array_omits_its_relation_kind", () => {
    const field = introspectedOrderField("products", {
      type: "array",
      items: { type: "integer" },
      "x-relation": { resource: "products" },
    });
    expect(field).toMatchObject({
      type: "list",
      items: {
        name: "product",
        label: "Product",
        type: "relation",
        relation: { resource: "products", kind: "belongsTo", embedding: "id" },
      },
    });
  });

  it("should_use_one_item_definition_when_translations_are_declared", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      properties: { en: { type: "string", minLength: 2 }, fr: { type: "string", minLength: 2 } },
    });
    expect(field).toMatchObject({
      type: "translatable",
      locales: ["en", "fr"],
      items: { type: "string", constraints: { minLength: 2 } },
    });
    expect(field.fields).toBeUndefined();
  });

  it("should_use_resource_names_consistently_when_a_foreign_key_matches_a_singular_resource", () => {
    const field = buildField({}, "category_id", { type: "integer" }, [], ["category"], new Map());
    expect(field.relation).toMatchObject({ resource: "category", kind: "belongsTo" });
  });

  it("should_describe_sibling_polymorphic_keys_when_the_relation_extension_declares_them", () => {
    const field = introspectedOrderField("subject_id", {
      type: "integer",
      "x-relation": {
        kind: "belongsTo",
        polymorphic: {
          location: "siblings",
          typeField: "subject_type",
          idField: "subject_id",
          resources: { product: "products" },
        },
      },
    });
    expect(field).toMatchObject({
      type: "relation",
      relation: {
        kind: "belongsTo",
        polymorphic: {
          location: "siblings",
          typeField: "subject_type",
          idField: "subject_id",
          resources: { product: "products" },
        },
      },
    });
  });
});
