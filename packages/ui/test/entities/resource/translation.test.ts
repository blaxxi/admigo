import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  contentLocales,
  localeProgress,
  matchedLocale,
  outdatedLocales,
  placeholderIssues,
  translated,
} from "../../../src/entities/resource/model/translation";

const SOURCE = "en";
const TARGET = "de";
const LOCALES = [SOURCE, TARGET, "ru"] as const;
const SOURCE_TEXT = "Linen shirt";
const TARGET_TEXT = "Leinenhemd";

function translatable(name: string, locales: readonly string[] = LOCALES): FieldDef {
  return {
    name,
    label: name,
    type: "translatable",
    locales,
    nullable: false,
    readOnly: false,
    required: true,
    items: {
      name: "translation",
      label: "Translation",
      type: "string",
      nullable: false,
      readOnly: false,
      required: false,
    },
  };
}

function resource(name: string, fields: readonly FieldDef[]): ResourceDef {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields,
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

describe("translated", () => {
  it("should_return_the_requested_locale_when_it_is_filled", () => {
    const value = { [SOURCE]: SOURCE_TEXT, [TARGET]: TARGET_TEXT };

    const result = translated(value, TARGET, SOURCE);

    expect(result).toEqual({ text: TARGET_TEXT, locale: TARGET, fallback: false });
  });

  it("should_fall_back_to_the_source_locale_when_the_requested_one_is_missing", () => {
    const value = { [SOURCE]: SOURCE_TEXT, [TARGET]: "" };

    const result = translated(value, TARGET, SOURCE);

    expect(result).toEqual({ text: SOURCE_TEXT, locale: SOURCE, fallback: true });
  });

  it("should_fall_back_to_any_filled_locale_when_the_source_is_missing_too", () => {
    const value = { ru: "Льняная рубашка" };

    const result = translated(value, TARGET, SOURCE);

    expect(result).toEqual({ text: "Льняная рубашка", locale: "ru", fallback: true });
  });

  it("should_treat_a_plain_string_as_the_source_text", () => {
    const result = translated(SOURCE_TEXT, TARGET, SOURCE);

    expect(result).toEqual({ text: SOURCE_TEXT, locale: SOURCE, fallback: false });
  });

  it.each([null, undefined, {}, { [SOURCE]: "  " }, 7, ["x"]])(
    "should_return_nothing_when_no_locale_has_text",
    (value) => {
      expect(translated(value, TARGET, SOURCE)).toBeUndefined();
    },
  );
});

describe("localeProgress", () => {
  it("should_mark_filled_and_missing_locales_in_field_order", () => {
    const value = { [SOURCE]: SOURCE_TEXT, ru: " " };

    const progress = localeProgress(translatable("name"), value);

    expect(progress).toEqual({
      filled: 1,
      total: 3,
      locales: [
        { locale: SOURCE, filled: true, outdated: false, review: false },
        { locale: TARGET, filled: false, outdated: false, review: false },
        { locale: "ru", filled: false, outdated: false, review: false },
      ],
    });
  });
});

describe("contentLocales", () => {
  it("should_collect_each_locale_once_in_first_seen_order", () => {
    const defs = [
      resource("products", [translatable("name", [SOURCE, TARGET])]),
      resource("pages", [translatable("title", [SOURCE, "ru", TARGET])]),
    ];

    expect(contentLocales(defs)).toEqual([SOURCE, TARGET, "ru"]);
  });

  it("should_return_no_locales_when_nothing_is_translatable", () => {
    expect(contentLocales([resource("tags", [])])).toEqual([]);
  });

  it("should_mark_translations_outdated_when_the_source_changed_but_they_did_not", () => {
    const field = translatable("name");
    const original = { en: SOURCE_TEXT, de: TARGET_TEXT, ru: "Льняная рубашка" };
    const current = { en: "Linen shirt, white", de: TARGET_TEXT, ru: "Белая льняная рубашка" };

    expect([...outdatedLocales(field, original, current)]).toEqual([TARGET]);
    expect([...outdatedLocales(field, original, original)]).toEqual([]);
    expect([...outdatedLocales(field, undefined, current)]).toEqual([]);
  });

  it("should_carry_outdated_and_review_marks_into_the_progress", () => {
    const field = translatable("name");
    const progress = localeProgress(
      field,
      { en: SOURCE_TEXT, de: TARGET_TEXT },
      { outdated: new Set([TARGET]), review: new Set(["ru"]) },
    );

    expect(progress.locales).toEqual([
      { locale: SOURCE, filled: true, outdated: false, review: false },
      { locale: TARGET, filled: true, outdated: true, review: false },
      { locale: "ru", filled: false, outdated: false, review: true },
    ]);
  });
});

describe("placeholder checks", () => {
  it.each([
    ["Hello {name}", "Hallo {name}", [], []],
    ["Hello {name}", "Hallo {Name}", ["{name}"], ["{Name}"]],
    ["%s items left", "Noch %d Artikel", ["%s"], ["%d"]],
    ["%1$s of %2$s", "%2$s von %1$s", [], []],
    ["<b>Sale</b> now", "<b>Angebot jetzt", ["</b>"], []],
    ["{count, plural, one {# item} other {# items}}", "{count, plural, other {# Artikel}}", [], []],
    ["100% cotton", "100 % Baumwolle", [], []],
    ["Line<br/>break", "Zeile<br>Umbruch", [], []],
  ] as const)(
    "should_compare_placeholders_between_source_and_translation",
    (source, target, missing, extra) => {
      expect(placeholderIssues(source, target)).toEqual({ missing, extra });
    },
  );
});

describe("matchedLocale", () => {
  const field = translatable("name");
  const value = { en: "Halo desk lamp", de: "Halo Tischleuchte", ru: "Настольная лампа" };

  it("should_name_the_other_locale_when_only_it_matches_the_term", () => {
    expect(matchedLocale(field, value, "tisch", SOURCE)).toEqual({
      locale: TARGET,
      text: "Halo Tischleuchte",
    });
    expect(matchedLocale(field, value, "НАСТОЛЬНАЯ", SOURCE)).toEqual({
      locale: "ru",
      text: "Настольная лампа",
    });
  });

  it("should_stay_quiet_when_the_shown_locale_matches_or_nothing_does", () => {
    expect(matchedLocale(field, value, "halo", SOURCE)).toBeUndefined();
    expect(matchedLocale(field, value, "sofa", SOURCE)).toBeUndefined();
    expect(matchedLocale(field, "Halo", "halo", SOURCE)).toBeUndefined();
  });
});
