import { describe, expect, it } from "vitest";
import { formatLocale, regionalLocale } from "../../../src/shared/i18n/region";

describe("regional locale", () => {
  it("should_keep_a_locale_that_names_its_region", () => {
    expect(regionalLocale("en-US", ["en-GB"])).toBe("en-US");
  });

  it("should_take_the_region_of_a_browser_language_with_the_same_language", () => {
    expect(regionalLocale("en", ["ru-RU", "en-GB", "en"])).toBe("en-GB");
  });

  it("should_keep_names_in_the_ui_language_but_formats_from_the_browser_region", () => {
    expect(regionalLocale("en", ["ru-RU", "ru"])).toBe("en");
    expect(formatLocale("en", ["ru-RU", "ru"])).toBe("ru-RU");
    expect(formatLocale("en", ["fr", "en-GB"])).toBe("en-GB");
  });

  it("should_keep_the_bare_language_when_the_browser_names_no_region", () => {
    expect(regionalLocale("en", ["en", "de"])).toBe("en");
  });

  it("should_format_from_the_first_browser_language_with_a_region", () => {
    const browser = ["ru-RU", "ru", "en-US", "en", "uk"];

    expect(formatLocale("en", browser)).toBe("ru-RU");
    expect(formatLocale("en-GB", browser)).toBe("en-GB");
  });
});
