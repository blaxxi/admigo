import type { ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { treeRows } from "../../src/widgets/resource-table/model/tree";
import { createTestAdmin } from "../factories";

const admin = createTestAdmin([], {
  resources: {
    categories: {
      fields: {
        parent_id: { type: "relation", relation: { resource: "categories", kind: "belongsTo" } },
      },
    },
  },
});

function def(name: string): ResourceDef {
  const found = admin.resources.find((resource) => resource.def.name === name);
  if (found === undefined) throw new Error(`No ${name}.`);
  return found.def;
}

const ROWS = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: 2, name: "Desk lamps", parent_id: 1 },
  { id: 3, name: "Shades", parent_id: null },
  { id: 4, name: "Floor lamps", parent_id: 1 },
  { id: 5, name: "Linen", parent_id: 3 },
];

describe("tree rows", () => {
  it("should_put_children_under_their_parent_when_the_resource_nests_itself", () => {
    const tree = treeRows(def("categories"), ROWS, ROWS.length);

    expect(tree?.rows.map((row) => row.id)).toEqual([1, 2, 4, 3, 5]);
    expect(tree?.depth.get("2")).toBe(1);
    expect(tree?.depth.get("3")).toBe(0);
  });

  it("should_stay_flat_when_only_part_of_the_records_is_loaded", () => {
    expect(treeRows(def("categories"), ROWS, ROWS.length + 10)).toBeUndefined();
  });

  it("should_stay_flat_when_the_resource_has_no_parent_relation", () => {
    expect(treeRows(def("products"), ROWS, ROWS.length)).toBeUndefined();
  });

  it("should_keep_orphans_at_the_top_level_when_their_parent_is_missing", () => {
    const rows = [{ id: 7, name: "Orphan", parent_id: 99 }];

    expect(treeRows(def("categories"), rows, rows.length)?.depth.get("7")).toBe(0);
  });

  it("should_keep_every_row_when_parents_form_a_cycle", () => {
    const rows = [
      { id: 1, name: "A", parent_id: 2 },
      { id: 2, name: "B", parent_id: 1 },
    ];

    expect(treeRows(def("categories"), rows, rows.length)?.rows).toHaveLength(2);
  });

  it("should_count_direct_children_of_each_parent", () => {
    const tree = treeRows(def("categories"), ROWS, ROWS.length);

    expect(tree?.children.get("1")).toBe(2);
    expect(tree?.children.get("3")).toBe(1);
    expect(tree?.children.get("2")).toBe(0);
  });

  it("should_remove_the_rows_of_a_collapsed_parent", () => {
    const tree = treeRows(def("categories"), ROWS, ROWS.length, new Set(["1"]));

    expect(tree?.rows.map((row) => row.id)).toEqual([1, 3, 5]);
  });
});
