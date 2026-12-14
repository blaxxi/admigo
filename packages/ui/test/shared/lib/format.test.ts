import { describe, expect, it } from "vitest";
import {
  dateFormatter,
  fullDateFormatter,
  listDateFormatter,
  periodFormatter,
  relativeDateFormatter,
} from "../../../src/shared/lib/format/date";
import { languageName, timeZoneName } from "../../../src/shared/lib/format/language";
import { moneyFormatter, moneyParts } from "../../../src/shared/lib/format/money";
import { numberFormat } from "../../../src/shared/lib/format/number-format";
import {
  durationFormatter,
  fractionDigits,
  numberFormatter,
  percentFormatter,
} from "../../../src/shared/lib/format/number";

const LANGUAGE = "en-US";
const AMOUNT = 1234.5;
const NOW = new Date("2026-11-11T12:00:00Z");
const FIVE_MINUTES_AGO = new Date("2026-11-11T11:55:00Z");
const DATE_ONLY = "2026-11-01";
const GARBAGE = "not a date";
const DECIMAL_TEXT = "12345678901234567.25";

describe("formatters", () => {
  it.each([
    ["en-GB", "British English"],
    ["pt-PT", "European Portuguese"],
    ["de", "German"],
  ])("should_name_the_language_%s_as_%s", (code, name) => {
    expect(languageName(LANGUAGE)(code)).toBe(name);
  });

  it("should_keep_text_that_is_not_a_language_code", () => {
    expect(languageName(LANGUAGE)("not a locale")).toBe("not a locale");
  });

  it("should_name_a_time_zone_by_its_city_and_its_generic_name", () => {
    expect(timeZoneName(LANGUAGE)("America/Chicago")).toBe("Chicago (Central Time)");
    expect(timeZoneName(LANGUAGE)("America/Los_Angeles")).toBe("Los Angeles (Pacific Time)");
  });

  it("should_keep_an_unknown_time_zone_as_it_is", () => {
    expect(timeZoneName(LANGUAGE)("Mars/Olympus")).toBe("Mars/Olympus");
  });

  it.each([
    ["month", "October 2026"],
    ["year", "2026"],
    ["week", "Oct 5, 2026"],
    ["day", "Oct 5, 2026"],
  ] as const)("should_format_a_%s_period_as_%s", (unit, expected) => {
    const period = periodFormatter(LANGUAGE);

    expect(period(unit === "week" || unit === "day" ? "2026-10-05" : "2026-10-01", unit)).toBe(
      expected,
    );
  });

  it("should_format_money_with_currency_when_locale_currency_is_eur", () => {
    const money = moneyFormatter(LANGUAGE, "EUR");

    expect(money(AMOUNT)).toBe("€1,234.50");
  });

  it("should_group_digits_when_formatting_number", () => {
    const number = numberFormatter(LANGUAGE);

    expect(number(AMOUNT)).toBe("1,234.5");
  });

  it("should_format_relative_date_when_value_is_recent", () => {
    const relative = relativeDateFormatter(LANGUAGE);

    expect(relative(FIVE_MINUTES_AGO, NOW)).toBe("5 minutes ago");
  });

  it.each([
    ["2026-11-04T12:00:00Z", "7 days ago"],
    ["2026-10-11T12:00:00Z", "1 month ago"],
    ["2026-11-11T09:00:00Z", "3 hours ago"],
    ["2026-11-12T12:00:00Z", "in 1 day"],
  ])("should_count_whole_units_when_a_relative_date_is_strict_%s", (value, expected) => {
    const relative = relativeDateFormatter(LANGUAGE);

    expect(relative(value, NOW, { style: "strict" })).toBe(expected);
  });

  it.each([
    ["2026-11-05T12:00:00Z", "6 days"],
    ["2026-11-11T11:00:00Z", "1 hour"],
    ["2026-11-12T12:00:00Z", "1 day"],
  ])("should_count_whole_units_without_a_suffix_%s", (value, expected) => {
    const relative = relativeDateFormatter(LANGUAGE);

    expect(relative(value, NOW, { suffix: false })).toBe(expected);
  });

  it("should_keep_calendar_day_when_date_has_no_time", () => {
    const date = dateFormatter(LANGUAGE, { time: false });

    expect(date(DATE_ONLY)).toBe("Nov 1, 2026");
  });

  it("should_show_time_when_formatting_datetime", () => {
    const dateTime = dateFormatter(LANGUAGE, { time: true, timeZone: "UTC" });

    expect(dateTime(NOW.toISOString())).toBe("Nov 11, 2026, 12:00 PM");
  });

  it("should_leave_out_the_time_when_a_datetime_value_carries_only_a_day", () => {
    const dateTime = dateFormatter(LANGUAGE, { time: true, timeZone: "America/New_York" });
    const list = listDateFormatter(LANGUAGE, { time: true, timeZone: "America/New_York" });

    expect(dateTime(DATE_ONLY)).toBe("Nov 1, 2026");
    expect(list(DATE_ONLY, NOW)).toBe("Nov 1");
  });

  it.each(["2026-11-01T00:00:00Z", "2026-11-01T00:00:00.000+00:00"])(
    "should_keep_the_time_when_%s_is_a_moment_at_midnight",
    (value) => {
      const dateTime = dateFormatter(LANGUAGE, { time: true, timeZone: "UTC" });
      const list = listDateFormatter(LANGUAGE, { time: true, timeZone: "UTC" });

      expect(dateTime(value)).toBe("Nov 1, 2026, 12:00 AM");
      expect(list(value, NOW)).toBe("Nov 1, 12:00 AM");
    },
  );

  it.each(["2026-11-01T00:00:00Z", "2026-11-01T00:00:00.000+00:00"])(
    "should_keep_the_calendar_day_when_%s_belongs_to_a_date_field",
    (value) => {
      const date = dateFormatter(LANGUAGE, { time: false, timeZone: "America/New_York" });

      expect(date(value)).toBe("Nov 1, 2026");
    },
  );

  it.each([
    ["MMM d, yyyy, h:mm a 'UTC'", "Nov 1, 2026, 9:30:15 AM UTC"],
    ["dd.MM.yyyy HH:mm", "01.11.2026 09:30:15"],
    ["dd.MM.yyyy HH:mm:ss", "01.11.2026 09:30:15"],
    ["dd.MM.yyyy", "01.11.2026"],
    ["'at' HH 'mm'", "at 09 mm"],
  ])("should_add_seconds_to_the_fixed_pattern_%s_when_asked", (pattern, expected) => {
    const options = { time: true, timeZone: "UTC", pattern };
    const dateTime = dateFormatter(LANGUAGE, options);
    const list = listDateFormatter(LANGUAGE, options);
    const value = "2026-11-01T09:30:15Z";

    expect(dateTime(value, { seconds: true })).toBe(expected);
    expect(list(value, NOW, { seconds: true })).toBe(expected);
  });

  it("should_keep_a_fixed_pattern_as_written_without_seconds", () => {
    const dateTime = dateFormatter(LANGUAGE, {
      time: true,
      timeZone: "UTC",
      pattern: "dd.MM.yyyy HH:mm",
    });

    expect(dateTime("2026-11-01T09:30:15Z")).toBe("01.11.2026 09:30");
  });

  it("should_keep_the_time_when_a_datetime_is_not_at_midnight", () => {
    const dateTime = dateFormatter(LANGUAGE, { time: true, timeZone: "UTC" });

    expect(dateTime("2026-11-01T09:30:00Z")).toBe("Nov 1, 2026, 9:30 AM");
  });

  it("should_return_raw_value_when_date_is_invalid", () => {
    const date = dateFormatter(LANGUAGE, { time: false });
    const relative = relativeDateFormatter(LANGUAGE);

    expect(date(GARBAGE)).toBe(GARBAGE);
    expect(relative(GARBAGE, NOW)).toBe(GARBAGE);
    expect(date(Number.NaN)).toBe("");
  });

  it("should_format_decimal_text_exactly_when_money_arrives_as_string", () => {
    const money = moneyFormatter(LANGUAGE, "USD");

    expect(money(DECIMAL_TEXT)).toBe("$12,345,678,901,234,567.25");
    expect(money("12.30")).toBe("$12.30");
  });
});

