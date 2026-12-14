import { describe, expect, it } from "vitest";
import { createTestAdmin } from "../factories";
import {
  buildTree,
  descendantIds,
  facetRelation,
  matchingTree,
  subtreeCounts,
} from "../../src/entities/resource/model/hierarchy";

const CATEGORY_TREE = {
  resources: {
    categories: {
      fields: {
        parent_id: {
          label: "Parent",
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
  },
};

const ROWS = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: 2, name: "Desk lamps", parent_id: 1 },
  { id: 3, name: "Floor lamps", parent_id: 1 },
  { id: 4, name: "Bulbs", parent_id: null },
  { id: 5, name: "LED", parent_id: 4 },
];

function categories() {
  return createTestAdmin([], CATEGORY_TREE).resource("categories").def;
}

describe("tree facet", () => {
  it("should_find_the_single_relation_to_a_self_nesting_resource", () => {
    const admin = createTestAdmin([], CATEGORY_TREE);

    const facet = facetRelation(admin, admin.resource("products").def);

    expect(facet?.field.name).toBe("category_id");
    expect(facet?.target.def.name).toBe("categories");
    expect(facetRelation(admin, admin.resource("customers").def)).toBeUndefined();
  });

  it("should_find_nothing_when_the_target_is_flat", () => {
    const admin = createTestAdmin();

    expect(facetRelation(admin, admin.resource("products").def)).toBeUndefined();
  });

  it("should_nest_rows_under_their_parents_and_collect_descendants", () => {
    const tree = buildTree(categories(), ROWS);

    expect(tree.map((node) => node.label)).toEqual(["Lighting", "Bulbs"]);
    expect(tree[0]?.children.map((node) => node.label)).toEqual(["Desk lamps", "Floor lamps"]);
    expect(tree[0] === undefined ? [] : descendantIds(tree[0])).toEqual(["1", "2", "3"]);
  });

  it("should_sum_direct_counts_up_the_tree", () => {
    const tree = buildTree(categories(), ROWS);

    const counts = subtreeCounts(
      tree,
      new Map([
        ["2", 7],
        ["3", 2],
        ["5", 4],
      ]),
    );

    expect(counts.get("1")).toBe(9);
    expect(counts.get("4")).toBe(4);
    expect(counts.get("3")).toBe(2);
  });

  it("should_keep_ancestors_of_matches_when_searching", () => {
    const tree = buildTree(categories(), ROWS);

    const found = matchingTree(tree, "led");

    expect(found.map((node) => node.label)).toEqual(["Bulbs"]);
    expect(found[0]?.children.map((node) => node.label)).toEqual(["LED"]);
  });
});
