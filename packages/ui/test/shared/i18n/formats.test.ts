import { describe, expect, it } from "vitest";
import { createFormatters } from "../../../src/shared/i18n/formatters";
import type { FormatSetting } from "../../../src/shared/i18n/formatters";

const EUROPEAN: FormatSetting = {
  locale: "fr-FR",
  date: "dd.MM.yyyy",
  dateTime: "dd.MM.yyyy HH:mm",
  hour12: false,
};
const US: FormatSetting = {
  locale: "en-US",
  date: "MM/dd/yyyy",
  dateTime: "MM/dd/yyyy h:mm a",
  hour12: true,
};
const ISO: FormatSetting = { date: "yyyy-MM-dd", dateTime: "yyyy-MM-dd HH:mm", hour12: false };
const DAY = "2026-03-05";
const INSTANT = "2026-03-05T14:30:00Z";
const TOKENS = { day: "dd", month: "mm", monthName: "mmm", year: "yyyy" };

function formatters(format: FormatSetting | undefined, browser = ["en-US"]) {
  return createFormatters({
    locale: "en",
    currency: "EUR",
    browser,
    ...(format === undefined
      ? {}
      : { format: format === "browser" ? format : { timeZone: "UTC", ...format } }),
  });
}

function spaced(text: string): string {
  return text.replace(/[\u202f\u00a0]/gu, " ");
}

describe("fixed number and date formats", () => {
  it("should_write_european_numbers_money_and_days_when_the_european_preset_is_set", () => {
    const format = formatters(EUROPEAN);
    expect(spaced(format.number(1234.56))).toBe("1 234,56");
    expect(spaced(format.money(1234.56))).toBe("1 234,56 €");
    expect(spaced(format.percent(0.5))).toBe("50,0 %");
    expect(format.date(DAY)).toBe("05.03.2026");
    expect(format.dateTime(INSTANT)).toBe("05.03.2026 14:30");
    expect(format.listDate(DAY)).toBe("05.03.2026");
    expect(format.listDateTime(INSTANT)).toBe("05.03.2026 14:30");
  });

  it("should_space_groups_with_a_no_break_space_when_the_european_preset_is_set", () => {
    const format = formatters(EUROPEAN);

    expect(format.number(41995)).toBe("41\u00a0995");
    expect(format.number(41995.5, 2)).toBe("41\u00a0995,50");
    expect(format.money(41995)).toBe("41\u00a0995,00\u00a0\u20ac");
    expect(format.moneyIn(41995, "USD")).toBe("41\u00a0995,00\u00a0$US");
    expect(format.moneyParts(41995, "USD")).toEqual({
      whole: "41\u00a0995",
      fraction: ",00",
      suffix: "\u00a0$US",
    });
    expect(format.percent(12.345)).toBe("1\u00a0234,5\u00a0%");
  });

  it("should_keep_words_in_the_interface_language_when_the_format_is_fixed", () => {
    const format = formatters(EUROPEAN);
    expect(format.fullDate(DAY)).toContain("March");
    expect(format.period(DAY, "month")).toContain("Mar");
  });

  it("should_type_and_read_days_in_the_fixed_pattern_with_monday_first_and_a_24_hour_clock", () => {
    const { entry } = formatters(EUROPEAN);
    expect(entry.placeholder(TOKENS)).toBe("dd.mm.yyyy");
    expect(entry.formatDay(DAY)).toBe("05.03.2026");
    expect(entry.parseDay("05.03.2026")).toBe(DAY);
    expect(entry.weekStartsOn).toBe(1);
    expect(entry.hourCycle).toBe(24);
    expect(entry.formatTime("14:30")).toBe("14:30");
  });

  it("should_write_us_formats_with_a_12_hour_clock_when_the_us_preset_is_set", () => {
    const format = formatters(US, ["de-DE"]);
    expect(format.number(1234.56)).toBe("1,234.56");
    expect(format.date(DAY)).toBe("03/05/2026");
    expect(format.dateTime(INSTANT)).toBe("03/05/2026 2:30 PM");
    expect(format.entry.parseDay("03/05/2026")).toBe(DAY);
    expect(format.entry.hourCycle).toBe(12);
    expect(format.entry.weekStartsOn).toBe(0);
  });

  it("should_write_iso_days_when_the_iso_preset_is_set", () => {
    const format = formatters(ISO);
    expect(format.date(DAY)).toBe(DAY);
    expect(format.dateTime(INSTANT)).toBe("2026-03-05 14:30");
    expect(format.entry.parseDay("2026-03-05")).toBe(DAY);
    expect(format.entry.placeholder(TOKENS)).toBe("yyyy-mm-dd");
  });

  it("should_drop_digit_grouping_when_asked", () => {
    const format = formatters({ ...EUROPEAN, numberGrouping: false });
    expect(format.number(1234.56)).toBe("1234,56");
  });

  it("should_use_the_currency_and_display_the_format_names", () => {
    const format = formatters({ ...EUROPEAN, currency: "PLN", currencyDisplay: "code" });
    expect(spaced(format.money(1234.56))).toBe("1 234,56 PLN");
  });

  it("should_follow_the_browser_when_the_format_is_browser", () => {
    const browser = formatters("browser", ["en-US"]);
    const unset = formatters(undefined, ["en-US"]);
    expect(browser.date(DAY)).toBe(unset.date(DAY));
    expect(browser.number(1234.56)).toBe("1,234.56");
    expect(browser.date(DAY)).toBe("Mar 5, 2026");
  });
});

describe("business time zone", () => {
  const BROWSER_ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;

  it("should_show_every_instant_in_the_zone_set_in_the_format", () => {
    const format = formatters({ ...ISO, timeZone: "Europe/Warsaw" });

    expect(format.timeZone).toBe("Europe/Warsaw");
    expect(format.dateTime(INSTANT)).toBe("2026-03-05 15:30");
    expect(format.entry.today(new Date("2026-03-05T23:30:00Z"))).toBe("2026-03-06");
  });

  it("should_follow_the_browser_zone_when_the_format_names_none", () => {
    expect(formatters("browser").timeZone).toBe(BROWSER_ZONE);
    expect(formatters(undefined).timeZone).toBe(BROWSER_ZONE);
  });
});
