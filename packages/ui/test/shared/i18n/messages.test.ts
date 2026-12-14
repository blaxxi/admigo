import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadShippedCatalog, shippedLocales } from "../../../src/shared/i18n/catalogs";
import {
  activateI18n,
  createI18n,
  formatIssue,
  PSEUDO_LOCALE,
} from "../../../src/shared/i18n/i18n";
import { VALIDATION_CODES } from "../../../src/shared/i18n/messages";
import type { MessageTree } from "../../../src/shared/i18n/messages";

const SOURCE_DIR = fileURLToPath(new URL("../../../src", import.meta.url));
const SOURCE_FILE = /\.tsx?$/;
const SELECTOR_PATH = /\$\.([A-Za-z]\w*(?:\.[A-Za-z]\w*)*)(\[)?/g;
const REFERENCE_LOCALE = "en";
const MIN_LENGTH = 3;
const PSEUDO_GROWTH = 1.4;
const OVERRIDDEN_REQUIRED = "Fill this in";
const UNSHIPPED_LOCALE = "de";
const GERMAN_REQUIRED = "Pflichtfeld";
const REGIONAL_LOCALE = "en-US";
const OTHER_REGIONAL_LOCALE = "en-GB";
const SHIPPED_REQUIRED = "Required";

function leafKeys(tree: MessageTree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [`${prefix}${key}`] : leafKeys(value, `${prefix}${key}.`),
  );
}

function replaceLeaves(tree: MessageTree, text: string): MessageTree {
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [
      key,
      typeof value === "string" ? text : replaceLeaves(value, text),
    ]),
  );
}

