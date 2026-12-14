import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { labelFromName as humanize } from "../../src/primitives/name.js";
import camelSpec from "../fixtures/camel-paging.openapi.json" with { type: "json" };

const BASE = "http://127.0.0.1:8000";
const camel = introspectOpenApi(camelSpec, { specUrl: BASE, baseUrl: BASE });
const CAMEL_WORD = /[a-z][A-Z]/;

describe("humanize", () => {
  it("should_split_camel_case_into_sentence_case", () => {
    expect(humanize("createdAt")).toBe("Created at");
    expect(humanize("creditMicros")).toBe("Credit micros");
    expect(humanize("PerMinute")).toBe("Per minute");
  });

  it("should_keep_snake_and_kebab_names_in_sentence_case", () => {
    expect(humanize("created_at")).toBe("Created at");
    expect(humanize("support-tickets")).toBe("Support tickets");
  });

  it("should_keep_acronyms_upper_case", () => {
    expect(humanize("userID")).toBe("User ID");
    expect(humanize("SKU")).toBe("SKU");
    expect(humanize("api_URL")).toBe("API URL");
  });

  it.each([
    ["vat_id", "VAT ID"],
    ["ipAllowlist", "IP allowlist"],
    ["callback_url", "Callback URL"],
    ["csvExport", "CSV export"],
    ["apiTokens", "API tokens"],
    ["external_ids", "External IDs"],
    ["idle_since", "Idle since"],
  ])("should_write_known_acronyms_in_capitals_when_humanizing_%s", (name, label) => {
    expect(humanize(name)).toBe(label);
  });

  it.each([
    ["searches24h", "Searches (24 h)"],
    ["failed_7d", "Failed (7 d)"],
    ["callsLast30d", "Calls last (30 d)"],
    ["top10", "Top 10"],
    ["address2", "Address2"],
  ])("should_split_digits_from_letters_when_humanizing_%s", (name, label) => {
    expect(humanize(name)).toBe(label);
  });

  it.each([
    ["costUsd", "Cost USD"],
    ["fcdo", "FCDO"],
    ["us_state", "US state"],
    ["nhs_number", "NHS number"],
    ["crm_sync", "CRM sync"],
    ["street", "Street"],
    ["distance_km", "Distance km"],
    ["gym", "Gym"],
  ])("should_capitalize_unpronounceable_short_words_when_humanizing_%s", (name, label) => {
    expect(humanize(name)).toBe(label);
  });

  it.each([
    ["ts", "Ts"],
    ["at", "At"],
    ["id", "ID"],
    ["created_ts", "Created ts"],
  ])("should_leave_two_letter_words_alone_unless_known_when_humanizing_%s", (name, label) => {
    expect(humanize(name)).toBe(label);
  });

  it("should_return_an_empty_label_for_an_empty_name", () => {
    expect(humanize("")).toBe("");
  });
});

describe("labels from a camelCase spec", () => {
  it("should_read_every_generated_label_in_sentence_case", () => {
    const labels = camel.resources.flatMap((resource) => [
      resource.label,
      ...resource.fields.map((field) => field.label),
      ...(resource.relations ?? []).map((relation) => relation.label),
    ]);
    expect(labels.filter((label) => CAMEL_WORD.test(label))).toEqual([]);
  });
});
