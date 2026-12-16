import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { createAdmin } from "@admigo/core";
import { match } from "@formatjs/intl-localematcher";
import i18next from "i18next";
import type { i18n as I18n } from "i18next";
import ICU from "i18next-icu";
import { loadShippedCatalog, shippedLocales } from "./catalogs";
import { VALIDATION_CODES } from "./messages";
import type {
  AdmigoMessages,
  I18nConfig,
  LocaleOverrides,
  MessageTree,
  ValidationCode,
} from "./messages";
import { numberFormat } from "@/shared/lib/format/number-format";

type FormIssue = Parameters<
  NonNullable<NonNullable<Parameters<typeof createAdmin>[1]>["formatIssue"]>
>[0];

export type MessageSelector = ($: AdmigoMessages) => string;
export type MessageValues = Readonly<Record<string, string | number>>;

export interface I18nSetup {
  readonly instance: I18n;
  readonly ready: Promise<void>;
  readonly locale: string;
  readonly locales: readonly string[];
  readonly currency: string;
}

export const PSEUDO_LOCALE = "en-XA";
const DEFAULT_LOCALE = "en";
const DEFAULT_CURRENCY = "USD";
const ADMIGO = "admigo";
const APP = "app";

function isMessageTree(value: unknown): value is MessageTree {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((child) => typeof child === "string" || isMessageTree(child))
  );
}

function leafKeys(tree: MessageTree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [`${prefix}${key}`] : leafKeys(value, `${prefix}${key}.`),
  );
}

function canonical(locale: string): string {
  const [canonicalLocale = locale] = Intl.getCanonicalLocales(locale);
  return canonicalLocale;
}

export function configuredLocale(
  config: I18nConfig,
  locale: string | undefined,
): string | undefined {
  if (locale === undefined) return undefined;
  try {
    const wanted = canonical(locale);
    const locales = Intl.getCanonicalLocales([
      ...(config.locales ?? [config.defaultLocale ?? DEFAULT_LOCALE]),
    ]);
    return locales.includes(wanted) ? wanted : undefined;
  } catch {
    return undefined;
  }
}

function resolveConfig(config: I18nConfig, preferred: readonly string[]) {
  const defaultLocale = canonical(config.defaultLocale ?? DEFAULT_LOCALE);
  const locales = Intl.getCanonicalLocales([...(config.locales ?? [defaultLocale])]);
  if (!locales.includes(defaultLocale)) {
    throw new Error(`i18n.locales must include the default locale "${defaultLocale}".`);
  }
  const requested = config.locale === undefined ? undefined : canonical(config.locale);
  if (requested !== undefined && !locales.includes(requested)) {
    throw new Error(`i18n.locale "${config.locale}" is not one of i18n.locales.`);
  }
  const overrides: Record<string, LocaleOverrides> = {};
  for (const [key, value] of Object.entries(config.overrides ?? {})) {
    const locale = canonical(key);
    if (!locales.includes(locale)) {
      throw new Error(`i18n.overrides names "${key}", which is not one of i18n.locales.`);
    }
    overrides[locale] = value;
  }
  const currency = config.currency ?? DEFAULT_CURRENCY;
  if (!Intl.supportedValuesOf("currency").includes(currency)) {
    throw new Error(`i18n.currency "${currency}" is not an ISO 4217 currency code.`);
  }
  const locale = requested ?? match([...preferred], locales, defaultLocale);
  return { defaultLocale, locale, locales, overrides, currency };
}

async function assertComplete(locale: string, catalog: MessageTree): Promise<void> {
  const [reference] = shippedLocales();
  const shape = reference === undefined ? undefined : await loadShippedCatalog(reference);
  const present = new Set(leafKeys(catalog));
  const missing = shape === undefined ? [] : leafKeys(shape).filter((key) => !present.has(key));
  if (missing.length > 0) {
    throw new Error(
      `No shipped admigo catalog for the default locale "${locale}". Pass a complete one in i18n.overrides["${locale}"].admigo; missing keys: ${missing.join(", ")}.`,
    );
  }
}

