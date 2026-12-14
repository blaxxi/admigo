import { describe, expect, it } from "vitest";
import {
  change,
  displayBucket,
  latestFilled,
  parsePeriod,
  periodLabel,
  periodSearch,
  rangeFilters,
  resolvePeriod,
  calendarWindow,
  seriesPoints,
  settledPoints,
  totalWithin,
} from "../../../src/shared/lib/period";
import type { PeriodChoice, PeriodDefaults } from "../../../src/shared/lib/period";

const WARSAW = "Europe/Warsaw";
const NEW_YORK = "America/New_York";
const NOW = new Date("2026-10-17T12:00:00Z");
const TODAY = "2026-10-17";

function choice(preset: Exclude<PeriodChoice["preset"], "custom">): PeriodChoice {
  return { preset, compare: "previous" };
}

function custom(from: string, to: string): PeriodChoice {
  return { preset: "custom", from, to, compare: "previous" };
}

const DEFAULTS: PeriodDefaults = {
  preset: "30d",
  compare: "previous",
  presets: ["today", "7d", "30d", "90d", "month", "last_month", "year", "all", "custom"],
};

describe("calendar presets in the business time zone", () => {
  it("should_start_today_at_local_midnight_and_run_up_to_now", () => {
    const { current, open } = resolvePeriod(choice("today"), NOW, WARSAW);

    expect(current).toEqual({
      from: TODAY,
      to: TODAY,
      start: "2026-10-16T22:00:00.000Z",
      end: NOW.toISOString(),
      days: 1,
    });
    expect(open).toBe(true);
  });

  it("should_cover_the_whole_of_yesterday_and_close_at_midnight", () => {
    const { current, previous, open } = resolvePeriod(choice("yesterday"), NOW, WARSAW);

    expect(current).toMatchObject({
      from: "2026-10-16",
      to: "2026-10-16",
      start: "2026-10-15T22:00:00.000Z",
      end: "2026-10-16T22:00:00.000Z",
    });
    expect(previous).toMatchObject({ from: "2026-10-15", to: "2026-10-15" });
    expect(open).toBe(false);
  });

  it("should_compare_today_so_far_with_the_same_hours_of_yesterday", () => {
    const { previous } = resolvePeriod(choice("today"), NOW, WARSAW);

    expect(previous).toMatchObject({
      start: "2026-10-15T22:00:00.000Z",
      end: "2026-10-16T12:00:00.000Z",
    });
  });

  it("should_compare_the_running_month_with_the_same_elapsed_span_of_last_month", () => {
    const { current, previous } = resolvePeriod(choice("month"), NOW, WARSAW);

    expect(current).toMatchObject({ from: "2026-10-01", to: TODAY, days: 17 });
    expect(previous).toMatchObject({
      from: "2026-09-01",
      to: "2026-09-17",
      start: "2026-08-31T22:00:00.000Z",
      end: "2026-09-17T12:00:00.000Z",
    });
  });

  it("should_compare_last_month_with_the_whole_month_before", () => {
    const { current, previous } = resolvePeriod(choice("last_month"), NOW, WARSAW);

    expect(current).toMatchObject({ from: "2026-09-01", to: "2026-09-30", days: 30 });
    expect(previous).toMatchObject({ from: "2026-08-01", to: "2026-08-31", days: 31 });
  });

  it("should_stop_the_comparison_at_the_month_end_when_last_month_was_shorter", () => {
    const lastDay = new Date("2026-10-31T10:00:00Z");

    const { previous } = resolvePeriod(choice("month"), lastDay, WARSAW);

    expect(previous).toMatchObject({ from: "2026-09-01", to: "2026-09-30" });
    expect(previous?.end).toBe("2026-09-30T22:00:00.000Z");
  });

  it("should_compare_this_year_with_the_same_elapsed_span_of_last_year", () => {
    const { current, previous } = resolvePeriod(choice("year"), NOW, WARSAW);

    expect(current).toMatchObject({ from: "2026-01-01", to: TODAY });
    expect(previous).toMatchObject({ from: "2025-01-01", to: "2025-10-17" });
  });

  it("should_compare_a_rolling_range_with_the_equally_long_span_right_before_it", () => {
    const { current, previous } = resolvePeriod(choice("7d"), NOW, WARSAW);

    expect(current).toMatchObject({ from: "2026-10-11", to: TODAY, days: 7 });
    expect(previous).toMatchObject({ from: "2026-10-04", to: "2026-10-10", days: 7 });
    expect(previous?.end).toBe("2026-10-10T12:00:00.000Z");
  });

  it("should_compare_a_closed_custom_range_with_the_whole_days_before_it", () => {
    const { current, previous, open } = resolvePeriod(
      custom("2026-09-01", "2026-09-10"),
      NOW,
      WARSAW,
    );

    expect(current).toMatchObject({ from: "2026-09-01", to: "2026-09-10", days: 10 });
    expect(previous).toMatchObject({
      from: "2026-08-22",
      to: "2026-08-31",
      end: current.start,
    });
    expect(open).toBe(false);
  });

  it("should_compare_with_the_same_dates_a_year_earlier_when_asked", () => {
    const { previous } = resolvePeriod({ ...choice("month"), compare: "year" }, NOW, WARSAW);

    expect(previous).toMatchObject({ from: "2025-10-01", to: "2025-10-17" });
  });

  it("should_leave_out_the_comparison_when_none_is_asked", () => {
    expect(resolvePeriod({ ...choice("30d"), compare: "none" }, NOW, WARSAW).previous).toBe(
      undefined,
    );
  });

  it("should_run_all_time_without_a_start_or_a_comparison", () => {
    const { current, previous, compare } = resolvePeriod(choice("all"), NOW, WARSAW);

    expect(current).toMatchObject({ from: null, start: null, days: null, to: TODAY });
    expect(previous).toBe(undefined);
    expect(compare).toBe("none");
  });

  it("should_cut_a_custom_range_that_reaches_into_the_future_at_now", () => {
    const { current, open } = resolvePeriod(custom("2026-10-10", "2026-12-31"), NOW, WARSAW);

    expect(current).toMatchObject({ from: "2026-10-10", to: TODAY, end: NOW.toISOString() });
    expect(open).toBe(true);
  });

  it("should_swap_a_custom_range_given_backwards", () => {
    const { current } = resolvePeriod(custom("2026-09-10", "2026-09-01"), NOW, WARSAW);

    expect(current).toMatchObject({ from: "2026-09-01", to: "2026-09-10" });
  });

  it("should_read_the_day_in_the_business_zone_not_in_utc", () => {
    const lateEvening = new Date("2026-10-17T23:30:00Z");

    expect(resolvePeriod(choice("today"), lateEvening, WARSAW).current.from).toBe("2026-10-18");
    expect(resolvePeriod(choice("today"), lateEvening, NEW_YORK).current.from).toBe("2026-10-17");
  });
});

