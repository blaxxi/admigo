import { describe, expect, it } from "vitest";
import {
  expandWithinSearch,
  foldWithin,
  foldWithinSearch,
  markWithin,
  withinFilters,
  withinOrigins,
} from "../../../src/shared/lib/within";
import { createTestAdmin } from "../../factories";

const WARSAW = "Europe/Warsaw";
const NOW = new Date("2026-10-17T12:00:00Z");
const PLACED = { name: "created_at", type: "datetime" } as const;
const DUE = { name: "due_on", type: "date" } as const;
const WEEK_START = "2026-10-11T22:00:00.000Z";
const NEXT_WEEK_START = "2026-10-18T22:00:00.000Z";

const orders = createTestAdmin([], {
  resources: { orders: { fields: { created_at: { filterOps: ["gte", "lt"] } } } },
}).resource("orders").def;

describe("within filters", () => {
  it("should_expand_this_week_into_two_bounds_at_business_zone_midnight", () => {
    expect(withinFilters(PLACED, "week", NOW, WARSAW)).toEqual([
      { field: "created_at", op: "gte", value: WEEK_START },
      { field: "created_at", op: "lt", value: NEXT_WEEK_START },
    ]);
  });

  it("should_bound_a_date_field_by_calendar_days", () => {
    expect(withinFilters(DUE, "month", NOW, WARSAW)).toEqual([
      { field: "due_on", op: "gte", value: "2026-10-01" },
      { field: "due_on", op: "lt", value: "2026-11-01" },
    ]);
  });

  it("should_expand_a_custom_range_to_whole_days", () => {
    expect(withinFilters(DUE, { from: "2026-10-03", to: "2026-10-05" }, NOW, WARSAW)).toEqual([
      { field: "due_on", op: "gte", value: "2026-10-03" },
      { field: "due_on", op: "lt", value: "2026-10-06" },
    ]);
  });

  it("should_send_nothing_for_an_unknown_or_malformed_value", () => {
    expect(withinFilters(DUE, "fortnight", NOW, WARSAW)).toEqual([]);
    expect(withinFilters(DUE, { from: "soon", to: "2026-10-05" }, NOW, WARSAW)).toEqual([]);
  });
});

describe("rolling within filters", () => {
  it("should_cover_the_last_seven_whole_days_through_today", () => {
    expect(withinFilters(DUE, "7d", NOW, WARSAW)).toEqual([
      { field: "due_on", op: "gte", value: "2026-10-11" },
      { field: "due_on", op: "lt", value: "2026-10-18" },
    ]);
  });

  it("should_fold_rolling_bounds_back_into_their_preset_later_the_same_day", () => {
    const filters = withinFilters(PLACED, "30d", NOW, WARSAW);
    const later = new Date(NOW.getTime() + 60 * 60 * 1000);

    expect(foldWithin(filters, orders, later, WARSAW)).toEqual([
      { field: "created_at", op: "within", value: "30d" },
    ]);
  });
});

describe("folding bounds back", () => {
  it("should_name_the_preset_two_bounds_match", () => {
    const filters = withinFilters(PLACED, "week", NOW, WARSAW);

    expect(foldWithin(filters, orders, NOW, WARSAW)).toEqual([
      { field: "created_at", op: "within", value: "week" },
    ]);
  });

  it("should_fold_day_aligned_bounds_into_a_custom_range", () => {
    const filters = withinFilters(PLACED, { from: "2026-10-03", to: "2026-10-05" }, NOW, WARSAW);

    expect(foldWithin(filters, orders, NOW, WARSAW)).toEqual([
      { field: "created_at", op: "within", value: { from: "2026-10-03", to: "2026-10-05" } },
    ]);
  });

  it("should_keep_bounds_that_are_not_whole_days", () => {
    const filters = [
      { field: "created_at", op: "gte" as const, value: "2026-10-03T10:00:00.000Z" },
      { field: "created_at", op: "lt" as const, value: NEXT_WEEK_START },
    ];

    expect(foldWithin(filters, orders, NOW, WARSAW)).toEqual(filters);
  });

  it("should_keep_a_single_bound_and_other_fields_in_place", () => {
    const filters = [
      { field: "status", op: "eq" as const, value: "paid" },
      { field: "created_at", op: "gte" as const, value: WEEK_START },
    ];

    expect(foldWithin(filters, orders, NOW, WARSAW)).toEqual(filters);
  });
});

