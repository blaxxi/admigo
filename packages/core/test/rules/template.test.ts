import { describe, expect, it, vi } from "vitest";
import {
  fillTemplate,
  fillTemplateParts,
  templatePaths,
  unknownFilters,
} from "../../src/rules/template.js";
import { makeField } from "../factories.js";

const LOCALE = makeField({
  name: "locale",
  type: "enum",
  enumValues: ["en", "de"],
  enumLabels: { en: "English", de: "German" },
});
const REVISION = makeField({
  name: "draft_revision",
  type: "object",
  fields: [
    makeField({ name: "number", type: "integer" }),
    makeField({ name: "locale", type: "enum", enumLabels: { en: "English" } }),
  ],
});
const OWNED = makeField({ name: "owned", type: "boolean", enumLabels: { true: "Owned" } });
const PUBLISHED = makeField({ name: "published_at", type: "datetime" });
const FIELDS = [LOCALE, REVISION, OWNED, PUBLISHED];

describe("template filling", () => {
  it("should_fill_nested_paths_with_their_values", () => {
    const text = fillTemplate("r{draft_revision.number}", { draft_revision: { number: 4 } });

    expect(text).toBe("r4");
  });

  it("should_leave_the_template_empty_when_a_required_placeholder_has_no_value", () => {
    expect(fillTemplate("{name} · {locale}", { name: "Guide", locale: null })).toBeUndefined();
  });

  it("should_keep_text_with_an_unmatched_brace", () => {
    expect(fillTemplate("{name} {", { name: "Guide" })).toBe("Guide {");
  });

  it("should_insert_the_enum_label_when_the_label_filter_is_used", () => {
    const text = fillTemplate(
      "{locale|label} · {draft_revision.locale|label}",
      { locale: "de", draft_revision: { locale: "en" } },
      { fields: FIELDS },
    );

    expect(text).toBe("German · English");
  });

  it("should_insert_the_boolean_label_when_the_label_filter_is_used", () => {
    expect(fillTemplate("{owned|label}", { owned: true }, { fields: FIELDS })).toBe("Owned");
  });

  it("should_apply_text_filters_in_order", () => {
    const text = fillTemplate("{stage|humanize} · {locale|upper} · {code|lower}", {
      stage: "first_time_teaching",
      locale: "en",
      code: "ABC",
    });

    expect(text).toBe("First time teaching · EN · abc");
  });

  it("should_drop_an_optional_group_when_its_placeholder_has_no_value", () => {
    const template = "r{published.number}{? · draft r{draft.number}}";

    expect(fillTemplate(template, { published: { number: 3 }, draft: null })).toBe("r3");
    expect(fillTemplate(template, { published: { number: 3 }, draft: { number: 4 } })).toBe(
      "r3 · draft r4",
    );
  });

  it("should_use_the_first_filled_value_of_a_fallback_chain", () => {
    const template = "Asked as {name ?? query}";

    expect(fillTemplate(template, { name: "", query: "acme" })).toBe("Asked as acme");
    expect(fillTemplate(template, { name: "Acme", query: "acme" })).toBe("Asked as Acme");
    expect(fillTemplate(template, { name: null, query: null })).toBeUndefined();
  });

  it("should_collapse_a_range_to_one_value_when_its_bounds_are_equal_or_one_is_missing", () => {
    const template = "{min_seats..max_seats} seats";

    expect(fillTemplate(template, { min_seats: 2, max_seats: 4 })).toBe("2–4 seats");
    expect(fillTemplate(template, { min_seats: 3, max_seats: 3 })).toBe("3 seats");
    expect(fillTemplate(template, { min_seats: null, max_seats: 5 })).toBe("5 seats");
    expect(fillTemplate(template, { min_seats: null, max_seats: null })).toBeUndefined();
  });

  it("should_insert_the_item_count_of_a_list_for_a_hash_path", () => {
    const text = fillTemplate("{#candidates} proposed", { candidates: [{ id: 1 }, { id: 2 }] });

    expect(text).toBe("2 proposed");
  });

  it("should_keep_the_filled_parts_when_the_template_is_partial", () => {
    const text = fillTemplate(
      "{kind} · {locale} · {pages} pages",
      { kind: "Manual", locale: null, pages: 12 },
      { partial: true },
    );

    expect(text).toBe("Manual · 12 pages");
  });

  it("should_ask_the_formatter_for_each_value_with_its_style_and_field", () => {
    const format = vi.fn(({ style }: { readonly style?: string }) =>
      style === "date" ? "Nov 3" : undefined,
    );

    const text = fillTemplate(
      "Published {published_at|date} · {locale}",
      { published_at: "2026-11-03T10:00:00Z", locale: "en" },
      { fields: FIELDS, format },
    );

    expect(text).toBe("Published Nov 3 · en");
    expect(format).toHaveBeenCalledWith(
      expect.objectContaining({ style: "date", field: PUBLISHED, value: "2026-11-03T10:00:00Z" }),
    );
    expect(format).toHaveBeenCalledWith(
      expect.objectContaining({ style: undefined, field: LOCALE, value: "en" }),
    );
  });
});

