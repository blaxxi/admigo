import { memoize } from "es-toolkit/function";
const LOCALE_NAME = /(^|_)(locale|language|lang)(_?code)?$/i;
const LANGUAGE_CODE = /^[a-z]{2,3}([-_][a-z0-9]{2,8})*$/i;

export function isLocaleName(name: string): boolean {
  return LOCALE_NAME.test(name);
}

export function isLanguageCode(value: string): boolean {
  return LANGUAGE_CODE.test(value);
}

export function languageName(language: string): (code: string) => string {
  const names = new Intl.DisplayNames(language, { type: "language", fallback: "none" });
  return (code) => {
    try {
      return names.of(code) ?? code;
    } catch {
      return code;
    }
  };
}

export function timeZoneName(language: string): (zone: string) => string {
  return (zone) => {
    try {
      const generic = new Intl.DateTimeFormat(language, {
        timeZone: zone,
        timeZoneName: "longGeneric",
      })
        .formatToParts(0)
        .find((part) => part.type === "timeZoneName")?.value;
      const city = zone.split("/").at(-1)?.replaceAll("_", " ") ?? zone;
      return generic === undefined ? zone : `${city} (${generic})`;
    } catch {
      return zone;
    }
  };
}

const listFormat = memoize(
  ([language, options]: readonly [string, Intl.ListFormatOptions | undefined]) =>
    new Intl.ListFormat(language, options),
  { getCacheKey: ([language, options]) => `${language} ${JSON.stringify(options)}` },
);

const pluralRules = memoize((language: string) => new Intl.PluralRules(language));

export function listText(
  language: string,
  items: readonly string[],
  options?: Intl.ListFormatOptions,
): string {
  return listFormat([language, options]).format(items);
}

export function pluralOf(language: string, count: number): Intl.LDMLPluralRule {
  return pluralRules(language).select(count);
}