describe("within in the url", () => {
  it("should_expand_a_named_preset_before_the_query_is_read", () => {
    const params = new URLSearchParams("f.created_at.within=week&s=-id");

    const expanded = expandWithinSearch(params, orders, NOW, WARSAW);

    expect([...expanded]).toEqual([
      ["s", "-id"],
      ["f.created_at.gte", WEEK_START],
      ["f.created_at.lt", NEXT_WEEK_START],
    ]);
  });

  it("should_write_matching_bounds_back_as_the_preset_name", () => {
    const params = new URLSearchParams([
      ["f.created_at.gte", WEEK_START],
      ["f.created_at.lt", NEXT_WEEK_START],
      ["s", "-id"],
    ]);

    expect(foldWithinSearch(params, orders, NOW, WARSAW).toString()).toBe(
      "s=-id&f.created_at.within=week",
    );
  });

  it("should_leave_custom_bounds_in_the_url_as_they_are", () => {
    const params = new URLSearchParams([
      ["f.created_at.gte", "2026-10-02T22:00:00.000Z"],
      ["f.created_at.lt", "2026-10-05T22:00:00.000Z"],
    ]);

    expect(foldWithinSearch(params, orders, NOW, WARSAW).toString()).toBe(params.toString());
  });

  it("should_honor_a_list_prefix", () => {
    const params = new URLSearchParams("sub.f.created_at.within=today");

    expect(
      [...expandWithinSearch(params, orders, NOW, WARSAW, "sub.")].map(([key]) => key),
    ).toEqual(["sub.f.created_at.gte", "sub.f.created_at.lt"]);
  });
});

describe("presets with the same bounds", () => {
  const LAST_DAY_OF_NOVEMBER = new Date("2026-11-30T12:00:00Z");

  it("should_fold_bounds_back_into_the_preset_that_made_them", () => {
    const bounds = withinFilters(PLACED, "month", LAST_DAY_OF_NOVEMBER, WARSAW);

    expect(withinFilters(PLACED, "30d", LAST_DAY_OF_NOVEMBER, WARSAW)).toEqual(bounds);
    expect(foldWithin(bounds, orders, LAST_DAY_OF_NOVEMBER, WARSAW)).toEqual([
      { field: "created_at", op: "within", value: "month" },
    ]);
  });

  it("should_write_the_picked_preset_to_the_url", () => {
    const bounds = withinFilters(PLACED, "month", LAST_DAY_OF_NOVEMBER, WARSAW);
    const params = new URLSearchParams(
      bounds.map((bound) => [`f.created_at.${bound.op}`, String(bound.value)]),
    );

    const folded = foldWithinSearch(
      params,
      orders,
      LAST_DAY_OF_NOVEMBER,
      WARSAW,
      "",
      withinOrigins(bounds),
    );

    expect(folded.toString()).toBe("f.created_at.within=month");
  });

  it("should_keep_the_url_preset_for_bounds_read_from_it", () => {
    const url = new URLSearchParams("f.created_at.within=month");
    const read = withinFilters(PLACED, "30d", LAST_DAY_OF_NOVEMBER, WARSAW).map((bound) => ({
      ...bound,
    }));

    markWithin(read, url, orders);

    expect(foldWithin(read, orders, LAST_DAY_OF_NOVEMBER, WARSAW)).toEqual([
      { field: "created_at", op: "within", value: "month" },
    ]);
  });
});
