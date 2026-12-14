import type { ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  canReorder,
  dropRequests,
  reorderRequest,
} from "../../src/features/edit-record/model/reorder";

const ROWS = [
  { id: 1, parent_id: null },
  { id: 2, parent_id: 1 },
  { id: 3, parent_id: 1 },
  { id: 4, parent_id: null },
];

function def(reorder: ResourceDef["reorder"], tree = true): ResourceDef {
  return {
    name: "categories",
    label: "Categories",
    path: "/categories",
    idField: "id",
    fields: [],
    ...(tree && { listing: { tree: { children: "children", parent: "parent_id" } } }),
    reorder,
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

describe("reordering", () => {
  it("should_move_a_row_up_or_down_among_its_siblings_only", () => {
    const categories = def({ strategy: "move", operation: "categories.move" });

    expect(canReorder(categories, ROWS, ROWS[1]!, "up")).toBe(false);
    expect(canReorder(categories, ROWS, ROWS[1]!, "down")).toBe(true);
    expect(reorderRequest(categories, ROWS, ROWS[2]!, "up")).toEqual({
      operationId: "categories.move",
      path: { id: 3 },
      body: { direction: "up" },
    });
  });

  it("should_send_the_new_order_as_a_position_list", () => {
    const flat = def(
      { strategy: "positions", operation: "bestsellers.order", param: "order" },
      false,
    );

    expect(reorderRequest(flat, ROWS, ROWS[3]!, "up")?.body).toEqual({ order: [1, 2, 4, 3] });
  });

  it("should_send_the_whole_tree_when_the_api_rebuilds_it", () => {
    const tree = def({ strategy: "tree-rebuild", operation: "categories.rebuild" });

    expect(reorderRequest(tree, ROWS, ROWS[2]!, "up")?.body).toEqual({
      tree: [
        {
          id: 1,
          children: [
            { id: 3, children: [] },
            { id: 2, children: [] },
          ],
        },
        { id: 4, children: [] },
      ],
    });
  });
});

describe("dropping a dragged row", () => {
  const FLAT = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

  it("should_send_the_order_with_the_row_placed_where_it_was_dropped", () => {
    const flat = def({ strategy: "positions", operation: "bestsellers.order" }, false);

    expect(dropRequests(flat, FLAT, FLAT[0]!, FLAT[2]!)).toEqual([
      { operationId: "bestsellers.order", body: { ids: [2, 3, 1, 4] } },
    ]);
  });

  it("should_step_a_move_endpoint_once_per_place", () => {
    const moving = def({ strategy: "move", operation: "categories.move" }, false);

    expect(dropRequests(moving, FLAT, FLAT[3]!, FLAT[1]!)).toEqual([
      { operationId: "categories.move", path: { id: 4 }, body: { direction: "up" } },
      { operationId: "categories.move", path: { id: 4 }, body: { direction: "up" } },
    ]);
  });

  it("should_refuse_a_drop_onto_another_parent_or_onto_itself", () => {
    const tree = def({ strategy: "tree-rebuild", operation: "categories.rebuild" });

    expect(dropRequests(tree, ROWS, ROWS[1]!, ROWS[3]!)).toEqual([]);
    expect(dropRequests(tree, ROWS, ROWS[1]!, ROWS[1]!)).toEqual([]);
  });

  it("should_rebuild_the_tree_with_siblings_in_their_dropped_order", () => {
    const tree = def({ strategy: "tree-rebuild", operation: "categories.rebuild" });

    expect(dropRequests(tree, ROWS, ROWS[3]!, ROWS[0]!)[0]?.body).toEqual({
      tree: [
        { id: 4, children: [] },
        {
          id: 1,
          children: [
            { id: 2, children: [] },
            { id: 3, children: [] },
          ],
        },
      ],
    });
  });
});