describe("this week", () => {
  it("should_start_the_week_on_monday_local_midnight_and_run_up_to_now", () => {
    const { current, open } = resolvePeriod(choice("week"), NOW, WARSAW);

    expect(current).toMatchObject({
      from: "2026-10-12",
      to: TODAY,
      start: "2026-10-11T22:00:00.000Z",
      end: NOW.toISOString(),
    });
    expect(open).toBe(true);
  });

  it("should_compare_the_running_week_with_the_same_elapsed_span_of_last_week", () => {
    const { previous } = resolvePeriod(choice("week"), NOW, WARSAW);

    expect(previous).toMatchObject({
      start: "2026-10-04T22:00:00.000Z",
      end: "2026-10-10T12:00:00.000Z",
    });
  });
});

describe("calendar windows", () => {
  it("should_cover_the_whole_week_even_when_it_is_still_running", () => {
    expect(calendarWindow("week", NOW, WARSAW)).toEqual({
      from: "2026-10-12",
      to: "2026-10-18",
      start: "2026-10-11T22:00:00.000Z",
      end: "2026-10-18T22:00:00.000Z",
      days: 7,
    });
  });

  it("should_cover_the_whole_day_month_and_year", () => {
    expect(calendarWindow("today", NOW, WARSAW)).toMatchObject({
      start: "2026-10-16T22:00:00.000Z",
      end: "2026-10-17T22:00:00.000Z",
    });
    expect(calendarWindow("month", NOW, WARSAW)).toMatchObject({
      from: "2026-10-01",
      to: "2026-10-31",
    });
    expect(calendarWindow("year", NOW, WARSAW)).toMatchObject({
      from: "2026-01-01",
      to: "2026-12-31",
    });
  });

  it("should_keep_closed_presets_as_they_are", () => {
    expect(calendarWindow("last_month", NOW, WARSAW)).toMatchObject({
      from: "2026-09-01",
      to: "2026-09-30",
      end: "2026-09-30T22:00:00.000Z",
    });
  });

  it("should_cover_a_custom_range_of_whole_days_without_stopping_at_now", () => {
    expect(calendarWindow({ from: "2026-10-20", to: "2026-10-22" }, NOW, WARSAW)).toMatchObject({
      start: "2026-10-19T22:00:00.000Z",
      end: "2026-10-22T22:00:00.000Z",
      days: 3,
    });
  });
});

