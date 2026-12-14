import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { withoutStaleDependents } from "../../src/features/filter-list/model/filter-fields";
import type { Filter } from "../../src/features/filter-list/model/filter-fields";

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "integer",
    label: name,
    nullable: true,
    readOnly: true,
    required: false,
    filterOps: ["eq"],
    ...extra,
  };
}

function fromRules(dependsOn: string): Partial<FieldDef> {
  return {
    options: {
      kind: "operation",
      operationId: "price-lists.index",
      valueField: "id",
      labelField: "title",
      dependsOn: { field: dependsOn, param: "product" },
    },
  };
}

const sources: ResourceDef = {
  name: "sources",
  label: "Sources",
  path: "sources",
  idField: "id",
  fields: [
    field("product_id"),
    field("price_list_id", fromRules("product_id")),
    field("edition_id", fromRules("price_list_id")),
    field("locale", { type: "string" }),
  ],
  operations: { list: true, get: true, create: false, update: false, delete: false },
};

function eq(name: string, value: unknown): Filter {
  return { field: name, op: "eq", value };
}

describe("dependent list filters", () => {
  it("should_drop_a_filter_when_any_of_its_parents_changes", () => {
    const scoped: ResourceDef = {
      ...sources,
      fields: [
        field("product_id"),
        field("group_id"),
        field("campaign_id", {
          options: {
            kind: "operation",
            operationId: "campaigns.index",
            valueField: "id",
            labelField: "title",
            dependsOn: [
              { field: "product_id", param: "product" },
              { field: "group_id", param: "group" },
            ],
          },
        }),
      ],
    };
    const before = [eq("product_id", 1), eq("group_id", 5), eq("campaign_id", 7)];
    const after = [eq("product_id", 1), eq("group_id", 6), eq("campaign_id", 7)];

    expect(withoutStaleDependents(scoped, before, after)).toEqual([
      eq("product_id", 1),
      eq("group_id", 6),
    ]);
  });

  it("should_drop_filters_that_depend_on_a_changed_filter", () => {
    const before = [
      eq("product_id", 1),
      eq("price_list_id", 10),
      eq("edition_id", 100),
      eq("locale", "en"),
    ];
    const after = [
      eq("product_id", 2),
      eq("price_list_id", 10),
      eq("edition_id", 100),
      eq("locale", "en"),
    ];

    expect(withoutStaleDependents(sources, before, after)).toEqual([
      eq("product_id", 2),
      eq("locale", "en"),
    ]);
  });

  it("should_keep_dependents_when_their_parent_stays", () => {
    const before = [eq("product_id", 1), eq("price_list_id", 10)];
    const after = [eq("product_id", 1), eq("price_list_id", 11), eq("edition_id", 100)];

    expect(withoutStaleDependents(sources, before, after)).toEqual(after);
  });

  it("should_drop_dependents_when_their_parent_is_removed", () => {
    const before = [eq("product_id", 1), eq("price_list_id", 10)];

    expect(withoutStaleDependents(sources, before, [eq("price_list_id", 10)])).toEqual([]);
  });
});
