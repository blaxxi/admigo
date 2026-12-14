import { describe, expect, it } from "vitest";
import { integerTicks } from "../../../../src/shared/ui/bklit/charts/y-axis-ticks";
import { createFormatters } from "../../../../src/shared/i18n/formatters";
import type { FormatOptions } from "../../../../src/shared/i18n/formatters";
import { chartDates, readDate } from "../../../../src/shared/ui/chart/axis";

function dateFormat(format: FormatOptions = {}, locale = "en") {
  return createFormatters({ locale, currency: "USD", browser: ["en-US"], format }).dateFormat;
}

const LOCALE = dateFormat({ locale: "en-US" });
const DAYS = ["2026-10-19", "2026-10-20", "2026-10-21"];
const WEEKS = ["2026-10-05", "2026-10-12", "2026-10-19"];
const MONTHS = ["2026-08-01", "2026-09-01", "2026-10-01"];
const ACROSS_YEARS = ["2025-11-01", "2025-12-01", "2026-01-01"];

function dates(keys: readonly string[]): readonly Date[] {
  return keys.map((key) => readDate(key) ?? new Date(Number.NaN));
}

describe("chart axis dates", () => {
  it("should_label_hours_in_the_business_time_zone", () => {
    const hours = dates(["2026-11-18T23:00:00Z", "2026-11-19T00:00:00Z", "2026-11-19T01:00:00Z"]);

    const axis = chartDates(hours, LOCALE, "hour", "Europe/Warsaw");

    expect(axis.tick(hours[0]!)).toBe("12:00 AM");
    expect(axis.full(hours[2]!)).toBe("Nov 19, 2:00 AM");
  });

  it("should_label_day_instants_by_their_day_in_the_business_time_zone", () => {
    const days = dates(["2026-11-17T12:00:00Z", "2026-11-18T12:00:00Z"]);

    const axis = chartDates(days, LOCALE, "day", "Pacific/Kiritimati");

    expect(axis.tick(days[1]!)).toBe("Nov 19");
  });

  it("should_keep_a_plain_iso_day_on_that_day_in_the_business_time_zone", () => {
    const days = ["2026-10-19", "2026-10-20"].map((key) => readDate(key, "Pacific/Kiritimati")!);

    const axis = chartDates(days, LOCALE, "day", "Pacific/Kiritimati");

    expect(axis.tick(days[0]!)).toBe("Oct 19");
    expect(axis.full(days[1]!)).toBe("Tue, Oct 20, 2026");
  });

  it("should_read_a_plain_iso_day_as_that_local_day", () => {
    const date = readDate("2026-10-19");

    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(9);
    expect(date?.getDate()).toBe(19);
  });

  it("should_not_read_words_or_ids_as_dates", () => {
    expect(readDate("Cedar")).toBeUndefined();
    expect(readDate(42)).toBeUndefined();
    expect(readDate(null)).toBeUndefined();
  });

  it("should_label_hours_by_the_configured_clock", () => {
    const hours = dates(["2026-11-18T13:00:00Z", "2026-11-18T14:00:00Z"]);

    const axis = chartDates(hours, dateFormat({ hour12: false }), "hour", "UTC");

    expect(axis.tick(hours[0]!)).toBe("13:00");
  });

  it("should_infer_the_bucket_from_the_spacing_of_the_dates", () => {
    expect(chartDates(dates(DAYS), LOCALE).bucket).toBe("day");
    expect(chartDates(dates(WEEKS), LOCALE).bucket).toBe("week");
    expect(chartDates(dates(MONTHS), LOCALE).bucket).toBe("month");
  });

  it("should_format_day_ticks_as_month_and_day_and_the_tooltip_with_the_weekday", () => {
    const format = chartDates(dates(DAYS), LOCALE);
    const [first] = dates(DAYS);
    if (first === undefined) throw new Error("No date.");

    expect(format.tick(first)).toBe("Oct 19");
    expect(format.full(first)).toBe("Mon, Oct 19, 2026");
  });

  it("should_format_week_ticks_by_their_first_day_and_mark_the_tooltip_as_a_week", () => {
    const format = chartDates(dates(WEEKS), LOCALE);
    const [first] = dates(WEEKS);
    if (first === undefined) throw new Error("No date.");

    expect(format.tick(first)).toBe("Oct 5");
    expect(format.week).toBe(true);
    expect(format.full(first)).toBe("Oct 5, 2026");
  });

  it("should_format_month_ticks_as_the_month_and_add_the_year_when_the_range_crosses_one", () => {
    const within = chartDates(dates(MONTHS), LOCALE);
    const across = chartDates(dates(ACROSS_YEARS), LOCALE);
    const [august] = dates(MONTHS);
    const [november] = dates(ACROSS_YEARS);
    if (august === undefined || november === undefined) throw new Error("No date.");

    expect(within.tick(august)).toBe("Aug");
    expect(within.full(august)).toBe("August 2026");
    expect(across.tick(november)).toBe("Nov 2025");
  });

  it("should_follow_an_explicit_bucket_and_the_locale", () => {
    const format = chartDates(dates(DAYS), dateFormat({ locale: "de-DE" }, "de"), "month");

    expect(format.bucket).toBe("month");
    expect(format.tick(dates(DAYS)[0] ?? new Date())).toBe("Okt");
  });
});

describe("chart value ticks", () => {
  it("should_keep_only_whole_ticks_for_whole_counts", () => {
    expect(integerTicks([0, 0.5, 1, 1.5, 2, 2.5, 3], true)).toEqual([0, 1, 2, 3]);
  });

  it("should_keep_fractional_ticks_for_fractional_values", () => {
    expect(integerTicks([0, 0.5, 1], false)).toEqual([0, 0.5, 1]);
  });
});
