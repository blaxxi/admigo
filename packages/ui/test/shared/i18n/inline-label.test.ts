import { describe, expect, it } from "vitest";
import {
  humanize,
  inlineLabel,
  pluralNoun,
  schemaLabel,
  sentenceLabel,
  singularNoun,
} from "../../../src/shared/i18n/label";

describe("inline label", () => {
  it("should_lowercase_a_resource_name_when_it_sits_mid_sentence", () => {
    expect(inlineLabel("Order lines", "en")).toBe("order lines");
  });

  it("should_keep_acronyms_when_lowercasing", () => {
    expect(inlineLabel("API keys", "en")).toBe("API keys");
  });

  it("should_keep_capitals_when_the_language_capitalises_nouns", () => {
    expect(inlineLabel("Bestellungen", "de")).toBe("Bestellungen");
  });

  it("should_lowercase_with_the_rules_of_the_language", () => {
    expect(inlineLabel("Işıklar", "tr")).toBe("ışıklar");
  });
});

describe("schema label", () => {
  it.each([
    ["Api keys", "API keys"],
    ["Sla deadline", "SLA deadline"],
    ["Image url", "Image URL"],
    ["Order id", "Order ID"],
  ])("should_write_%s_as_%s_when_a_word_is_an_acronym", (raw, shown) => {
    expect(schemaLabel(raw)).toBe(shown);
  });

  it("should_leave_ordinary_words_alone_when_they_merely_contain_an_acronym", () => {
    expect(schemaLabel("Rapid identity")).toBe("Rapid identity");
  });
});

describe("sentence label", () => {
  it.each([
    ["Transition Trip", "Transition trip"],
    ["Bulk Archive Products", "Bulk archive products"],
    ["Export CSV", "Export CSV"],
    ["Refund", "Refund"],
  ])("should_write_%s_as_%s_when_an_action_name_is_title_cased", (raw, shown) => {
    expect(sentenceLabel(raw)).toBe(shown);
  });
});

describe("counted nouns", () => {
  it.each([
    ["low-cost scraper", "low-cost scrapers"],
    ["advisory sources", "advisory sources"],
    ["places data", "places data"],
    ["people", "people"],
    ["API key", "API keys"],
    ["", ""],
  ])("should_pluralize_%s_as_%s_when_the_noun_is_counted", (noun, plural) => {
    expect(pluralNoun(noun)).toBe(plural);
  });

  it.each([
    ["low-cost scrapers", "low-cost scraper"],
    ["advisory sources", "advisory source"],
    ["people", "person"],
    ["places data", "places data"],
  ])("should_singularize_%s_as_%s_when_one_is_counted", (noun, single) => {
    expect(singularNoun(noun)).toBe(single);
  });
});

describe("enum value labels", () => {
  it.each([
    ["us_state", "US state"],
    ["fcdo", "FCDO"],
    ["canada", "Canada"],
    ["PENDING_REVIEW", "Pending review"],
    ["inProgress", "In progress"],
    ["in-progress", "In progress"],
    [3, "3"],
  ])("should_humanize_%s_as_%s_when_no_label_is_declared", (value, label) => {
    expect(humanize(value)).toBe(label);
  });
});
