import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  defaultPhoneCountry,
  displayPhone,
  loadPhoneNumbers,
  phoneInputText,
  phoneIssue,
  searchablePhone,
  typedPhone,
} from "../../../src/shared/lib/format/phone";

const US_NUMBER = "+16078557250";
const DE_NUMBER = "+4930901820";

describe("phone module before the library loads", () => {
  it("should_show_the_raw_value_when_the_library_is_not_loaded_yet", async () => {
    vi.resetModules();
    const cold = await import("../../../src/shared/lib/format/phone");

    const shown = cold.displayPhone(US_NUMBER, "US");

    expect(shown).toEqual({ text: US_NUMBER, uri: undefined });
  });

  it("should_load_the_library_before_deciding_when_it_is_not_loaded_yet", async () => {
    vi.resetModules();
    const cold = await import("../../../src/shared/lib/format/phone");

    const decided = await Promise.all([
      cold.phoneIssue("+1607"),
      cold.storedPhone("6078557250", "US"),
      cold.phoneSearch("(607) 855-7250", "US"),
    ]);

    expect(decided).toEqual(["format", US_NUMBER, US_NUMBER]);
  });
});

describe("phone module", () => {
  beforeAll(() => loadPhoneNumbers());

  it("should_show_national_format_for_the_default_country_and_international_otherwise", () => {
    expect(displayPhone(US_NUMBER, "US").text).toBe("(607) 855-7250");
    expect(displayPhone(DE_NUMBER, "US").text).toBe("+49 30 901820");
    expect(displayPhone(US_NUMBER, "US").uri).toBe(`tel:${US_NUMBER}`);
  });

  it("should_keep_unparseable_text_as_it_is", () => {
    expect(displayPhone("call me", "US")).toEqual({ text: "call me", uri: undefined });
  });

  it("should_take_the_country_from_config_then_the_locale_region", () => {
    expect(defaultPhoneCountry("de-DE", undefined)).toBe("DE");
    expect(defaultPhoneCountry("en", undefined)).toBe("US");
    expect(defaultPhoneCountry("en-US", "GB")).toBe("GB");
    expect(defaultPhoneCountry("en-US", "XX")).toBe("US");
  });

  it("should_normalise_a_search_query_that_is_a_phone_number_to_e164", () => {
    expect(searchablePhone("(607) 855-7250", "US")).toBe(US_NUMBER);
    expect(searchablePhone("lamp", "US")).toBe("lamp");
    expect(searchablePhone("12", "US")).toBe("12");
  });

  it("should_format_as_you_type_and_report_the_e164_value", () => {
    expect(typedPhone("6078557250", "US")).toEqual({ text: "(607) 855-7250", value: US_NUMBER });
    expect(typedPhone("+49 30 901820", "US")).toEqual({ text: "+49 30 901820", value: DE_NUMBER });
    expect(typedPhone("", "US")).toEqual({ text: "", value: "" });
  });

  it("should_report_a_format_issue_for_an_invalid_number_only", async () => {
    await expect(phoneIssue(US_NUMBER)).resolves.toBeUndefined();
    await expect(phoneIssue("+1607")).resolves.toBe("format");
    await expect(phoneIssue("")).resolves.toBeUndefined();
  });
});

describe("phone input text", () => {
  it("should_leave_the_dial_code_to_the_country_picker", () => {
    expect(phoneInputText("+33690860902", "FR")).toBe("06 90 86 09 02");
  });

  it("should_keep_an_empty_value_empty", () => {
    expect(phoneInputText("", "US")).toBe("");
  });
});
