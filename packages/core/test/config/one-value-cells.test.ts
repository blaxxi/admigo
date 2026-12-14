import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve.js";
import { validateConfig } from "../../src/config/validate/index.js";
import type { ConfigIssueCode, ConfigOverrides, GeneratedConfig } from "../../src/config/types.js";
import { makeField, makeResource } from "../factories.js";

const GENERATED: GeneratedConfig = {
  version: 1,
  dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
  resources: [
    makeResource({
      name: "products",
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true }),
        makeField({ name: "name" }),
        makeField({ name: "year", type: "integer" }),
        makeField({ name: "brand" }),
        makeField({ name: "serial", format: "identifier" }),
        makeField({ name: "sku" }),
        makeField({ name: "channel", type: "enum", enumValues: ["store", "wholesale"] }),
        makeField({ name: "size_unit" }),
      ],
    }),
  ],
  operations: [],
};

function warnings(overrides: ConfigOverrides, code: ConfigIssueCode) {
  return validateConfig(resolveConfig(GENERATED, overrides), { overrides, generated: GENERATED })
    .filter((issue) => issue.code === code)
    .map((issue) => [issue.path, issue.severity]);
}

function secondary(template: string) {
  return warnings(
    { resources: { products: { fields: { name: { secondary: template } } } } },
    "field.crowdedSecondary",
  );
}

function titled(template: string) {
  return warnings(
    {
      resources: {
        products: {
          titleField: "label",
          fields: { label: { type: "string", readOnly: true, derive: { template } } },
        },
      },
    },
    "resource.codeTitle",
  );
}

describe("one value per cell", () => {
  it("should_check_each_line_of_a_stacked_secondary_on_its_own", () => {
    const lines = warnings(
      {
        resources: {
          products: { fields: { name: { secondary: ["{year}", "{serial} {channel}"] } } },
        },
      },
      "field.crowdedSecondary",
    );

    expect(lines).toEqual([["resources.products.fields.name.secondary[1]", "warning"]]);
  });

  it("should_warn_when_a_secondary_line_joins_several_fields", () => {
    expect(secondary("{serial} {channel}")).toEqual([
      ["resources.products.fields.name.secondary", "warning"],
    ]);
  });

  it("should_warn_when_a_secondary_line_holds_a_separator", () => {
    expect(secondary("• {channel}")).toEqual([
      ["resources.products.fields.name.secondary", "warning"],
    ]);
  });

  it("should_warn_when_a_list_only_secondary_line_joins_several_fields", () => {
    expect(
      warnings(
        {
          resources: {
            products: {
              fields: { name: { surfaces: { list: { secondary: "{serial} {channel}" } } } },
            },
          },
        },
        "field.crowdedSecondary",
      ),
    ).toEqual([["resources.products.fields.name.surfaces.list.secondary", "warning"]]);
  });

  it("should_accept_a_secondary_line_with_one_short_field", () => {
    expect(secondary("{size_unit}")).toEqual([]);
  });

  it("should_warn_when_the_title_is_composed_from_codes_or_categories", () => {
    expect(titled("{channel} {sku}")).toEqual([["resources.products.titleField", "warning"]]);
  });

  it("should_warn_when_the_title_is_composed_from_an_identifier", () => {
    expect(titled("{brand} {serial}")).toEqual([["resources.products.titleField", "warning"]]);
  });

  it("should_accept_a_title_composed_from_name_like_fields", () => {
    expect(titled("{year} {brand} {name}")).toEqual([]);
  });
});