describe("template parts", () => {
  it("should_mark_each_filled_value_with_its_filters", () => {
    const parts = fillTemplateParts("{document_type|humanize} · {locale|upper|code}", {
      document_type: "manual",
      locale: "en",
    });

    expect(parts).toEqual([
      { text: "Manual", filters: ["humanize"], value: "manual" },
      { text: " · " },
      { text: "EN", filters: ["upper", "code"], value: "en" },
    ]);
  });

  it("should_style_a_relative_value_and_keep_the_moment_it_came_from", () => {
    const moment = "2026-11-03T10:00:00Z";
    const format = vi.fn(({ style }: { readonly style?: string }) =>
      style === "relative" ? "in 3 hours" : undefined,
    );

    const parts = fillTemplateParts(
      "{published_at|relative}",
      { published_at: moment },
      { fields: FIELDS, format },
    );

    expect(parts).toEqual([{ text: "in 3 hours", filters: ["relative"], value: moment }]);
    expect(format).toHaveBeenCalledWith(
      expect.objectContaining({ style: "relative", field: PUBLISHED, value: moment }),
    );
    expect(unknownFilters("{published_at|relative}")).toEqual([]);
  });

  it("should_drop_empty_values_and_their_separators_when_partial", () => {
    const parts = fillTemplateParts(
      "{kind} · {locale|code} · {pages} pages",
      { kind: "Manual", locale: null, pages: 12 },
      { partial: true },
    );

    expect(parts?.map((part) => part.text).join("")).toBe("Manual · 12 pages");
    expect(parts?.some((part) => part.filters?.includes("code") === true)).toBe(false);
  });

  it("should_leave_the_parts_out_when_a_strict_value_is_empty", () => {
    expect(fillTemplateParts("{locale|code}", { locale: null })).toBeUndefined();
  });

  it("should_write_a_clock_time_without_seconds_for_the_time_filter", () => {
    const text = fillTemplate("{started_time|time} · {time_zone}", {
      started_time: "19:15:00",
      time_zone: "Europe/Berlin",
    });

    expect(text).toBe("19:15 · Europe/Berlin");
    expect(unknownFilters("{started_time|time}")).toEqual([]);
  });

  it("should_keep_the_seconds_of_a_clock_time_when_the_seconds_filter_follows", () => {
    const asked: unknown[] = [];
    const text = fillTemplate("{started_time|time|seconds}", { started_time: "10:00:05" });
    fillTemplate(
      "{at|time|seconds}",
      { at: "2026-11-19T10:00:05Z" },
      {
        format: ({ style, seconds }) => {
          asked.push({ style, seconds });
          return undefined;
        },
      },
    );

    expect(text).toBe("10:00:05");
    expect(asked).toEqual([{ style: "time", seconds: true }]);
    expect(unknownFilters("{started_time|time|seconds}")).toEqual([]);
  });

  it("should_fall_back_to_quoted_text_when_no_value_is_filled", () => {
    const template = '{snapshot_name ?? buyer.name ?? "Account unavailable"}';

    expect(fillTemplate(template, { snapshot_name: null, buyer: { name: "Ann" } })).toBe("Ann");
    expect(fillTemplate(template, { snapshot_name: null, buyer: null })).toBe(
      "Account unavailable",
    );
    expect(templatePaths(template)).toEqual(["snapshot_name", "buyer.name"]);
  });

  it("should_name_a_language_and_a_country_from_their_codes", () => {
    const text = fillTemplate("{locale|language} · {region|country}", {
      locale: "de",
      region: "AT",
    });

    expect(text).toBe("German · Austria");
    expect(unknownFilters("{locale|language}{region|country}")).toEqual([]);
  });

  it("should_keep_a_code_that_names_no_language", () => {
    expect(fillTemplate("{locale|language}", { locale: "not a code" })).toBe("not a code");
  });

  it("should_write_the_stored_value_when_the_raw_filter_is_used", () => {
    const format = vi.fn(() => "German");

    const text = fillTemplate(
      "{locale|raw} · {locale|raw|upper}",
      { locale: "de" },
      {
        fields: FIELDS,
        format,
      },
    );

    expect(text).toBe("de · DE");
    expect(format).not.toHaveBeenCalled();
    expect(unknownFilters("{locale|raw}")).toEqual([]);
  });

  it("should_write_each_key_of_an_object_with_its_value", () => {
    const timings = makeField({ name: "timings", type: "json", unit: "ms" });
    const format = vi.fn(({ value }: { readonly value: unknown }) => `${String(value)} ms`);

    const text = fillTemplate(
      "{timings}",
      { timings: { retrieval: 120, model: 2400, skipped: null } },
      { fields: [timings], format },
    );

    expect(text).toBe("retrieval 120 ms · model 2400 ms");
    expect(format).toHaveBeenCalledWith(expect.objectContaining({ value: 120, field: timings }));
    expect(fillTemplate("{?{timings}}", { timings: {} })).toBe("");
  });

  it("should_drop_an_optional_part_when_its_nonzero_value_is_zero", () => {
    const template = "{in} in{? · {written|nonzero} cache write}";

    expect(fillTemplate(template, { in: 12, written: 0 })).toBe("12 in");
    expect(fillTemplate(template, { in: 12, written: 3 })).toBe("12 in · 3 cache write");
    expect(fillTemplate("{?{#photos|nonzero} photos}", { photos: [] })).toBe("");
    expect(unknownFilters(template)).toEqual([]);
  });

  it("should_know_the_code_filter", () => {
    expect(unknownFilters("{locale|code}")).toEqual([]);
  });

  it("should_ask_the_formatter_for_percent_and_duration_values", () => {
    const format = vi.fn(
      ({ style, value }: { readonly style?: string; readonly value: unknown }) =>
        style === "percent"
          ? `${String(Number(value) * 100)}%`
          : style === "duration"
            ? "2 s"
            : undefined,
    );

    const text = fillTemplate(
      "{share|percent} took {latency|duration}",
      { share: 0.5, latency: 2000 },
      { format },
    );

    expect(text).toBe("50% took 2 s");
    expect(unknownFilters("{share|percent} {latency|duration}")).toEqual([]);
  });
});

describe("encoded template values", () => {
  it("should_encode_each_filled_value_and_keep_the_literal_text", () => {
    const text = fillTemplate(
      "/search?q={query}&lang={locale}",
      { query: "a&b=c/../x", locale: "en us" },
      { encode: encodeURIComponent },
    );

    expect(text).toBe("/search?q=a%26b%3Dc%2F..%2Fx&lang=en%20us");
  });

  it("should_list_an_objects_keys_with_the_keys_filter", () => {
    const values = { payload: { changes: { company: "Acme", vatId: "DE1" }, empty: {} } };

    expect(fillTemplate("Changed {payload.changes|keys}", values)).toBe("Changed company, vatId");
    expect(fillTemplate("{?Changed {payload.empty|keys}}", values)).toBe("");
    expect(unknownFilters("{payload.changes|keys}")).toEqual([]);
  });
});