async function admigoCatalog(
  instance: I18n,
  locale: string,
  defaultLocale: string,
): Promise<MessageTree | undefined> {
  if (locale !== PSEUDO_LOCALE) return loadShippedCatalog(locale);
  const base: unknown = instance.getResourceBundle(defaultLocale, ADMIGO);
  if (!isMessageTree(base)) return undefined;
  const { pseudoLocalize } = await import("./pseudo");
  return pseudoLocalize(base);
}

async function addLocale(
  instance: I18n,
  locale: string,
  defaultLocale: string,
  overrides: LocaleOverrides | undefined,
): Promise<void> {
  const shipped = await admigoCatalog(instance, locale, defaultLocale);
  const custom = structuredClone(overrides?.admigo ?? {});
  if (locale === defaultLocale && shipped === undefined) {
    await assertComplete(locale, isMessageTree(custom) ? custom : {});
  }
  instance.addResourceBundle(locale, ADMIGO, shipped ?? {}, true, true);
  instance.addResourceBundle(locale, ADMIGO, custom, true, true);
  instance.addResourceBundle(locale, APP, structuredClone(overrides?.app ?? {}), true, true);
}

function keepUnparsableMessage(_error: Error, _key: string, message: string): string {
  return message;
}

export function createI18n(config: I18nConfig = {}, preferred: readonly string[] = []): I18nSetup {
  const { defaultLocale, locale, locales, overrides, currency } = resolveConfig(config, preferred);
  const instance = i18next.createInstance();
  void instance.use(new ICU({ parseErrorHandler: keepUnparsableMessage })).init({
    lng: locale,
    fallbackLng: defaultLocale,
    ns: [ADMIGO, APP],
    defaultNS: ADMIGO,
    resources: {},
    partialBundledLanguages: true,
    initAsync: false,
    interpolation: { escapeValue: false },
  });
  const ready = (async () => {
    await addLocale(instance, defaultLocale, defaultLocale, overrides[defaultLocale]);
    if (locale !== defaultLocale) {
      await addLocale(instance, locale, defaultLocale, overrides[locale]);
    }
  })();
  return { instance, ready, locale, locales, currency };
}

let active: I18n | undefined;

export function activateI18n(instance: I18n): void {
  active = instance;
}

export function deactivateI18n(instance: I18n): void {
  if (active === instance) active = undefined;
}

function isValidationCode(code: string): code is ValidationCode {
  return VALIDATION_CODES.some((known) => known === code);
}

const KIBIBYTE = 1024;
const MEBIBYTE = KIBIBYTE * KIBIBYTE;

export function fileSize(bytes: number, locale: string): string {
  const mega = bytes >= MEBIBYTE;
  return numberFormat(locale, {
    style: "unit",
    unit: mega ? "megabyte" : "kilobyte",
    maximumFractionDigits: 1,
  }).format(bytes / (mega ? MEBIBYTE : KIBIBYTE));
}

function typeName(entry: string): string {
  const type = entry.trim();
  if (type.startsWith(".")) return type.slice(1).toUpperCase();
  const [major = type, minor = ""] = type.split("/");
  if (minor === "*" || minor === "") return major;
  return (minor.split(/[.+]/).at(-1) ?? minor).replace(/^x-/, "").toUpperCase();
}

function issueParams(issue: FormIssue, locale: string): FormIssue["params"] {
  const { limit, types } = issue.params;
  if (issue.code === "maxBytes" && typeof limit === "number")
    return { size: fileSize(limit, locale) };
  if (issue.code === "fileType" && typeof types === "string") {
    const names = [...new Set(types.split(",").map(typeName))];
    return { types: new Intl.ListFormat(locale, { type: "disjunction" }).format(names) };
  }
  return issue.params;
}

export function formatIssue(issue: FormIssue): string {
  if (active === undefined) return issue.code;
  const code = isValidationCode(issue.code) ? issue.code : "custom";
  return String(active.t(($) => $.validation[code], issueParams(issue, active.language)));
}

export function translate(text: MessageSelector, values: MessageValues = {}): string {
  if (active === undefined) {
    throw new Error("translate needs a mounted LocaleProvider.");
  }
  return String(active.t(text, values));
}

export function useTranslate(): typeof translate {
  const { t } = useTranslation();
  return useCallback(
    (text: MessageSelector, values: MessageValues = {}) => String(t(text, values)),
    [t],
  );
}
