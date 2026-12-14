import { describe, expect, it } from "vitest";
import { parseConfigOverrides, parseGeneratedConfig } from "../../src/config/parse.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { makeCatalog, makeField, makeGenerated, makeResource } from "../factories.js";

describe("rich field configuration", () => {
  it.each(["code", "probe", "manual"] as const)(
    "should_accept_nested_fields_when_the_origin_is_%s",
    (origin) => {
      const input = makeGenerated({
        resources: [
          makeResource({
            origin,
            fields: [
              makeField({
                name: "profile",
                type: "object",
                fields: [
                  makeField({
                    name: "title",
                    type: "translatable",
                    locales: ["en", "fr"],
                    requiredLocales: ["en"],
                    items: makeField(),
                  }),
                ],
              }),
              makeField({
                name: "phones",
                type: "list",
                items: makeField({ constraints: { minLength: 3 } }),
              }),
              makeField({ name: "price", type: "money", money: { scale: "minor" } }),
              makeField({
                name: "products",
                type: "list",
                items: makeField({
                  type: "relation",
                  relation: { resource: "products", kind: "belongsTo", embedding: "id" },
                }),
              }),
              makeField({
                name: "subject",
                type: "relation",
                relation: {
                  kind: "belongsTo",
                  polymorphic: {
                    location: "value",
                    typeField: "type",
                    idField: "id",
                    resources: { product: "products" },
                  },
                },
              }),
            ],
          }),
        ],
      });

      expect(parseGeneratedConfig(input)).toEqual(input);
    },
  );

  it("should_accept_overrides_when_translation_and_money_metadata_are_declared", () => {
    const input = {
      resources: {
        products: {
          fields: {
            title: { type: "translatable", locales: ["en", "fr"], items: makeField() },
            price: { type: "money", money: { scale: "decimal" } },
          },
        },
      },
    };

    expect(parseConfigOverrides(input)).toEqual(input);
  });

  it("should_reject_relations_when_no_fixed_or_polymorphic_target_is_declared", () => {
    const input = {
      ...makeGenerated(),
      resources: [
        {
          ...makeResource(),
          fields: [{ ...makeField({ type: "relation" }), relation: { kind: "belongsTo" } }],
        },
      ],
    };

    expect(() => parseGeneratedConfig(input)).toThrow(/relation/);
  });

  it("should_report_invalid_patterns_when_nested_fields_have_invalid_constraints", () => {
    const resources = [
      makeResource({
        fields: [
          makeField({
            name: "profile",
            type: "object",
            fields: [makeField({ name: "postcode", constraints: { pattern: "(" } })],
          }),
          makeField({
            name: "phones",
            type: "list",
            items: makeField({ constraints: { pattern: "[" } }),
          }),
          makeField({
            name: "socials",
            type: "list",
            items: makeField({
              type: "object",
              fields: [makeField({ name: "url", constraints: { pattern: "(" } })],
            }),
          }),
          makeField({
            name: "title",
            type: "translatable",
            items: makeField({ constraints: { pattern: "(" } }),
          }),
        ],
      }),
    ];

    expect(
      validateConfig(makeCatalog(resources)).map(({ code, path }) => ({ code, path })),
    ).toEqual([
      {
        code: "field.invalidPattern",
        path: "resources.products.fields.profile.fields.postcode.constraints.pattern",
      },
      {
        code: "field.invalidPattern",
        path: "resources.products.fields.phones.items.constraints.pattern",
      },
      {
        code: "field.invalidPattern",
        path: "resources.products.fields.socials.items.fields.url.constraints.pattern",
      },
      {
        code: "field.invalidPattern",
        path: "resources.products.fields.title.items.constraints.pattern",
      },
    ]);
  });

  it("should_resolve_rule_dependencies_when_fields_are_nested", () => {
    const resources = [
      makeResource({
        fields: [
          makeField({ name: "topLevel" }),
          makeField({
            name: "profile",
            type: "object",
            fields: [
              makeField({ name: "country" }),
              makeField({
                name: "city",
                visibleWhen: { field: "country", op: "notEmpty" },
                requiredWhen: { field: "topLevel", op: "notEmpty" },
                options: {
                  kind: "resource",
                  resource: "missing",
                  labelField: "title",
                  dependsOn: { field: "country", filterField: "country" },
                },
              }),
            ],
          }),
        ],
      }),
    ];

    expect(
      validateConfig(makeCatalog(resources)).map(({ code, path }) => ({ code, path })),
    ).toEqual([
      {
        code: "rule.unknownField",
        path: "resources.products.fields.profile.fields.city.requiredWhen",
      },
      {
        code: "options.unknownResource",
        path: "resources.products.fields.profile.fields.city.options",
      },
    ]);
  });

  it("should_reject_reserved_names_when_they_appear_in_nested_items", () => {
    const resources = [
      makeResource({
        fields: [
          makeField({
            name: "socials",
            type: "list",
            items: makeField({ type: "object", fields: [makeField({ name: "__proto__" })] }),
          }),
        ],
      }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([
      expect.objectContaining({
        code: "field.reservedName",
        path: "resources.products.fields.socials.items.fields.__proto__",
      }),
    ]);
  });
  it("should_preserve_money_metadata_when_currency_precision_is_declared", () => {
    const input = makeGenerated({
      resources: [
        makeResource({
          fields: [
            makeField({
              type: "money",
              money: { scale: "minor", currency: "KWD", fractionDigits: 3 },
            }),
          ],
        }),
      ],
    });
    expect(parseGeneratedConfig(input)).toEqual(input);
  });

  it("should_preserve_money_metadata_when_an_exponent_and_encoding_are_declared", () => {
    const input = makeGenerated({
      resources: [
        makeResource({
          fields: [
            makeField({
              type: "money",
              money: { scale: "minor", exponent: 6, encoding: "string", sign: "always" },
            }),
          ],
        }),
      ],
    });
    expect(parseGeneratedConfig(input)).toEqual(input);
  });

  it("should_reject_a_money_exponent_when_the_scale_is_decimal", () => {
    const resources = [
      makeResource({
        fields: [
          makeField({ name: "price", type: "money", money: { scale: "decimal", exponent: 6 } }),
        ],
      }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([
      expect.objectContaining({
        code: "field.invalidMetadata",
        path: "resources.products.fields.price.money.exponent",
      }),
    ]);
  });

  it("should_preserve_pivot_metadata_when_a_many_to_many_relation_is_declared", () => {
    const input = makeGenerated({
      resources: [
        makeResource({
          relations: [
            {
              name: "tags",
              label: "Tags",
              resource: "tags",
              foreignKey: "product_id",
              kind: "manyToMany",
              attachOperationId: "attachTag",
              detachOperationId: "detachTag",
              pivot: [makeField({ name: "position", type: "integer" })],
            },
          ],
        }),
      ],
    });
    expect(parseGeneratedConfig(input)).toEqual(input);
  });

  it.each([
    [makeField({ name: "bad", type: "list" }), "items"],
    [{ ...makeField({ name: "bad" }), scale: "minor" }, "scale"],
    [{ ...makeField({ name: "bad", type: "json" }), itemType: "string" }, "itemType"],
    [makeField({ name: "bad", locales: ["en"] }), "locales"],
    [makeField({ name: "bad", requiredLocales: ["en"] }), "requiredLocales"],
    [
      makeField({
        name: "bad",
        type: "translatable",
        locales: ["en"],
        requiredLocales: ["fr"],
        items: makeField(),
      }),
      "requiredLocales",
    ],
    [makeField({ name: "bad", money: { scale: "minor" } }), "money"],
    [
      makeField({ name: "bad", type: "translatable", fields: [makeField()], items: makeField() }),
      "fields",
    ],
  ] as const)("should_report_incoherent_metadata_when_a_field_shape_is_invalid", (field, key) => {
    expect(validateConfig(makeCatalog([makeResource({ fields: [field] })]))).toContainEqual(
      expect.objectContaining({
        code: "field.invalidMetadata",
        path: `resources.products.fields.bad.${key}`,
      }),
    );
  });
  it.each(["hasMany", "manyToMany"])(
    "should_reject_scalar_relations_when_the_kind_is_a_collection",
    (kind) => {
      const input = {
        ...makeGenerated(),
        resources: [
          {
            ...makeResource(),
            fields: [
              { ...makeField({ type: "relation" }), relation: { resource: "products", kind } },
            ],
          },
        ],
      };
      expect(() => parseGeneratedConfig(input)).toThrow(/relation/);
    },
  );
});
