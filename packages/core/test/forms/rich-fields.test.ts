import { describe, expect, it } from "vitest";
import { buildFormSchema } from "../../src/forms/schema.js";
import { issueMessages } from "../../src/forms/issues.js";
import type { FormIssue } from "../../src/forms/types.js";
import type { FieldDef } from "../../src/model/index.js";
import { makeField } from "../factories.js";
import { introspectedOrderField } from "../order-field.js";

function parse(field: Partial<FieldDef>, value: unknown, mode: "create" | "update" = "create") {
  return buildFormSchema({ fields: [makeField({ name: "value", ...field })] }, mode).safeParse({
    value,
  });
}

describe("rich form fields", () => {
  it("should_preserve_nested_readonly_and_unknown_values_when_an_object_is_updated", () => {
    const field = {
      type: "object",
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true }),
        makeField({ name: "city" }),
      ],
    } as const;

    expect(parse(field, { id: 7, city: "Oslo", zip: "0150" }, "update").data).toEqual({
      value: { id: 7, city: "Oslo", zip: "0150" },
    });
  });

  it("should_preserve_nested_readonly_ids_when_a_list_is_updated", () => {
    const field = {
      type: "list",
      items: makeField({
        type: "object",
        fields: [
          makeField({ name: "id", type: "integer", readOnly: true }),
          makeField({ name: "qty", type: "integer" }),
        ],
      }),
    } as const;

    expect(parse(field, [{ id: 7, qty: 2, stored: true }], "update").data).toEqual({
      value: [{ id: 7, qty: 2, stored: true }],
    });
  });

  it("should_preserve_nested_hidden_values_when_an_embedded_relation_is_updated", () => {
    const field = {
      type: "relation",
      relation: { kind: "belongsTo", resource: "products", embedding: "object" },
      fields: [
        makeField({ name: "id", readOnly: true }),
        makeField({ name: "active", type: "boolean" }),
        makeField({ name: "details", visibleWhen: { field: "active", op: "eq", value: true } }),
      ],
    } as const;

    expect(
      parse(field, { id: 7, active: false, details: { stored: true } }, "update").data,
    ).toEqual({
      value: { id: 7, active: false, details: { stored: true } },
    });
  });

  it("should_validate_nested_required_fields_when_an_object_is_supplied_on_update", () => {
    const field = {
      type: "object",
      fields: [makeField({ name: "postcode", required: true })],
    } as const;

    expect(parse(field, { postcode: "1234" }, "update").success).toBe(true);
    expect(parse(field, {}, "update").error?.issues[0]?.path).toEqual(["value", "postcode"]);
    expect(parse(field, undefined, "update").success).toBe(true);
  });

  it("should_report_item_paths_when_scalar_and_object_constraints_fail", () => {
    const fields = [
      makeField({
        name: "phones",
        type: "list",
        items: makeField({ constraints: { pattern: "^\\+[0-9]+$" } }),
      }),
      makeField({
        name: "socials",
        type: "list",
        items: makeField({
          type: "object",
          fields: [makeField({ name: "url", type: "url", required: true })],
        }),
      }),
    ];
    const issues: FormIssue[] = [];
    const result = buildFormSchema({ fields }, "create").safeParse(
      { phones: ["+123", "bad"], socials: [{ url: "bad" }] },
      {
        reportInput: true,
        error: issueMessages((issue) => {
          issues.push(issue);
          return issue.field;
        }, fields),
      },
    );

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["phones", 1],
      ["socials", 0, "url"],
    ]);
    expect(issues).toEqual([
      { code: "pattern", field: "phones.1", params: { pattern: "^\\+[0-9]+$" } },
      { code: "format", field: "socials.0.url", params: { format: "url" } },
    ]);
  });

  it("should_format_the_full_item_path_when_a_nested_required_value_is_missing", () => {
    const fields = [
      makeField({
        name: "socials",
        type: "list",
        items: makeField({ type: "object", fields: [makeField({ name: "url", required: true })] }),
      }),
    ];
    const issues: FormIssue[] = [];
    const format = (issue: FormIssue) => {
      issues.push(issue);
      return issue.field;
    };
    const result = buildFormSchema({ fields }, "create", format).safeParse(
      { socials: [{ url: "" }] },
      { error: issueMessages(format, fields) },
    );

    expect(result.error?.issues.map((issue) => issue.message)).toEqual(["socials.0.url"]);
    expect(issues).toEqual([{ code: "required", field: "socials.0.url", params: {} }]);
  });

  it("should_preserve_locale_keys_when_translation_values_are_valid", () => {
    const field = {
      type: "translatable",
      items: makeField({ constraints: { minLength: 2 } }),
    } as const;

    expect(parse(field, { en: "Hello", fr: "Salut" }).data).toEqual({
      value: { en: "Hello", fr: "Salut" },
    });
    expect(parse(field, { en: "x" }).error?.issues[0]?.path).toEqual(["value", "en"]);
  });

  it("should_require_listed_locales_when_translations_declare_required_locales", () => {
    const field = {
      type: "translatable",
      locales: ["en", "de"],
      requiredLocales: ["en"],
      items: makeField(),
    } as const;

    expect(parse(field, { en: "Hello" }).success).toBe(true);
    expect(parse(field, { de: "Hallo" }).error?.issues[0]?.path).toEqual(["value", "en"]);
    expect(parse(field, { en: "", de: "Hallo" }).error?.issues[0]?.path).toEqual(["value", "en"]);
    expect(parse(field, { de: "Hallo" }).error?.issues[0]?.message).toBe("Required");
  });

  it("should_preserve_unlisted_locale_keys_when_translation_values_are_valid", () => {
    const field = { type: "translatable", locales: ["en"], items: makeField() } as const;
    expect(parse(field, { en: "Hello", fr: "Salut" }).data).toEqual({
      value: { en: "Hello", fr: "Salut" },
    });
    expect(parse(field, { fr: "Salut" }).data).toEqual({ value: { fr: "Salut" } });
  });

  it.each([
    ["id", 7, { id: 7 }],
    ["object", { id: 7, label: "Book" }, 7],
    ["link", "https://api.test/products/7", "not a link"],
  ] as const)(
    "should_validate_relation_values_when_embedding_is_%s",
    (embedding, valid, invalid) => {
      const field = {
        type: "relation",
        relation: { resource: "products", kind: "belongsTo", embedding },
      } as const;

      expect(parse(field, valid).success).toBe(true);
      expect(parse(field, invalid).success).toBe(false);
    },
  );

  it("should_validate_discriminants_and_ids_when_a_relation_is_polymorphic", () => {
    const field = {
      type: "relation",
      relation: {
        kind: "belongsTo",
        polymorphic: {
          location: "value",
          typeField: "type",
          idField: "id",
          resources: { product: "products", order: "orders" },
        },
      },
    } as const;

    expect(parse(field, { type: "product", id: 7 }).success).toBe(true);
    expect(parse(field, { type: "unknown", id: 7 }).error?.issues[0]?.path).toEqual([
      "value",
      "type",
    ]);
    expect(parse(field, { type: "order" }).error?.issues[0]?.path).toEqual(["value", "id"]);
  });

  it("should_validate_related_ids_when_relation_items_are_listed", () => {
    const field = {
      type: "list",
      items: makeField({
        type: "relation",
        relation: { resource: "products", kind: "belongsTo", embedding: "id" },
      }),
    } as const;

    expect(parse(field, [1, "2"]).success).toBe(true);
    expect(parse(field, [1, {}]).error?.issues[0]?.path).toEqual(["value", 1]);
  });

  it.each(["hasMany", "manyToMany"] as const)(
    "should_validate_embedded_items_when_relation_kind_is_%s",
    (kind) => {
      const field = introspectedOrderField("products", {
        type: "array",
        items: {
          type: "object",
          required: ["title"],
          properties: { title: { type: "string", minLength: 2 } },
        },
        "x-relation": { resource: "products", kind, embedding: "object" },
      });
      const schema = buildFormSchema({ fields: [field] }, "create");

      expect(schema.safeParse({ products: [{ title: "Book" }] }).success).toBe(true);
      expect(
        schema
          .safeParse({ products: [{}, { title: 42 }, { title: "x" }] })
          .error?.issues.map((issue) => issue.path),
      ).toEqual([
        ["products", 0, "title"],
        ["products", 1, "title"],
        ["products", 2, "title"],
      ]);
    },
  );

  it("should_compare_object_list_items_by_value_when_unique_items_is_required", () => {
    const field = {
      type: "list",
      items: makeField({ type: "object", fields: [makeField({ name: "url", type: "url" })] }),
      constraints: { uniqueItems: true },
    } as const;

    expect(parse(field, [{ url: "https://a.test" }, { url: "https://b.test" }]).success).toBe(true);
    expect(parse(field, [{ url: "https://a.test" }, { url: "https://a.test" }]).success).toBe(
      false,
    );
  });

  it("should_require_integer_money_when_the_scale_is_minor", () => {
    expect(parse({ type: "money", money: { scale: "minor" } }, 123).success).toBe(true);
    expect(parse({ type: "money", money: { scale: "minor" } }, 1.23).success).toBe(false);
    expect(parse({ type: "money", money: { scale: "decimal" } }, 1.23).success).toBe(true);
  });
  it("should_validate_sibling_polymorphic_keys_when_the_location_is_siblings", () => {
    const fields = [
      makeField({ name: "subject_type" }),
      makeField({
        name: "subject_id",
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
      }),
    ];
    const schema = buildFormSchema({ fields }, "update");
    expect(schema.safeParse({ subject_type: "product", subject_id: 7 }).data).toEqual({
      subject_type: "product",
      subject_id: 7,
    });
    expect(
      schema.safeParse({ subject_type: "unknown", subject_id: 7 }).error?.issues[0]?.path,
    ).toEqual(["subject_type"]);
  });

  it("should_validate_minor_units_when_money_metadata_declares_the_scale", () => {
    expect(
      parse({ type: "money", money: { scale: "minor", currency: "KWD", fractionDigits: 3 } }, 1.234)
        .success,
    ).toBe(false);
  });
  it("should_preserve_embedded_relation_items_when_an_outer_extension_omits_embedding", () => {
    const field = introspectedOrderField("products", {
      type: "array",
      items: { $ref: "#/components/schemas/Product" },
      "x-relation": { resource: "products" },
    });
    const value = { products: [{ id: 7, name: "Desk" }] };
    expect(buildFormSchema({ fields: [field] }, "update").safeParse(value).data).toEqual(value);
  });

  it("should_preserve_valid_translations_when_locale_constraints_differ", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      properties: { en: { type: "string", maxLength: 2 }, fr: { type: "string", maxLength: 10 } },
    });
    expect(
      buildFormSchema({ fields: [field] }, "update").safeParse({ title: { en: "Hi", fr: "Salut" } })
        .data,
    ).toEqual({ title: { en: "Hi", fr: "Salut" } });
  });

  it("should_preserve_locale_values_when_their_schemas_share_only_descriptions", () => {
    const field = introspectedOrderField("title", {
      type: "object",
      "x-translatable": true,
      properties: {
        en: { type: "string", description: "Label" },
        fr: { type: "object", description: "Label" },
      },
    });
    expect(
      buildFormSchema({ fields: [field] }, "update").safeParse({
        title: { en: "Hi", fr: { text: "Salut" } },
      }).data,
    ).toEqual({ title: { en: "Hi", fr: { text: "Salut" } } });
  });
});