async function sources(): Promise<string[]> {
  const entries = await readdir(SOURCE_DIR, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
  return Promise.all(files.map((file) => readFile(file, "utf8")));
}

async function referenceCatalog(): Promise<MessageTree> {
  const catalog = await loadShippedCatalog(REFERENCE_LOCALE);
  if (catalog === undefined) throw new Error("The reference catalog is not shipped.");
  return catalog;
}

describe("catalogs", () => {
  it("should_have_identical_keys_when_comparing_shipped_locales", async () => {
    const catalogs = await Promise.all(
      shippedLocales().map((locale) => loadShippedCatalog(locale)),
    );

    const shapes = catalogs.map((catalog) => leafKeys(catalog ?? {}).toSorted());

    expect(new Set(shapes.map((shape) => shape.join("|"))).size).toBe(1);
    expect(shapes[0]?.filter((key) => key.startsWith("validation."))).toEqual(
      VALIDATION_CODES.map((code) => `validation.${code}`).toSorted(),
    );
  });

  it("should_use_every_admigo_key_when_scanning_selectors", async () => {
    const texts = await sources();
    const selectors = texts.flatMap((text) => [...text.matchAll(SELECTOR_PATH)]);
    const exact = new Set(
      selectors.filter(([, , index]) => index === undefined).map(([, path]) => path),
    );
    const dynamic = selectors
      .filter(([, , index]) => index !== undefined)
      .map(([, path]) => `${path}.`);

    const unused = leafKeys(await referenceCatalog()).filter(
      (key) => !exact.has(key) && !dynamic.some((prefix) => key.startsWith(prefix)),
    );

    expect(unused).toEqual([]);
  });
});

describe("messages", () => {
  it("should_pluralize_count_when_message_is_icu", async () => {
    const { instance, ready } = createI18n();
    await ready;

    const one = instance.t(($) => $.validation.minLength, { limit: 1 });
    const many = instance.t(($) => $.validation.minLength, { limit: MIN_LENGTH });

    expect(one).toBe("Enter at least 1 character");
    expect(many).toBe("Enter at least 3 characters");
  });

  it("should_map_minLength_issue_to_validation_key_when_formatting", async () => {
    const { instance, ready } = createI18n();
    await ready;
    activateI18n(instance);

    const message = formatIssue({
      code: "minLength",
      field: "name",
      params: { limit: MIN_LENGTH },
    });

    expect(message).toBe("Enter at least 3 characters");
  });

  it("should_use_custom_message_when_issue_code_is_unknown", async () => {
    const { instance, ready } = createI18n();
    await ready;
    activateI18n(instance);

    const message = formatIssue({ code: "brandNew", field: "name", params: {} });

    expect(message).toBe(instance.t(($) => $.validation.custom));
  });

  it("should_merge_overrides_over_shipped_catalog_when_app_overrides_one_key", async () => {
    const { instance, ready } = createI18n({
      overrides: { en: { admigo: { validation: { required: OVERRIDDEN_REQUIRED } } } },
    });
    await ready;

    expect(instance.t(($) => $.validation.required)).toBe(OVERRIDDEN_REQUIRED);
    expect(instance.t(($) => $.validation.pattern)).toBe("Use the expected format");
  });

  it("should_keep_shipped_catalog_intact_when_another_app_overrode_it", async () => {
    const first = createI18n({
      overrides: { en: { admigo: { validation: { required: OVERRIDDEN_REQUIRED } } } },
    });
    await first.ready;

    const second = createI18n();
    await second.ready;

    expect(second.instance.t(($) => $.validation.required)).toBe("Required");
  });

  it("should_reject_when_default_locale_has_no_catalog", async () => {
    const { ready } = createI18n({ defaultLocale: UNSHIPPED_LOCALE });

    await expect(ready).rejects.toThrow(/default locale "de".*validation\.required/);
  });

  it("should_use_passed_catalog_when_default_locale_is_not_shipped", async () => {
    const admigo = replaceLeaves(await referenceCatalog(), GERMAN_REQUIRED);
    const { instance, ready } = createI18n({
      defaultLocale: UNSHIPPED_LOCALE,
      overrides: { [UNSHIPPED_LOCALE]: { admigo } },
    });
    await ready;

    expect(instance.t(($) => $.validation.required)).toBe(GERMAN_REQUIRED);
  });

  it("should_use_shipped_language_catalog_when_default_locale_has_a_region", async () => {
    const { instance, ready } = createI18n({ defaultLocale: REGIONAL_LOCALE });

    await ready;

    expect(instance.t(($) => $.validation.required)).toBe(SHIPPED_REQUIRED);
  });

  it("should_use_shipped_language_catalog_when_active_locale_has_a_region", async () => {
    const config = { locales: ["en", OTHER_REGIONAL_LOCALE], locale: OTHER_REGIONAL_LOCALE };
    const { instance, ready } = createI18n(config);

    await ready;

    expect(instance.getResourceBundle(OTHER_REGIONAL_LOCALE, "admigo")).toMatchObject({
      validation: { required: SHIPPED_REQUIRED },
    });
  });

  it("should_reject_config_when_default_locale_is_not_listed", () => {
    const config = { defaultLocale: "en", locales: ["fr"] };

    expect(() => createI18n(config)).toThrow(/must include the default locale "en"/);
  });

  it("should_pick_preferred_locale_when_it_is_configured", () => {
    const config = { locales: ["en", PSEUDO_LOCALE] };

    const setup = createI18n(config, [PSEUDO_LOCALE, "en-US"]);

    expect(setup.locale).toBe(PSEUDO_LOCALE);
  });

  it("should_expand_and_accent_text_when_locale_is_pseudo", async () => {
    const plain = createI18n();
    const pseudo = createI18n({ locales: ["en", PSEUDO_LOCALE], locale: PSEUDO_LOCALE });
    await Promise.all([plain.ready, pseudo.ready]);

    const text = plain.instance.t(($) => $.validation.uniqueItems);
    const accented = pseudo.instance.t(($) => $.validation.uniqueItems);

    expect(accented.length).toBeGreaterThanOrEqual(Math.ceil(text.length * PSEUDO_GROWTH));
    expect(accented).not.toMatch(/[a-z]{2}/);
  });

  it("should_keep_icu_arguments_when_locale_is_pseudo", async () => {
    const { instance, ready } = createI18n({
      locales: ["en", PSEUDO_LOCALE],
      locale: PSEUDO_LOCALE,
    });
    await ready;

    const message = instance.t(($) => $.validation.minLength, { limit: MIN_LENGTH });

    expect(message).toContain(String(MIN_LENGTH));
    expect(message).not.toContain("{");
  });

  it("should_accept_locale_when_casing_differs_from_locales", () => {
    const config = { locales: ["en", "en-US"], locale: "en-us" };

    const setup = createI18n(config);

    expect(setup.locale).toBe("en-US");
  });

  it("should_apply_overrides_when_locale_key_casing_differs", async () => {
    const { instance, ready } = createI18n({
      locales: ["en", "en-US"],
      locale: "en-US",
      overrides: { "en-us": { admigo: { validation: { required: OVERRIDDEN_REQUIRED } } } },
    });
    await ready;

    expect(instance.getResource("en-US", "admigo", "validation.required")).toBe(
      OVERRIDDEN_REQUIRED,
    );
  });

  it("should_reject_config_when_overrides_name_unlisted_locale", () => {
    const config = { overrides: { fr: { admigo: { validation: { required: "Requis" } } } } };

    expect(() => createI18n(config)).toThrow(/overrides.*"fr".*not one of i18n.locales/);
  });

  it("should_reject_config_when_currency_is_unknown", () => {
    const config = { currency: "DOLLARS" };

    expect(() => createI18n(config)).toThrow(/currency "DOLLARS"/);
  });
});
