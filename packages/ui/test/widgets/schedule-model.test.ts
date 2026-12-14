import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  dayCounts,
  dayCountsRequest,
  dayChips,
  monthDays,
  moved,
  resized,
  spanOf,
  windowQuery,
} from "../../src/widgets/resource-views/model/schedule";

function field(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false };
}

const START = field("starts_on", "date");
const END = field("ends_on", "date");
const RANGE = { start: START, end: END };
const MONDAY = 1;
const SUNDAY = 0;
const NOVEMBER = new Date(2026, 10, 14);
const PROJECT = { starts_on: "2026-11-02", ends_on: "2026-11-06" };

describe("schedule model", () => {
  it("should_cover_whole_weeks_around_the_month_starting_on_the_locale_week_start", () => {
    const monday = monthDays(NOVEMBER, MONDAY);
    const sunday = monthDays(NOVEMBER, SUNDAY);

    expect([monday[0]?.getDate(), monday.at(-1)?.getDate(), monday.length]).toEqual([26, 6, 42]);
    expect([sunday[0]?.getDate(), sunday.at(-1)?.getDate(), sunday.length]).toEqual([1, 5, 35]);
  });

  it("should_keep_the_duration_when_a_range_is_moved", () => {
    expect(moved(PROJECT, RANGE, 3)).toEqual({ starts_on: "2026-11-05", ends_on: "2026-11-09" });
  });

  it("should_move_only_the_start_when_the_record_has_no_end_yet", () => {
    expect(moved({ starts_on: "2026-11-02", ends_on: null }, RANGE, -1)).toEqual({
      starts_on: "2026-11-01",
    });
  });

  it("should_keep_the_time_of_day_when_a_datetime_moves", () => {
    const at = field("due_at", "datetime");
    const start = new Date(2026, 10, 2, 9, 30).toISOString();

    const next = moved({ due_at: start }, { start: at, end: undefined }, 1)["due_at"];

    expect(new Date(String(next)).getHours()).toBe(9);
    expect(new Date(String(next)).getDate()).toBe(3);
  });

  it("should_refuse_to_resize_an_end_before_the_start", () => {
    expect(resized(PROJECT, RANGE, "end", -10)).toEqual({});
    expect(resized(PROJECT, RANGE, "end", 2)).toEqual({ ends_on: "2026-11-08" });
    expect(resized(PROJECT, RANGE, "start", 1)).toEqual({ starts_on: "2026-11-03" });
  });

  it("should_treat_a_reversed_range_as_a_single_day", () => {
    const span = spanOf({ starts_on: "2026-11-05", ends_on: "2026-11-01" }, RANGE);

    expect(span?.to.getTime()).toBe(span?.from.getTime());
  });

  it("should_ask_only_for_records_that_overlap_the_window", () => {
    const query = windowQuery(
      {
        filters: [{ field: "status", op: "eq", value: "active" }],
        sort: [],
        page: { kind: "offset", page: 3, perPage: 50 },
      },
      RANGE,
      { from: new Date(2026, 9, 26), to: new Date(2026, 11, 6) },
    );

    expect(query.filters).toEqual([
      { field: "status", op: "eq", value: "active" },
      { field: "starts_on", op: "lte", value: "2026-12-06" },
      { field: "ends_on", op: "gte", value: "2026-10-26" },
    ]);
    expect(query.page).toEqual({ kind: "offset", page: 1, perPage: 50 });
  });

  it("should_load_the_window_from_its_first_day_on", () => {
    const query = windowQuery(
      {
        filters: [],
        sort: [{ field: "starts_on", dir: "desc" }],
        page: { kind: "cursor", first: 50 },
      },
      RANGE,
      { from: new Date(2026, 9, 26), to: new Date(2026, 11, 6) },
    );

    expect(query.sort).toEqual([{ field: "starts_on", dir: "asc" }]);
  });

  it("should_count_records_per_start_day_inside_the_window", () => {
    const request = dayCountsRequest(
      {
        filters: [{ field: "status", op: "eq", value: "active" }],
        sort: [],
        page: { kind: "cursor", first: 50 },
      },
      RANGE,
      { from: new Date(2026, 9, 26), to: new Date(2026, 11, 6) },
    );

    expect(request).toEqual({
      metric: { fn: "count" },
      groupBy: { field: "starts_on", bucket: "day" },
      filters: [
        { field: "status", op: "eq", value: "active" },
        { field: "starts_on", op: "gte", value: "2026-10-26" },
        { field: "starts_on", op: "lte", value: "2026-12-06" },
      ],
    });
  });

  it("should_key_day_counts_by_the_local_day_of_each_bucket", () => {
    const counts = dayCounts([
      { key: "2026-11-02", value: 4 },
      { key: "2026-11-03T00:00:00.000Z", value: 2 },
      { key: null, value: 9 },
    ]);

    expect([...counts]).toEqual([
      ["2026-11-02", 4],
      ["2026-11-03", 2],
    ]);
  });
});

describe("calendar day chips", () => {
  const rows = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
  const VISIBLE = 3;

  it("should_show_the_first_chips_of_a_day_whose_records_are_all_loaded", () => {
    expect(dayChips(rows, VISIBLE)).toEqual(rows.slice(0, VISIBLE));
  });

  it("should_show_the_loaded_chips_for_a_day_with_more_records_than_loaded", () => {
    expect(dayChips(rows, VISIBLE)).toEqual(rows.slice(0, VISIBLE));
  });
});
