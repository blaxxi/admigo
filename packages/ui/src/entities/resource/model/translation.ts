import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { filledText } from "@/shared/lib";

export interface Translated {
  readonly text: string;
  readonly locale: string;
  readonly fallback: boolean;
}

export interface LocaleState {
  readonly locale: string;
  readonly filled: boolean;
  readonly outdated: boolean;
  readonly review: boolean;
}

export interface LocaleMarks {
  readonly outdated?: ReadonlySet<string>;
  readonly review?: ReadonlySet<string>;
}

export interface PlaceholderIssues {
  readonly missing: readonly string[];
  readonly extra: readonly string[];
}

export interface LocaleProgress {
  readonly filled: number;
  readonly total: number;
  readonly locales: readonly LocaleState[];
}

export function translated(value: unknown, locale: string, source: string): Translated | undefined {
  const plain = filledText(value);
  if (plain !== undefined) return { text: plain, locale: source, fallback: false };
  if (!isRecord(value)) return undefined;
  const wanted = filledText(value[locale]);
  if (wanted !== undefined) return { text: wanted, locale, fallback: false };
  const order = [source, ...Object.keys(value).filter((key) => key !== source)];
  for (const candidate of order) {
    const text = filledText(value[candidate]);
    if (text !== undefined) return { text, locale: candidate, fallback: true };
  }
  return undefined;
}

export function sourceLocale(field: FieldDef): string | undefined {
  return field.locales?.[0];
}

export function localeProgress(
  field: FieldDef,
  value: unknown,
  marks: LocaleMarks = {},
): LocaleProgress {
  const entries = isRecord(value) ? value : {};
  const locales = (field.locales ?? []).map((locale) => ({
    locale,
    filled: filledText(entries[locale]) !== undefined,
    outdated: marks.outdated?.has(locale) === true,
    review: marks.review?.has(locale) === true,
  }));
  return {
    filled: locales.filter((state) => state.filled).length,
    total: locales.length,
    locales,
  };
}

export function contentLocales(defs: readonly ResourceDef[]): readonly string[] {
  const seen = new Set<string>();
  for (const def of defs) {
    for (const field of def.fields) {
      if (field.type === "translatable") field.locales?.forEach((locale) => seen.add(locale));
    }
  }
  return [...seen];
}

export function outdatedLocales(
  field: FieldDef,
  original: unknown,
  current: unknown,
): ReadonlySet<string> {
  const source = sourceLocale(field);
  if (source === undefined || !isRecord(original) || !isRecord(current)) {
    return new Set();
  }
  if (filledText(original[source]) === filledText(current[source])) return new Set();
  return new Set(
    (field.locales ?? []).filter(
      (locale) =>
        locale !== source &&
        filledText(current[locale]) !== undefined &&
        current[locale] === original[locale],
    ),
  );
}

const PLACEHOLDER =
  /\{\s*[A-Za-z_][\w.]*(?=\s*[,}])|%(?:\d+\$)?[-+0#]*\d*(?:\.\d+)?[sdifuxXoeEgGcp@]|<\/?[A-Za-z][\w-]*/gu;

function placeholderList(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => {
    const token = match[0];
    if (token.startsWith("{")) return `{${token.slice(1).trim()}}`;
    if (token.startsWith("<")) return `${token.toLowerCase()}>`;
    return token;
  });
}

function without(items: readonly string[], taken: readonly string[]): string[] {
  const left = [...taken];
  return items.filter((item) => {
    const index = left.indexOf(item);
    if (index === -1) return true;
    left.splice(index, 1);
    return false;
  });
}

export function placeholderIssues(source: string, target: string): PlaceholderIssues {
  const wanted = [...new Set(placeholderList(source))];
  const given = [...new Set(placeholderList(target))];
  return { missing: without(wanted, given), extra: without(given, wanted) };
}

function folded(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

export function matchedLocale(
  field: FieldDef,
  value: unknown,
  term: string,
  shown: string,
): { readonly locale: string; readonly text: string } | undefined {
  const wanted = folded(term.trim());
  if (wanted === "" || !isRecord(value)) return undefined;
  const hits = (text: unknown) => typeof text === "string" && folded(text).includes(wanted);
  const source = sourceLocale(field) ?? shown;
  const visible = filledText(value[shown]) === undefined ? source : shown;
  if (hits(value[visible])) return undefined;
  const locale = (field.locales ?? Object.keys(value)).find((candidate) => hits(value[candidate]));
  const text = locale === undefined ? undefined : filledText(value[locale]);
  return locale === undefined || text === undefined ? undefined : { locale, text };
}
