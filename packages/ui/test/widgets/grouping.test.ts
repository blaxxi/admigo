import { describe, expect, it } from "vitest";
import { groupRows } from "../../src/widgets/resource-table/model/grouping";

const ROWS = [
  { id: 1, status: "paid" },
  { id: 2, status: "pending" },
  { id: 3, status: "paid" },
  { id: 4, status: null },
];
const ORDER = ["pending", "paid", "shipped"];
const read = (row: Readonly<Record<string, unknown>>) => row.status;

describe("group rows", () => {
  it("should_sort_rows_by_the_group_value_and_insert_a_header_at_each_boundary", () => {
    const items = groupRows(ROWS, read, ORDER, new Set());

    expect(
      items.map((item) =>
        item.type === "group"
          ? `g:${String(item.value)}`
          : item.type === "row"
            ? item.row.id
            : item.type,
      ),
    ).toEqual(["g:pending", 2, "g:paid", 1, 3, "g:null", 4]);
  });

  it("should_count_rows_per_group_and_hide_rows_of_collapsed_groups", () => {
    const items = groupRows(ROWS, read, ORDER, new Set(["paid"]));

    const paid = items.find((item) => item.type === "group" && item.value === "paid");
    expect(paid?.type === "group" ? paid.count : undefined).toBe(2);
    expect(
      items
        .filter((item) => item.type === "row")
        .map((item) => (item.type === "row" ? item.row.id : 0)),
    ).toEqual([2, 4]);
  });
});
