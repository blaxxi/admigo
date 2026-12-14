import type { FieldDef, Query } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { boardPlan, cardRows, columnRows } from "../../src/pages/resource-list/model/board";
import type { Move, Row } from "../../src/pages/resource-list/model/board";

const STATUS: FieldDef = {
  name: "status",
  type: "enum",
  label: "Status",
  nullable: false,
  readOnly: false,
  required: true,
  enumValues: ["pending", "paid", "shipped"],
};
const BASE: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } };
const idOf = (row: Row) => String(row.id);

function query(filters: Query["filters"]): Query {
  return { ...BASE, filters };
}

describe("board plan", () => {
  it("should_keep_every_value_in_lifecycle_order_when_nothing_filters_the_field", () => {
    expect(boardPlan(BASE, STATUS).values).toEqual(["pending", "paid", "shipped"]);
  });

  it("should_keep_only_allowed_values_and_drop_the_field_filter_from_the_base", () => {
    const other = { field: "total", op: "gt" as const, value: 10 };
    const plan = boardPlan(
      query([{ field: "status", op: "in", value: ["shipped", "pending"] }, other]),
      STATUS,
    );

    expect(plan.values).toEqual(["pending", "shipped"]);
    expect(plan.base.filters).toEqual([other]);
  });
});

describe("column rows", () => {
  const rows: Row[] = [
    { id: 1, status: "pending" },
    { id: 2, status: "pending" },
    { id: 3, status: "paid" },
  ];

  it("should_ignore_rows_whose_value_belongs_to_another_column", () => {
    expect(columnRows("pending", "status", rows, new Map(), idOf).rows).toHaveLength(2);
  });

  it("should_move_a_pending_card_and_shift_both_counts", () => {
    const moves = new Map<string, Move>([
      ["1", { row: { id: 1, status: "paid" }, from: "pending", to: "paid" }],
    ]);

    const from = columnRows("pending", "status", rows, moves, idOf);
    const to = columnRows("paid", "status", rows, moves, idOf);

    expect(from.rows.map(idOf)).toEqual(["2"]);
    expect(from.shift).toBe(-1);
    expect(to.rows.map(idOf)).toEqual(["1", "3"]);
    expect(to.shift).toBe(1);
  });
});

describe("card rows", () => {
  it("should_put_people_and_states_first_then_amounts_and_dates_then_sets", () => {
    const facts = [
      { id: "labels", kind: "chips" },
      { id: "total", kind: "money" },
      { id: "customer", kind: "relation" },
      { id: "payment", kind: "payment" },
      { id: "priority", kind: "tag" },
      { id: "due", kind: "date" },
    ] as const;

    expect(cardRows(facts).map((row) => [row.kind, row.facts.map((fact) => fact.id)])).toEqual([
      ["lead", ["customer", "priority"]],
      ["measure", ["total", "payment", "due"]],
      ["set", ["labels"]],
    ]);
  });

  it("should_leave_out_empty_rows", () => {
    const facts = [{ id: "price", kind: "money" }] as const;

    expect(cardRows(facts)).toEqual([{ kind: "measure", facts: [{ id: "price", kind: "money" }] }]);
  });
});
