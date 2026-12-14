import { describe, expect, it } from "vitest";
import { BREAKDOWN_GROUPS } from "../../src/widgets/insights/model/band";
import { pageMeasure } from "../../src/widgets/insights/model/page-measure";

const DESIGN = "c1";
const DOCS = "c2";
const LISTED = 40;
const ROWS = [
  { id: 1, labels: [{ id: DESIGN }, { id: DOCS }] },
  { id: 2, labels: [{ id: DESIGN }] },
  { id: 3, labels: [] },
];

function counted(op: "hasAny" | "hasAll" | "hasNone") {
  return pageMeasure(
    {
      kind: "filter",
      id: op,
      reason: "custom",
      filters: [{ field: "labels", op, value: [DESIGN, DOCS] }],
      polarity: "down-good",
    },
    ROWS,
    LISTED,
  );
}

describe("page measures over linked records", () => {
  it.each([
    ["hasAny", 2],
    ["hasAll", 1],
    ["hasNone", 1],
  ] as const)("should_count_rows_matching_%s_on_the_loaded_page", (op, count) => {
    expect(counted(op)).toEqual({ kind: "filter", scope: "page", count });
  });
});

describe("breakdowns over free text values", () => {
  const make = {
    name: "manufacturer",
    type: "string",
    label: "Make",
    nullable: true,
    readOnly: true,
    required: false,
  } as const;

  it("should_group_rows_by_their_values_when_the_field_has_no_choices", () => {
    const rows = [
      { manufacturer: "BMW" },
      { manufacturer: "Audi" },
      { manufacturer: "BMW" },
      { manufacturer: null },
    ];

    expect(pageMeasure({ kind: "breakdown", id: "make", field: make }, rows, LISTED)).toEqual({
      kind: "breakdown",
      scope: "page",
      groups: [
        { value: "BMW", count: 2 },
        { value: "Audi", count: 1 },
      ],
      total: rows.length,
    });
  });

  it("should_keep_the_biggest_groups_when_the_values_are_many", () => {
    const rows = Array.from({ length: 40 }, (_, index) => ({ manufacturer: `Make ${index % 20}` }));
    const measured = pageMeasure({ kind: "breakdown", id: "make", field: make }, rows);

    expect(measured?.kind === "breakdown" && measured.groups.length).toBe(BREAKDOWN_GROUPS);
  });
});

describe("page scope", () => {
  const cost = {
    name: "cost",
    type: "number",
    label: "Cost",
    nullable: true,
    readOnly: true,
    required: false,
  } as const;
  const average = {
    kind: "value",
    id: "avg",
    fn: "average",
    field: cost,
    polarity: "neutral",
  } as const;
  const rows = [{ cost: 1 }, { cost: 2 }, { cost: 4 }, { cost: 9 }];

  it("should_measure_all_rows_when_the_loaded_page_is_the_whole_list", () => {
    expect(pageMeasure({ kind: "count", id: "count" }, rows, rows.length)).toEqual({
      kind: "count",
      scope: "all",
      total: rows.length,
    });
  });

  it("should_mark_this_page_only_when_more_rows_exist_than_were_loaded", () => {
    expect(pageMeasure({ kind: "count", id: "count" }, rows, rows.length * 10)).toMatchObject({
      scope: "page",
    });
    expect(pageMeasure({ kind: "count", id: "count" }, rows, undefined, true)).toMatchObject({
      scope: "page",
    });
  });

  it.each([
    ["three_rows", [{ cost: 1 }, { cost: 2 }, { cost: 4 }]],
    ["constant_values", [{ cost: 3 }, { cost: 3 }, { cost: 3 }, { cost: 3 }]],
    ["all_zero_values", [{ cost: 0 }, { cost: 0 }, { cost: 0 }, { cost: 0 }]],
  ])("should_leave_out_an_average_over_%s", (_name, values) => {
    expect(pageMeasure(average, values, values.length)).toBeUndefined();
  });

  it("should_average_a_varied_list_of_more_than_three_rows", () => {
    expect(pageMeasure(average, rows, rows.length)).toMatchObject({ scope: "all", value: 4 });
  });
});
