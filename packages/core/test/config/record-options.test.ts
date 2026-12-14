import { describe, expect, it } from "vitest";
import { configOverridesSchema } from "../../src/config/schema.js";
import { validateConfig } from "../../src/config/validate/index.js";
import type { FieldDef, OptionSource } from "../../src/model/index.js";
import { makeCatalog, makeField, makeOperation, makeResource } from "../factories.js";

const PRICE_LISTS = "price-lists.index";

function guides(extra: readonly FieldDef[]) {
  return makeResource({
    name: "guides",
    path: "/guides",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({
        name: "product_slug",
        type: "relation",
        relation: { resource: "products", kind: "belongsTo", key: "slug" },
      }),
      ...extra,
    ],
  });
}

const products = makeResource({ name: "products", path: "/products" });
const priceLists = makeOperation({
  id: PRICE_LISTS,
  method: "get",
  path: "/price-lists",
  params: [
    {
      name: "product",
      in: "query",
      required: false,
      field: makeField({ name: "product", type: "integer" }),
    },
  ],
});

function issues(options: OptionSource) {
  const field = makeField({ name: "choice", type: "integer", options });
  return validateConfig(makeCatalog([guides([field]), products], [priceLists])).map(
    (issue) => issue.code,
  );
}

describe("option sources over records", () => {
  it("should_accept_options_read_from_the_record_the_form_works_on", () => {
    expect(issues({ kind: "record", path: "versions", labelField: "name" })).toEqual([]);
  });

  it("should_accept_options_read_from_the_record_another_field_picked", () => {
    expect(
      issues({ kind: "record", from: "product_slug", path: "versions[]", labelField: "name" }),
    ).toEqual([]);
  });

  it("should_report_options_read_from_an_unknown_field", () => {
    expect(
      issues({ kind: "record", from: "ghost", path: "versions", labelField: "name" }),
    ).toContain("options.unknownDependency");
  });

  it("should_accept_a_dependency_on_a_path_of_the_picked_record", () => {
    expect(
      issues({
        kind: "operation",
        operationId: PRICE_LISTS,
        path: "data",
        valueField: "id",
        labelField: "title",
        dependsOn: { field: "$picked.product_slug.id", param: "product" },
        preselectWhen: { field: "is_default", op: "eq", value: true },
      }),
    ).toEqual([]);
  });

  it("should_accept_a_dependency_on_the_record_the_form_works_on", () => {
    expect(
      issues({
        kind: "operation",
        operationId: PRICE_LISTS,
        valueField: "id",
        labelField: "title",
        dependsOn: { field: "$record.id", param: "product" },
      }),
    ).toEqual([]);
  });

  it("should_report_a_picked_dependency_through_an_unknown_field", () => {
    expect(
      issues({
        kind: "operation",
        operationId: PRICE_LISTS,
        valueField: "id",
        labelField: "title",
        dependsOn: { field: "$picked.ghost.id", param: "product" },
      }),
    ).toContain("options.unknownDependency");
  });

  it("should_parse_a_record_source_with_a_preselect_rule", () => {
    const options = {
      kind: "record",
      from: "price_list_id",
      path: "product_versions",
      valueField: "id",
      labelField: "name",
      preselectWhen: { field: "is_default", op: "eq", value: true },
    };
    const parsed = configOverridesSchema.safeParse({
      resources: { guides: { fields: { edition_id: { options } } } },
    });

    expect(parsed.success).toBe(true);
  });

  it("should_parse_a_source_that_preselects_its_first_option", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: {
        guides: {
          fields: {
            "content.steps.citation_ids": {
              options: {
                kind: "record",
                path: "citations",
                labelField: "title",
                preselect: "first",
              },
            },
            price_list_id: {
              options: {
                kind: "operation",
                operationId: PRICE_LISTS,
                valueField: "id",
                labelField: "title",
                preselect: "first",
              },
            },
          },
        },
      },
    });

    expect(parsed.success).toBe(true);
  });

  it("should_parse_a_rule_for_the_items_people_may_remove", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: {
        guides: {
          fields: {
            "content.sections": { removableWhen: { field: "key", op: "eq", value: "extra" } },
          },
        },
      },
    });

    expect(parsed.success).toBe(true);
  });

  it("should_check_the_options_of_the_filter_surface", () => {
    const field = makeField({
      name: "edition_id",
      type: "integer",
      options: { kind: "record", path: "versions", labelField: "name" },
      surfaces: {
        filter: {
          options: {
            kind: "operation",
            operationId: "ghost",
            valueField: "id",
            labelField: "name",
          },
        },
      },
    });
    const codes = validateConfig(makeCatalog([guides([field]), products], [priceLists])).map(
      (issue) => issue.code,
    );

    expect(codes).toContain("options.unknownOperation");
  });

  it("should_parse_a_placeholder_that_follows_a_rule", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: {
        sources: {
          fields: {
            registry_id: {
              placeholderWhen: [
                {
                  when: { field: "$choice.Input method", op: "eq", value: "Publisher URL" },
                  text: "Select publisher registry",
                },
              ],
            },
          },
        },
      },
    });

    expect(parsed.success).toBe(true);
  });

  it("should_parse_values_that_read_as_empty", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: {
        guides: { fields: { years: { emptyValues: [9999], emptyText: "n/a" } } },
      },
    });

    expect(parsed.success).toBe(true);
  });

  it("should_reject_an_empty_list_of_empty_values", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: { guides: { fields: { years: { emptyValues: [] } } } },
    });

    expect(parsed.success).toBe(false);
  });
});
