import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { dailyBuckets, rowTotal } from "../../src/widgets/insights/model/rows";

function fieldOf(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false };
}

const CREATED = fieldOf("created_at", "datetime");
const DUE = fieldOf("due_on", "date");
const POINTS = fieldOf("estimate", "number");
const LOCAL = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const WARSAW = "Europe/Warsaw";

describe("dailyBuckets", () => {
  it("should_count_rows_per_local_day_when_the_time_field_is_a_timestamp", () => {
    const rows = [
      { created_at: "2026-11-02T09:00:00" },
      { created_at: "2026-11-02T17:30:00" },
      { created_at: "2026-11-04T08:00:00" },
    ];

    expect(dailyBuckets(rows, CREATED, { fn: "count" }, LOCAL)).toEqual([
      { key: "2026-11-02", value: 2 },
      { key: "2026-11-04", value: 1 },
    ]);
  });

  it("should_sum_numbers_and_numeric_text_and_skip_missing_values", () => {
    const rows = [
      { due_on: "2026-11-02", estimate: 3 },
      { due_on: "2026-11-02", estimate: "2.5" },
      { due_on: "2026-11-02", estimate: null },
      { due_on: null, estimate: 8 },
    ];

    expect(dailyBuckets(rows, DUE, { fn: "sum", field: POINTS }, LOCAL)).toEqual([
      { key: "2026-11-02", value: 5.5 },
    ]);
  });
});

describe("dailyBuckets in the business time zone", () => {
  it("should_put_a_late_evening_utc_order_on_the_next_warsaw_day", () => {
    const rows = [{ created_at: "2026-11-02T23:30:00Z" }, { created_at: "2026-11-02T10:00:00Z" }];

    expect(dailyBuckets(rows, CREATED, { fn: "count" }, WARSAW)).toEqual([
      { key: "2026-11-02", value: 1 },
      { key: "2026-11-03", value: 1 },
    ]);
  });
});

describe("rowTotal", () => {
  const window = {
    from: "2026-11-02",
    to: "2026-11-02",
    start: "2026-11-01T23:00:00.000Z",
    end: "2026-11-02T23:00:00.000Z",
    days: 1,
  };

  it("should_sum_rows_whose_instant_falls_inside_the_window", () => {
    const rows = [
      { created_at: "2026-11-01T22:59:00Z", estimate: 100 },
      { created_at: "2026-11-01T23:00:00Z", estimate: 2 },
      { created_at: "2026-11-02T22:59:59Z", estimate: 3 },
      { created_at: "2026-11-02T23:00:00Z", estimate: 100 },
    ];

    expect(rowTotal(rows, CREATED, { fn: "sum", field: POINTS }, window)).toEqual({
      sum: 5,
      count: 2,
    });
  });

  it("should_compare_calendar_days_for_a_date_field", () => {
    const rows = [{ due_on: "2026-11-01" }, { due_on: "2026-11-02" }, { due_on: "2026-11-03" }];

    expect(rowTotal(rows, DUE, { fn: "count" }, window)).toEqual({ sum: 1, count: 1 });
  });
});
