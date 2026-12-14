import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve.js";
import { validateConfig } from "../../src/config/validate/index.js";
import type { ConfigOverrides, GeneratedConfig } from "../../src/config/types.js";
import { makeField, makeOperation, makeResource } from "../factories.js";

const GENERATED: GeneratedConfig = {
  version: 1,
  dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
  resources: [
    makeResource({
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true }),
        makeField({ name: "title" }),
        makeField({ name: "secret" }),
        makeField({ name: "currency" }),
        makeField({
          name: "price",
          type: "money",
          money: { scale: "minor", currencyField: "currency" },
        }),
      ],
      relations: [
        {
          name: "reviews",
          label: "Reviews",
          resource: "products",
          foreignKey: "id",
          kind: "hasMany",
        },
      ],
    }),
  ],
  operations: [makeOperation({ id: "products.archive" })],
};

function issuesFor(overrides: ConfigOverrides) {
  return validateConfig(resolveConfig(GENERATED, overrides), { overrides, generated: GENERATED });
}

describe("stale overrides", () => {
  it("should_flag_a_hidden_field_the_resource_still_reads", () => {
    const issues = issuesFor({
      resources: {
        products: {
          hiddenFields: ["id", "currency", "secret"],
          fields: { title: { secondary: "{secret}" } },
        },
      },
    });

    expect(
      issues.filter((issue) => issue.code === "override.hiddenInUse").map((issue) => issue.path),
    ).toEqual([
      "resources.products.hiddenFields.id",
      "resources.products.hiddenFields.currency",
      "resources.products.hiddenFields.secret",
    ]);
  });

  it("should_warn_when_a_progress_total_field_is_hidden", () => {
    const overrides: ConfigOverrides = {
      resources: {
        products: {
          hiddenFields: ["secret"],
          fields: { title: { format: "progress", totalField: "secret" } },
        },
      },
    };

    const issues = validateConfig(resolveConfig(GENERATED, overrides), {
      overrides,
      generated: GENERATED,
    });

    expect(
      issues.filter((issue) => issue.code === "override.hiddenInUse").map((issue) => issue.path),
    ).toEqual(["resources.products.hiddenFields.secret"]);
  });

  it("should_accept_hiding_a_field_nothing_reads", () => {
    const issues = issuesFor({ resources: { products: { hiddenFields: ["secret"] } } });

    expect(issues.filter((issue) => issue.code === "override.hiddenInUse")).toEqual([]);
  });

  it("should_accept_overrides_when_every_name_exists", () => {
    expect(
      issuesFor({
        resources: {
          products: {
            fields: { title: { label: "Name" } },
            hiddenFields: ["secret"],
            relations: { reviews: { label: "Feedback" } },
          },
        },
        operations: { "products.archive": { hidden: true } },
      }),
    ).toEqual([]);
  });

  it("should_check_a_nested_field_override_against_the_item_fields", () => {
    const generated: GeneratedConfig = {
      ...GENERATED,
      resources: [
        makeResource({
          fields: [
            makeField({
              name: "lines",
              type: "list",
              items: makeField({
                name: "line",
                type: "object",
                fields: [makeField({ name: "sku" })],
              }),
            }),
          ],
        }),
      ],
    };
    const overrides: ConfigOverrides = {
      resources: {
        products: {
          fields: {
            "lines.sku": { label: "SKU" },
            "lines[].sku": { label: "SKU" },
            "lines[]": { label: "Line" },
            "lines.ghost": {},
          },
        },
      },
    };

    const issues = validateConfig(resolveConfig(generated, overrides), { overrides, generated });

    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ["override.unknownField", "resources.products.fields.lines.ghost"],
    ]);
  });

  it("should_report_each_stale_name_when_overrides_outlive_the_schema", () => {
    const issues = issuesFor({
      resources: {
        products: {
          fields: { computed_date: { label: "Date" } },
          hiddenFields: ["source"],
          relations: { comments: { hidden: true } },
        },
      },
      operations: { "products.purge": { hidden: true } },
    });
    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ["override.unknownField", "resources.products.fields.computed_date"],
      ["override.unknownField", "resources.products.hiddenFields.source"],
      ["override.unknownRelation", "resources.products.relations.comments"],
      ["override.unknownOperation", "operations.products.purge"],
    ]);
  });

  it("should_hide_a_backlink_another_resource_makes_by_pointing_here", () => {
    const generated: GeneratedConfig = {
      ...GENERATED,
      resources: [
        ...GENERATED.resources,
        makeResource({
          name: "tags",
          path: "/tags",
          fields: [
            makeField({ name: "id", type: "integer", readOnly: true }),
            makeField({
              name: "product_id",
              type: "relation",
              relation: { kind: "belongsTo", resource: "products" },
            }),
          ],
        }),
      ],
    };
    const overrides: ConfigOverrides = {
      resources: { products: { relations: { tags: { hidden: true } } } },
    };
    const resolved = resolveConfig(generated, overrides);

    expect(
      resolved.resources.find((resource) => resource.name === "products")?.hiddenRelations,
    ).toEqual(["tags"]);
    expect(
      validateConfig(resolved, { overrides, generated }).filter(
        (issue) => issue.code === "override.unknownRelation",
      ),
    ).toEqual([]);
  });
  it("should_hide_a_list_a_record_page_shows_from_the_record_it_points_at", () => {
    const generated: GeneratedConfig = {
      ...GENERATED,
      resources: [
        ...GENERATED.resources,
        makeResource({
          name: "guides",
          path: "/guides",
          fields: [
            makeField({ name: "id", type: "integer", readOnly: true }),
            makeField({
              name: "product",
              type: "relation",
              relation: { kind: "belongsTo", resource: "products" },
            }),
          ],
        }),
        makeResource({
          name: "attempts",
          path: "/attempts",
          fields: [
            makeField({ name: "id", type: "integer", readOnly: true }),
            makeField({
              name: "product",
              type: "relation",
              relation: { kind: "belongsTo", resource: "products" },
            }),
          ],
        }),
      ],
    };
    const overrides: ConfigOverrides = {
      resources: {
        guides: { relations: { attempts: { hidden: true }, reviews: { hidden: true } } },
      },
    };

    const issues = validateConfig(resolveConfig(generated, overrides), { overrides, generated });

    expect(issues.filter((issue) => issue.code === "override.unknownRelation")).toEqual([]);
  });

  it("should_keep_which_declared_relations_of_its_own_config_hid", () => {
    const overrides: ConfigOverrides = {
      resources: { products: { relations: { reviews: { hidden: true }, tags: { hidden: true } } } },
    };

    const products = resolveConfig(GENERATED, overrides).resources.find(
      (resource) => resource.name === "products",
    );

    expect(products?.relations).toEqual([]);
    expect(products?.hiddenOwnRelations).toEqual(["reviews"]);
  });

  it("should_leave_out_hidden_own_relations_when_config_hides_none", () => {
    const products = resolveConfig(GENERATED, {}).resources.find(
      (resource) => resource.name === "products",
    );

    expect(products).not.toHaveProperty("hiddenOwnRelations");
  });
});