describe("list dates", () => {
  const RELATIVE_WORDS = /today|yesterday|ago|mon|tue|wed|thu|fri|sat|sun/i;

  it.each([
    { value: "2026-11-11", expected: "Nov 11" },
    { value: "2026-11-10", expected: "Nov 10" },
    { value: "2026-11-07", expected: "Nov 7" },
    { value: "2025-11-03", expected: "Nov 3, 2025" },
  ])("should_show_an_absolute_short_date_whatever_the_age ($value)", ({ value, expected }) => {
    const listDate = listDateFormatter(LANGUAGE, { time: false });

    const text = listDate(value, NOW);

    expect(text).toBe(expected);
    expect(text).not.toMatch(RELATIVE_WORDS);
  });

  it.each([
    { value: new Date("2026-11-11T09:00:00Z"), expected: "Nov 11, 9:00 AM" },
    { value: new Date("2026-11-12T14:32:00Z"), expected: "Nov 12, 2:32 PM" },
    { value: new Date("2025-03-01T14:32:00Z"), expected: "Mar 1, 2025, 2:32 PM" },
  ])("should_show_date_and_time_when_value_is_datetime ($expected)", ({ value, expected }) => {
    const listDate = listDateFormatter(LANGUAGE, { time: true, timeZone: "UTC" });

    expect(listDate(value, NOW)).toBe(expected);
  });

  it("should_use_the_24_hour_clock_when_the_locale_does", () => {
    const listDate = listDateFormatter("en-GB", { time: true, timeZone: "UTC" });

    expect(listDate(new Date("2026-11-12T14:32:00Z"), NOW)).toBe("12 Nov, 14:32");
  });

  it("should_return_raw_value_when_list_date_is_invalid", () => {
    const listDate = listDateFormatter(LANGUAGE, { time: false });

    expect(listDate(GARBAGE, NOW)).toBe(GARBAGE);
  });

  it("should_spell_weekday_month_and_year_when_formatting_full_date", () => {
    const fullDate = fullDateFormatter(LANGUAGE, { time: false });

    expect(fullDate(DATE_ONLY)).toBe("Sunday, November 1, 2026");
  });

  it("should_spell_seconds_and_offset_when_formatting_full_datetime", () => {
    const fullDate = fullDateFormatter(LANGUAGE, { time: true, timeZone: "UTC" });

    const text = fullDate(new Date("2026-11-12T03:14:07Z"));

    expect(text).toBe("Thursday, November 12, 2026 at 3:14:07 AM UTC");
  });
});