describe("daylight saving and calendar edges", () => {
  it("should_keep_the_25_hour_day_whole_when_clocks_go_back", () => {
    const afterChange = new Date("2026-10-26T08:00:00Z");

    const { previous } = resolvePeriod(choice("yesterday"), afterChange, WARSAW);
    const { current } = resolvePeriod(choice("yesterday"), afterChange, WARSAW);

    expect(current).toMatchObject({
      from: "2026-10-25",
      start: "2026-10-24T22:00:00.000Z",
      end: "2026-10-25T23:00:00.000Z",
    });
    expect(previous).toMatchObject({ from: "2026-10-24", end: "2026-10-24T22:00:00.000Z" });
  });

  it("should_keep_week_boundaries_on_local_midnight_across_the_spring_change", () => {
    const afterSpring = new Date("2026-04-02T10:00:00Z");

    const { current, previous } = resolvePeriod(choice("7d"), afterSpring, WARSAW);

    expect(current.start).toBe("2026-03-26T23:00:00.000Z");
    expect(previous?.start).toBe("2026-03-19T23:00:00.000Z");
    expect(previous?.end).toBe("2026-03-26T11:00:00.000Z");
  });

  it("should_compare_a_leap_day_year_to_date_with_february_28_a_year_earlier", () => {
    const leapDay = new Date("2028-02-29T12:00:00Z");

    const { previous } = resolvePeriod({ ...choice("today"), compare: "year" }, leapDay, WARSAW);

    expect(previous).toMatchObject({ from: "2027-02-28", to: "2027-02-28" });
  });

  it("should_compare_march_so_far_with_the_whole_of_a_leap_february_at_most", () => {
    const marchEnd = new Date("2028-03-31T12:00:00Z");

    const { previous } = resolvePeriod(choice("month"), marchEnd, WARSAW);

    expect(previous).toMatchObject({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("period labels", () => {
  it("should_name_one_day_once_and_a_range_inside_one_month_compactly", () => {
    const { current, previous } = resolvePeriod(choice("month"), NOW, WARSAW);
    const today = resolvePeriod(choice("today"), NOW, WARSAW).current;

    expect(periodLabel(current, "en-GB", WARSAW)).toBe("1 – 17 Oct 2026");
    expect(previous === undefined ? "" : periodLabel(previous, "en-GB", WARSAW)).toBe(
      "1 – 17 Sept 2026",
    );
    expect(periodLabel(today, "en-US", WARSAW)).toBe("Oct 17, 2026");
  });

  it("should_return_nothing_for_all_time", () => {
    expect(periodLabel(resolvePeriod(choice("all"), NOW, WARSAW).current, "en", WARSAW)).toBe(
      undefined,
    );
  });
});

describe("range filters", () => {
  const datetime = { name: "paid_at", type: "datetime" } as const;
  const date = { name: "due_on", type: "date" } as const;

  it("should_bound_a_datetime_field_by_instants_and_leave_an_open_end_off", () => {
    const { current } = resolvePeriod(choice("month"), NOW, WARSAW);

    expect(rangeFilters(datetime, current, true)).toEqual([
      { field: "paid_at", op: "gte", value: "2026-09-30T22:00:00.000Z" },
    ]);
    expect(rangeFilters(datetime, current, false)).toEqual([
      { field: "paid_at", op: "gte", value: "2026-09-30T22:00:00.000Z" },
      { field: "paid_at", op: "lt", value: NOW.toISOString() },
    ]);
  });

  it("should_bound_a_date_field_by_calendar_days", () => {
    const { current } = resolvePeriod(choice("last_month"), NOW, WARSAW);

    expect(rangeFilters(date, current, false)).toEqual([
      { field: "due_on", op: "gte", value: "2026-09-01" },
      { field: "due_on", op: "lt", value: "2026-10-01" },
    ]);
  });

  it("should_send_no_filter_for_all_time", () => {
    expect(rangeFilters(datetime, resolvePeriod(choice("all"), NOW, WARSAW).current, true)).toEqual(
      [],
    );
  });
});

describe("period totals", () => {
  const buckets = [
    { key: "2026-10-04", value: 5 },
    { key: "2026-10-11", value: 2 },
    { key: TODAY, value: 3.5 },
    { key: "2026-10-18", value: 100 },
  ];

  it("should_sum_only_the_buckets_inside_the_window", () => {
    const { current, previous } = resolvePeriod(choice("7d"), NOW, WARSAW);

    expect(totalWithin(buckets, current)).toBe(5.5);
    expect(previous === undefined ? 0 : totalWithin(buckets, previous)).toBe(5);
  });

  it("should_skip_buckets_without_a_key", () => {
    const { current } = resolvePeriod(choice("7d"), NOW, WARSAW);

    expect(totalWithin([{ key: null, value: 9 }], current)).toBe(0);
  });

  it.each([
    [150, 100, 0.5],
    [50, 100, -0.5],
    [0, 0, 0],
    [12, 0, null],
  ])("should_report_change_from_%d_to_%d_as_%s", (current, previous, expected) => {
    expect(change(current, previous)).toBe(expected);
  });
});

describe("series points", () => {
  it.each([
    ["7d", "day"],
    ["month", "day"],
    ["90d", "week"],
    ["365d", "month"],
    ["all", "month"],
  ] as const)("should_bucket_%s_by_%s", (preset, bucket) => {
    expect(displayBucket(resolvePeriod(choice(preset), NOW, WARSAW).current)).toBe(bucket);
  });

  it("should_zero_fill_days_and_align_the_previous_window_by_position", () => {
    const windows = resolvePeriod(custom("2026-10-14", "2026-10-16"), NOW, WARSAW);
    const buckets = [
      { key: "2026-10-11", value: 4 },
      { key: "2026-10-14", value: 1 },
      { key: "2026-10-16", value: 2 },
    ];

    expect(seriesPoints(buckets, windows, "day")).toEqual([
      { key: "2026-10-14", current: 1, previous: 4 },
      { key: "2026-10-15", current: 0, previous: 0 },
      { key: "2026-10-16", current: 2, previous: 0 },
    ]);
  });

  it("should_fold_days_into_weeks_starting_on_monday", () => {
    const windows = resolvePeriod(custom("2026-10-05", "2026-10-18"), NOW, WARSAW);
    const buckets = [
      { key: "2026-10-05", value: 1 },
      { key: "2026-10-11", value: 2 },
      { key: "2026-10-12", value: 4 },
    ];

    expect(
      seriesPoints(buckets, windows, "week").map(({ key, current }) => [key, current]),
    ).toEqual([
      ["2026-10-05", 3],
      ["2026-10-12", 4],
    ]);
  });

  it("should_start_all_time_at_the_first_bucket_and_count_months", () => {
    const windows = resolvePeriod(choice("all"), NOW, WARSAW);
    const buckets = [
      { key: "2026-08-01", value: 2 },
      { key: "2026-10-01", value: 5 },
    ];

    expect(seriesPoints(buckets, windows, "month", "month")).toEqual([
      { key: "2026-08-01", current: 2, previous: 0 },
      { key: "2026-09-01", current: 0, previous: 0 },
      { key: "2026-10-01", current: 5, previous: 0 },
    ]);
  });
});

describe("period in the url", () => {
  it("should_use_the_default_preset_when_the_search_has_no_period", () => {
    expect(parsePeriod({}, DEFAULTS)).toEqual({ preset: "30d", compare: "previous" });
  });

  it.each([
    [choice("month")],
    [{ ...choice("last_month"), compare: "year" } as const],
    [{ ...choice("7d"), compare: "none" } as const],
    [custom("2026-10-01", "2026-10-31")],
  ])("should_round_trip_%#", (period) => {
    expect(parsePeriod(periodSearch(period, DEFAULTS), DEFAULTS)).toEqual(period);
  });

  it("should_leave_the_defaults_out_of_the_url", () => {
    expect(periodSearch(choice("30d"), DEFAULTS)).toEqual({});
  });

  it.each([
    [{ period: "90d" }, choice("90d")],
    [
      { period: "7d", compare: "0" },
      { ...choice("7d"), compare: "none" },
    ],
    [{ from: "2026-10-01", to: "2026-10-31" }, custom("2026-10-01", "2026-10-31")],
  ] as const)("should_keep_old_links_working_%#", (search, expected) => {
    expect(parsePeriod(search, DEFAULTS)).toEqual(expected);
  });

  it.each([
    [{ period: "12d" }],
    [{ period: "365d" }],
    [{ from: "yesterday", to: "2026-10-01" }],
    [{ compare: "sideways" }],
  ])("should_fall_back_to_the_defaults_when_the_search_is_malformed_%#", (search) => {
    expect(parsePeriod(search, DEFAULTS)).toEqual({ preset: "30d", compare: "previous" });
  });

  it("should_ignore_a_custom_range_when_the_dashboard_offers_none", () => {
    const restricted: PeriodDefaults = { ...DEFAULTS, presets: ["7d", "30d", "90d"] };

    expect(parsePeriod({ from: "2026-10-01", to: "2026-10-31" }, restricted)).toEqual(
      choice("30d"),
    );
  });
});

describe("latest filled point", () => {
  const point = (key: string, current: number) => ({ key, current, previous: 0 });

  it("should_pick_the_last_point_when_it_has_data", () => {
    expect(latestFilled([point("a", 2), point("b", 3)])).toBe(1);
  });

  it("should_step_back_to_the_last_point_with_data_when_the_current_bucket_is_empty", () => {
    expect(latestFilled([point("a", 2), point("b", 5), point("c", 0)])).toBe(1);
  });

  it("should_keep_the_last_point_when_no_point_has_data", () => {
    expect(latestFilled([point("a", 0), point("b", 0)])).toBe(1);
  });

  it("should_return_minus_one_when_there_are_no_points", () => {
    expect(latestFilled([])).toBe(-1);
  });
});

describe("settled points", () => {
  it("should_leave_out_the_day_that_is_still_running", () => {
    const points = [
      { key: "2026-10-15", current: 4, previous: 3 },
      { key: "2026-10-16", current: 5, previous: 2 },
      { key: TODAY, current: 0, previous: 6 },
    ];

    expect(settledPoints(points, TODAY).map((point) => point.key)).toEqual([
      "2026-10-15",
      "2026-10-16",
    ]);
  });

  it("should_keep_a_window_that_ended_before_today", () => {
    const points = [
      { key: "2026-09-29", current: 4, previous: 3 },
      { key: "2026-09-30", current: 5, previous: 2 },
    ];

    expect(settledPoints(points, TODAY)).toEqual(points);
  });
});
