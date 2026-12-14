import { describe, expect, it } from "vitest";
import { canonicalText, isMoneyAmount, negated } from "../../src/internal/exact-number.js";
import { compilePattern } from "../../src/internal/compile-pattern.js";
import { isIsoDateString, toIsoString } from "../../src/internal/iso-date.js";
import { isJsonMediaType, isTextualMediaType, mediaTypeOf } from "../../src/internal/media-type.js";
import { pluralName, singularName } from "../../src/internal/words.js";
import { AdminError } from "../../src/errors.js";

describe("exact numbers", () => {
  it.each([
    ["1.50", "1.50"],
    ["-0012.5", "-12.5"],
    ["0.05", "0.05"],
  ])("should_write_%j_as_%j", (value, text) => {
    expect(canonicalText(value)).toBe(text);
  });

  it("should_write_nothing_when_the_text_is_not_a_number", () => {
    expect(canonicalText("twelve")).toBeUndefined();
  });

  it.each([
    [12.5, false, true],
    [12.5, true, false],
    [Number.MAX_SAFE_INTEGER + 2, true, false],
    ["1250", true, true],
    ["12.50", true, false],
    ["12.50", false, true],
    ["abc", false, false],
    [null, false, false],
  ])("should_judge_%j_with_minor_units_%j_as_money_%j", (value, minor, expected) => {
    expect(isMoneyAmount(value, minor)).toBe(expected);
  });

  it.each([
    [5, -5],
    [0, 0],
    ["12.50", "-12.50"],
    ["-12.50", "12.50"],
    ["0.00", "0.00"],
    ["n/a", "n/a"],
    [true, true],
  ])("should_negate_%j_to_%j", (value, expected) => {
    expect(negated(value)).toBe(expected);
  });
});

describe("compilePattern", () => {
  it("should_compile_with_unicode_when_the_pattern_allows_it", () => {
    expect(compilePattern("^\\p{L}+$")?.test("Zoë")).toBe(true);
  });

  it("should_fall_back_to_plain_flags_when_unicode_rejects_the_pattern", () => {
    expect(compilePattern("^\\_+$")?.flags).toBe("");
  });

  it("should_return_nothing_when_no_flags_compile_the_pattern", () => {
    expect(compilePattern("(")).toBeUndefined();
  });
});

describe("iso dates", () => {
  it.each(["2026-12-13", "2026-12-13T09:30:00Z", "2026-12-13T09:30:00+02:00"])(
    "should_accept_%j",
    (value) => {
      expect(isIsoDateString(value)).toBe(true);
    },
  );

  it.each(["13.12.2026", "2026-13-01", "2026-12-13T09:30:00", "", 20261213, undefined])(
    "should_reject_%j",
    (value) => {
      expect(isIsoDateString(value)).toBe(false);
    },
  );

  it("should_write_a_valid_date_as_iso_text", () => {
    expect(toIsoString(new Date(Date.UTC(2026, 11, 13)), "Due")).toBe("2026-12-13T00:00:00.000Z");
  });

  it("should_throw_an_admin_error_naming_the_subject_when_the_date_is_invalid", () => {
    expect(() => toIsoString(new Date(Number.NaN), "Due")).toThrow(
      new AdminError("server", "Due must be a valid date"),
    );
  });
});

describe("media types", () => {
  it("should_drop_parameters_and_case_from_a_media_type", () => {
    expect(mediaTypeOf(" Application/JSON; charset=utf-8")).toBe("application/json");
  });

  it.each([
    ["application/json", true, true],
    ["application/problem+json; charset=utf-8", true, true],
    ["text/csv", false, true],
    ["application/octet-stream", false, false],
    ["", false, false],
  ])("should_read_%j_as_json_%j_and_text_%j", (value, json, text) => {
    expect(isJsonMediaType(value)).toBe(json);
    expect(isTextualMediaType(value)).toBe(text);
  });
});

describe("resource words", () => {
  it.each([
    ["categories", "category"],
    ["boxes", "box"],
    ["matches", "match"],
    ["addresses", "address"],
    ["orders", "order"],
    ["glass", "glass"],
    ["staff", "staff"],
    ["sizes", "size"],
    ["delivery_sizes", "delivery_size"],
    ["quizzes", "quiz"],
    ["statuses", "status"],
    ["status", "status"],
    ["people", "person"],
  ])("should_make_%j_singular_as_%j", (plural, singular) => {
    expect(singularName(plural)).toBe(singular);
  });

  it.each([
    ["category", "categories"],
    ["day", "days"],
    ["box", "boxes"],
    ["match", "matches"],
    ["order", "orders"],
    ["status", "statuses"],
    ["person", "people"],
  ])("should_make_%j_plural_as_%j", (singular, plural) => {
    expect(pluralName(singular)).toBe(plural);
  });
});
