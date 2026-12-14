import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import {
  boundIssue,
  dateBounds,
  dateRanges,
  rangeIssue,
} from "../../../src/features/edit-record/model/date-ranges";

function field(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false };
}

function pairs(fields: readonly FieldDef[], configured?: readonly (readonly [string, string])[]) {
  return dateRanges(fields, configured).map(({ start, end }) => [start.name, end.name]);
}

describe("date ranges", () => {
  it("should_pair_start_and_end_fields_by_name", () => {
    expect(pairs([field("starts_at", "datetime"), field("ends_at", "datetime")])).toEqual([
      ["starts_at", "ends_at"],
    ]);
    expect(pairs([field("start_date", "date"), field("end_date", "date")])).toEqual([
      ["start_date", "end_date"],
    ]);
    expect(pairs([field("from", "date"), field("to", "date")])).toEqual([["from", "to"]]);
    expect(pairs([field("validFrom", "date"), field("validUntil", "date")])).toEqual([
      ["validFrom", "validUntil"],
    ]);
    expect(pairs([field("period_start", "date"), field("period_end", "date")])).toEqual([
      ["period_start", "period_end"],
    ]);
  });

  it("should_not_pair_fields_of_different_kinds_or_without_a_partner", () => {
    expect(pairs([field("starts_at", "datetime"), field("ends_at", "date")])).toEqual([]);
    expect(pairs([field("starts_at", "datetime"), field("placed_on", "date")])).toEqual([]);
    expect(pairs([field("start", "string"), field("end", "string")])).toEqual([]);
  });

  it("should_follow_configured_pairs_over_detection", () => {
    const fields = [
      field("starts_at", "datetime"),
      field("ends_at", "datetime"),
      field("opened", "date"),
      field("closed", "date"),
    ];

    expect(pairs(fields, [["opened", "closed"]])).toEqual([["opened", "closed"]]);
    expect(pairs(fields, [])).toEqual([]);
  });

  it("should_flag_an_end_before_its_start", () => {
    const [range] = dateRanges([field("start_date", "date"), field("end_date", "date")]);
    if (range === undefined) throw new Error("No range.");

    expect(rangeIssue(range, { start_date: "2026-03-09", end_date: "2026-03-07" })).toBe(true);
    expect(rangeIssue(range, { start_date: "2026-03-07", end_date: "2026-03-07" })).toBe(false);
    expect(rangeIssue(range, { start_date: "2026-03-07", end_date: null })).toBe(false);
  });

  it("should_compare_date_times_as_instants", () => {
    const [range] = dateRanges([field("starts_at", "datetime"), field("ends_at", "datetime")]);
    if (range === undefined) throw new Error("No range.");

    expect(
      rangeIssue(range, {
        starts_at: "2026-03-07T10:00:00+02:00",
        ends_at: "2026-03-07T09:00:00Z",
      }),
    ).toBe(false);
    expect(
      rangeIssue(range, { starts_at: "2026-03-07T10:00:00Z", ends_at: "2026-03-07T09:00:00Z" }),
    ).toBe(true);
  });

  it("should_flag_a_day_outside_the_field_bounds", () => {
    const due: FieldDef = {
      ...field("due_on", "date"),
      constraints: { formatMinimum: "2026-03-05", formatMaximum: "2026-03-20" },
    };

    expect(boundIssue(due, "2026-03-04")).toEqual({ side: "min", bound: "2026-03-05" });
    expect(boundIssue(due, "2026-03-21")).toEqual({ side: "max", bound: "2026-03-20" });
    expect(boundIssue(due, "2026-03-05")).toBeUndefined();
    expect(boundIssue(due, null)).toBeUndefined();
  });

  it("should_flag_a_day_outside_bounds_relative_to_today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 22, 9));
    const ends: FieldDef = {
      ...field("ends_on", "date"),
      constraints: { formatMinimum: "today+1d", formatMaximum: "today+1y" },
    };

    expect(dateBounds(ends)).toEqual({ min: "2026-11-23", max: "2027-11-22" });
    expect(boundIssue(ends, "2026-11-22")).toEqual({ side: "min", bound: "2026-11-23" });
    expect(boundIssue(ends, "2027-11-23")).toEqual({ side: "max", bound: "2027-11-22" });
    expect(boundIssue(ends, "2026-11-23")).toBeUndefined();
    vi.useRealTimers();
  });
});