describe("explicit date time zones", () => {
  it.each([
    { timeZone: "UTC", expected: "Jul 1, 2026, 12:30 AM" },
    { timeZone: "Europe/Lisbon", expected: "Jul 1, 2026, 1:30 AM" },
    { timeZone: "America/Los_Angeles", expected: "Jun 30, 2026, 5:30 PM" },
  ])("should_convert_an_instant_to_the_requested_zone ($timeZone)", ({ timeZone, expected }) => {
    expect(dateFormatter(LANGUAGE, { time: true, timeZone })("2026-07-01T00:30:00Z")).toBe(
      expected,
    );
  });

  it.each([dateFormatter, listDateFormatter, fullDateFormatter])(
    "should_preserve_a_calendar_date_in_every_zone (%s)",
    (formatter) => {
      for (const timeZone of ["UTC", "Europe/Lisbon", "America/Los_Angeles"]) {
        const format = formatter("en-GB", { time: false, timeZone });
        expect(format(DATE_ONLY)).toMatch(/1 Nov/);
      }
    },
  );

  it("should_compare_years_in_the_requested_zone", () => {
    const listDate = listDateFormatter(LANGUAGE, { time: true, timeZone: "America/Los_Angeles" });
    const now = new Date("2027-01-01T01:00:00Z");

    expect(listDate("2026-12-31T23:00:00Z", now)).toBe("Dec 31, 3:00 PM");
    expect(listDate("2027-01-01T09:00:00Z", now)).toBe("Jan 1, 2027, 1:00 AM");
  });
});

