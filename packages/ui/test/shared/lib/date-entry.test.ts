import { describe, expect, it } from "vitest";
import { dateEntry } from "../../../src/shared/lib/format/date-entry";

const NOW = new Date("2026-11-14T10:00:00Z");
const FRIDAY_AFTER = "2026-11-20";
const UTC = "UTC";
const BERLIN = "Europe/Berlin";
const NEW_YORK = "America/New_York";
const TOKENS = { day: "dd", month: "mm", monthName: "mmm", year: "yyyy" };

describe("date entry", () => {
  it("should_derive_the_typed_order_from_the_locale", () => {
    expect(dateEntry("de-DE", UTC).placeholder(TOKENS)).toBe("dd.mm.yyyy");
    expect(dateEntry("en-US", UTC).placeholder(TOKENS)).toBe("mm/dd/yyyy");
    expect(dateEntry("en-GB", UTC).placeholder(TOKENS)).toBe("dd/mm/yyyy");
  });

  it("should_format_a_calendar_day_in_the_locale_order", () => {
    expect(dateEntry("de-DE", UTC).formatDay("2026-03-07")).toBe("07.03.2026");
    expect(dateEntry("en-US", UTC).formatDay("2026-03-07")).toBe("03/07/2026");
  });

  it("should_parse_typed_days_per_locale_order", () => {
    expect(dateEntry("de-DE", UTC).parseDay("7.3.2026", NOW)).toBe("2026-03-07");
    expect(dateEntry("en-US", UTC).parseDay("3/7/2026", NOW)).toBe("2026-03-07");
    expect(dateEntry("en-GB", UTC).parseDay("07/03/26", NOW)).toBe("2026-03-07");
  });

  it("should_accept_iso_days_in_any_locale", () => {
    expect(dateEntry("en-US", UTC).parseDay("2026-03-07", NOW)).toBe("2026-03-07");
  });

  it("should_reject_impossible_days", () => {
    const entry = dateEntry("de-DE", UTC);

    expect(entry.parseDay("31.02.2026", NOW)).toBeUndefined();
    expect(entry.parseDay("banana", NOW)).toBeUndefined();
    expect(entry.parseDay("", NOW)).toBeUndefined();
  });

  it("should_leave_natural_language_unread_until_its_language_loads", async () => {
    const entry = dateEntry("it-IT", UTC);
    const before = entry.parseDay("domani", NOW);

    await entry.loadNatural();

    expect(before).toBeUndefined();
    expect(entry.parseDay("domani", NOW)).toBe("2026-11-15");
    expect(entry.parseDay("7/3/2026", NOW)).toBe("2026-03-07");
  });

  it("should_read_natural_language_relative_to_now", async () => {
    const entry = dateEntry("en-US", UTC);
    await entry.loadNatural();

    expect(entry.parseDay("tomorrow", NOW)).toBe("2026-11-15");
    expect(entry.parseDay("in 2 weeks", NOW)).toBe("2026-11-28");
    expect(entry.parseDay("next friday", NOW)).toBe(FRIDAY_AFTER);
  });

  it("should_read_natural_language_in_the_active_language", async () => {
    const german = dateEntry("de-DE", UTC);
    const russian = dateEntry("ru-RU", UTC);
    await Promise.all([german.loadNatural(), russian.loadNatural()]);

    expect(german.parseDay("morgen", NOW)).toBe("2026-11-15");
    expect(russian.parseDay("завтра", NOW)).toBe("2026-11-15");
  });

  it("should_take_today_in_the_display_time_zone", () => {
    const lateEvening = new Date("2026-11-14T23:30:00Z");

    expect(dateEntry("en-US", BERLIN).today(lateEvening)).toBe("2026-11-15");
    expect(dateEntry("en-US", NEW_YORK).today(lateEvening)).toBe("2026-11-14");
  });

  it("should_start_the_week_on_the_locale_first_day", () => {
    expect(dateEntry("en-US", UTC).weekStartsOn).toBe(0);
    expect(dateEntry("de-DE", UTC).weekStartsOn).toBe(1);
  });

  it("should_use_the_locale_hour_cycle", () => {
    expect(dateEntry("en-US", UTC).hourCycle).toBe(12);
    expect(dateEntry("de-DE", UTC).hourCycle).toBe(24);
  });

  it("should_split_and_join_an_instant_in_the_display_time_zone", () => {
    const entry = dateEntry("de-DE", BERLIN);
    const stored = "2026-11-14T14:30:00.000Z";

    const parts = entry.splitInstant(stored);

    expect(parts).toEqual({ day: "2026-11-14", time: "15:30" });
    expect(entry.joinInstant(parts.day, parts.time)).toBe(stored);
  });

  it("should_round_trip_an_instant_across_a_daylight_saving_change", () => {
    const entry = dateEntry("en-US", NEW_YORK);
    const summer = "2026-07-01T13:00:00.000Z";

    const parts = entry.splitInstant(summer);

    expect(parts).toEqual({ day: "2026-07-01", time: "09:00" });
    expect(entry.joinInstant(parts.day, parts.time)).toBe(summer);
  });

  it("should_format_and_parse_a_typed_instant", () => {
    const entry = dateEntry("de-DE", BERLIN);
    const stored = "2026-11-14T14:30:00.000Z";

    expect(entry.formatInstant(stored)).toBe("14.11.2026 15:30");
    expect(entry.parseInstant("14.11.2026 15:30", NOW)).toBe(stored);
  });

  it("should_parse_twelve_hour_times_in_twelve_hour_locales", () => {
    const entry = dateEntry("en-US", UTC);

    expect(entry.formatInstant("2026-11-14T15:05:00.000Z")).toBe("11/14/2026 3:05 PM");
    expect(entry.parseInstant("11/14/2026 3:05 pm", NOW)).toBe("2026-11-14T15:05:00.000Z");
  });

  it("should_keep_the_previous_time_when_only_a_day_is_typed", async () => {
    const entry = dateEntry("en-US", UTC);
    await entry.loadNatural();

    expect(entry.parseInstant("tomorrow", NOW, "08:15")).toBe("2026-11-15T08:15:00.000Z");
    expect(entry.parseInstant("11/20/2026", NOW, "08:15")).toBe("2026-11-20T08:15:00.000Z");
  });

  it("should_read_natural_language_with_a_time", async () => {
    const entry = dateEntry("en-US", BERLIN);
    await entry.loadNatural();

    expect(entry.parseInstant("tomorrow at 9am", NOW)).toBe("2026-11-15T08:00:00.000Z");
  });

  it("should_shift_days_without_time_zone_drift", () => {
    const entry = dateEntry("en-US", NEW_YORK);

    expect(entry.shiftDay("2026-03-07", 7)).toBe("2026-03-14");
    expect(entry.shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("should_name_the_display_time_zone_by_its_offset", () => {
    expect(dateEntry("en-US", BERLIN).zoneName(NOW)).toBe("GMT+1");
    expect(dateEntry("en-US", UTC).zoneName(NOW)).toBe("UTC");
  });

  it("should_take_order_week_and_clock_from_the_regional_format", async () => {
    const entry = dateEntry("en", UTC, "ru-RU");
    await entry.loadNatural();

    expect(entry.placeholder(TOKENS)).toBe("dd.mm.yyyy");
    expect(entry.weekStartsOn).toBe(1);
    expect(entry.hourCycle).toBe(24);
    expect(entry.parseDay("tomorrow", NOW)).toBe("2026-11-15");
  });

  it("should_show_and_read_month_names_when_the_pattern_spells_the_month", () => {
    const entry = dateEntry("en-US", UTC, "en-US", { pattern: "MMM d, yyyy" });

    expect(entry.formatDay("2027-11-22")).toBe("Nov 22, 2027");
    expect(entry.parseDay("Nov 22, 2027", NOW)).toBe("2027-11-22");
    expect(entry.parseDay("Mar 7, 2027", NOW)).toBe("2027-03-07");
    expect(entry.formatInstant("2027-03-07T09:30:00Z")).toBe("Mar 7, 2027 9:30 AM");
  });

  it("should_keep_numeric_typing_when_the_pattern_spells_the_month", () => {
    const entry = dateEntry("en-US", UTC, "en-US", { pattern: "MMM d, yyyy" });

    expect(entry.parseDay("11/22/2027", NOW)).toBe("2027-11-22");
  });

  it("should_hint_the_format_not_a_concrete_date_when_the_pattern_spells_the_month", () => {
    const entry = dateEntry("en-US", UTC, "en-US", { pattern: "MMM d, yyyy" });

    expect(entry.placeholder(TOKENS)).toBe("mmm dd, yyyy");
  });
});
