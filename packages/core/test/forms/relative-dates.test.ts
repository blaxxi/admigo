import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { relativeDate } from "../../src/index.js";
import { formDefaults } from "../../src/forms/schema.js";
import { makeField, makeResource } from "../factories.js";

const TODAY = new Date(2026, 10, 22, 15, 30);
const LEAP_DAY = new Date(2028, 1, 29);

describe("relativeDate", () => {
  it("should_name_today_and_shift_it_by_days_weeks_months_or_years", () => {
    expect(relativeDate("today", TODAY)).toBe("2026-11-22");
    expect(relativeDate("today+1d", TODAY)).toBe("2026-11-23");
    expect(relativeDate("today-2w", TODAY)).toBe("2026-11-08");
    expect(relativeDate("today+3mo", TODAY)).toBe("2027-02-22");
    expect(relativeDate("today+1y", TODAY)).toBe("2027-11-22");
  });

  it("should_keep_the_month_end_when_a_shift_lands_past_it", () => {
    expect(relativeDate("today+1y", LEAP_DAY)).toBe("2029-02-28");
    expect(relativeDate("today+1mo", new Date(2027, 0, 31))).toBe("2027-02-28");
  });

  it("should_answer_undefined_for_anything_but_a_today_token", () => {
    expect(relativeDate("2026-11-22", TODAY)).toBeUndefined();
    expect(relativeDate("today+1h", TODAY)).toBeUndefined();
    expect(relativeDate("tomorrow", TODAY)).toBeUndefined();
    expect(relativeDate(7, TODAY)).toBeUndefined();
  });
});

describe("dates relative to today in forms", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(TODAY);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const resource = makeResource({
    fields: [
      makeField({
        name: "ends_on",
        type: "date",
        required: true,
        default: "today+1y",
      }),
    ],
  });

  it("should_fill_a_date_default_from_today", () => {
    expect(formDefaults(resource)).toEqual({ ends_on: "2027-11-22" });
  });
});