describe("money", () => {
  it("should_write_a_true_minus_when_amount_is_negative", () => {
    const money = moneyFormatter(LANGUAGE, "USD");

    expect(money(-12)).toBe("\u2212$12.00");
    expect(money("-12.5")).toBe("\u2212$12.50");
  });

  it("should_split_whole_and_cents_when_dimming_cents", () => {
    expect(moneyParts(LANGUAGE, "USD", 221939)).toEqual({
      whole: "$221,939",
      fraction: ".00",
      suffix: "",
    });
    expect(moneyParts(LANGUAGE, "USD", -3.5)).toEqual({
      whole: "\u2212$3",
      fraction: ".50",
      suffix: "",
    });
    expect(moneyParts(LANGUAGE, "JPY", 1200)).toEqual({
      whole: "\u00a51,200",
      fraction: "",
      suffix: "",
    });
  });

  it("should_keep_the_locale_part_order_when_the_currency_follows_the_amount", () => {
    const shown = (language: string, value: number) => {
      const parts = moneyParts(language, "USD", value);
      return {
        text: `${parts.whole}${parts.fraction}${parts.suffix}`,
        fraction: parts.fraction,
      };
    };

    for (const [language, value] of [
      ["en-US", 41995],
      ["fr-FR", 41995],
      ["de-DE", -41995.5],
      ["nl-NL", -41995.5],
      ["de-CH", 41995],
    ] as const) {
      expect(shown(language, value).text).toBe(moneyFormatter(language, "USD")(value));
    }
    expect(shown("fr-FR", 41995).fraction).toBe(",00");
    expect(moneyParts("de-DE", "USD", 41995)).toEqual({
      whole: "41.995",
      fraction: ",00",
      suffix: "\u00a0$",
    });
  });
});

describe("numbers", () => {
  it("should_group_with_a_no_break_space_when_the_locale_groups_with_narrow_spaces", () => {
    const compact = numberFormat("fr-FR", { notation: "compact" });
    const kilograms = numberFormat("fr-FR", { style: "unit", unit: "kilogram" });

    expect(numberFormat("fr-FR").format(41995)).toBe("41\u00a0995");
    expect(numberFormat("en-US").format(41995)).toBe("41,995");
    expect(numberFormat("de-DE").format(41995)).toBe("41.995");
    expect(compact.format(41_995_000)).toBe("42\u00a0M");
    expect(kilograms.format(41995)).toBe("41\u00a0995\u202fkg");
    expect(
      numberFormat("fr-FR")
        .formatToParts(41995)
        .filter((part) => part.type === "group"),
    ).toEqual([{ type: "group", value: "\u00a0" }]);
  });

  it("should_format_a_range_with_visible_space_groups", () => {
    expect(numberFormat("en-US", { useGrouping: false }).formatRange(2011, 2013)).toBe("2011–2013");
    expect(numberFormat("fr-FR").formatRange(41995, 52000)).toBe("41\u00a0995–52\u00a0000");
  });

  it("should_write_a_true_minus_when_number_is_negative", () => {
    expect(numberFormatter(LANGUAGE)(-1200)).toBe("\u22121,200");
  });

  it("should_format_a_share_with_one_decimal", () => {
    expect(percentFormatter(LANGUAGE)(0.692)).toBe("69.2%");
  });

  it.each([
    { ms: 45_000, expected: "45s" },
    { ms: 3_600_000 * 3 + 60_000 * 20, expected: "3h 20m" },
    { ms: 86_400_000 * 2 + 3_600_000 * 5, expected: "2d 5h" },
    { ms: 0, expected: "0s" },
  ])("should_show_two_units_at_most_when_formatting_duration ($expected)", ({ ms, expected }) => {
    expect(durationFormatter(LANGUAGE)(ms)).toBe(expected);
  });
});

describe("decimal alignment", () => {
  it("should_take_the_most_fraction_digits_of_a_column", () => {
    expect(fractionDigits([20.66, 92, 57.2])).toBe(2);
  });

  it("should_use_no_fraction_digits_for_whole_numbers", () => {
    expect(fractionDigits([1, 2, null, "n/a"])).toBe(0);
  });

  it("should_cap_fraction_digits_at_three", () => {
    expect(fractionDigits([0.123456])).toBe(3);
  });

  it("should_have_no_digits_when_a_column_holds_no_numbers", () => {
    expect(fractionDigits([null, undefined])).toBeUndefined();
  });

  it("should_pad_a_number_to_the_given_fraction_digits", () => {
    const number = numberFormatter(LANGUAGE);

    expect([number(92, 2), number(57.2, 2), number(0.06, 3)]).toEqual(["92.00", "57.20", "0.060"]);
  });
});
