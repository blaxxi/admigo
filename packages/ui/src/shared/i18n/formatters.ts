import { memoize } from "es-toolkit";
import {
  browserZone,
  clockFormatter,
  dateFormatter,
  fullDateFormatter,
  listDateFormatter,
  periodFormatter,
  monthDayFormatter,
  relativeDateFormatter,
} from "@/shared/lib/format/date";
import type { DateInput } from "@/shared/lib/format/date";
import { dateEntry } from "@/shared/lib/format/date-entry";
import type { DateEntry } from "@/shared/lib/format/date-entry";
import { languageName, timeZoneName } from "@/shared/lib/format/language";
import { moneyFormatter, moneyParts } from "@/shared/lib/format/money";
import { numberFormat } from "@/shared/lib/format/number-format";
import type { NumberFormat } from "@/shared/lib/format/number-format";
import type { MoneyInput, MoneyOptions, MoneyParts, MoneySign } from "@/shared/lib/format/money";
import {
  countFormatter,
  durationFormatter,
  numberFormatter,
  percentFormatter,
} from "@/shared/lib/format/number";
import { defaultPhoneCountry, preferredPhoneCountries } from "@/shared/lib/format/phone";
import type { PhoneCountry } from "@/shared/lib/format/phone";
import { formatLocale, regionalLocale } from "./region";

export interface FormatOptions {
  readonly locale?: string;
  readonly date?: string;
  readonly dateTime?: string;
  readonly hour12?: boolean;
  readonly currency?: string;
  readonly currencyDisplay?: MoneyOptions["display"];
  readonly numberGrouping?: boolean;
  readonly timeZone?: string;
}

export type FormatSetting = "browser" | FormatOptions;

export interface Formatters {
  readonly locale: string;
  readonly currency: string;
  readonly timeZone: string;
  readonly foreignZone: boolean;
  readonly fixedDate: boolean;
  readonly entry: DateEntry;
  readonly patternEntry: (pattern: string) => DateEntry;
  readonly phoneCountry: PhoneCountry;
  readonly preferredCountries: readonly PhoneCountry[];
  readonly number: ReturnType<typeof numberFormatter>;
  readonly numberFormat: (options?: Intl.NumberFormatOptions) => NumberFormat;
  readonly dateFormat: (options: Intl.DateTimeFormatOptions) => Intl.DateTimeFormat;
  readonly count: (value: number) => string;
  readonly money: ReturnType<typeof moneyFormatter>;
  readonly moneyParts: (
    value: MoneyInput,
    currency?: string,
    digits?: number,
    sign?: MoneySign,
  ) => MoneyParts;
  readonly moneyIn: (
    value: MoneyInput,
    currency: string,
    digits?: number,
    sign?: MoneySign,
  ) => string;
  readonly percent: ReturnType<typeof percentFormatter>;
  readonly duration: ReturnType<typeof durationFormatter>;
  readonly date: ReturnType<typeof dateFormatter>;
  readonly dateTime: ReturnType<typeof dateFormatter>;
  readonly patterned: (
    value: DateInput,
    pattern: string,
    options: { readonly time: boolean; readonly seconds?: boolean },
  ) => string;
  readonly clock: ReturnType<typeof clockFormatter>;
  readonly monthDay: ReturnType<typeof monthDayFormatter>;
  readonly relative: ReturnType<typeof relativeDateFormatter>;
  readonly listDate: ReturnType<typeof listDateFormatter>;
  readonly listDateTime: ReturnType<typeof listDateFormatter>;
  readonly fullDate: ReturnType<typeof fullDateFormatter>;
  readonly fullDateTime: ReturnType<typeof fullDateFormatter>;
  readonly period: ReturnType<typeof periodFormatter>;
  readonly language: ReturnType<typeof languageName>;
  readonly zone: ReturnType<typeof timeZoneName>;
}

export interface FormatterInput {
  readonly locale: string;
  readonly currency: string;
  readonly browser: readonly string[];
  readonly format?: FormatSetting;
  readonly phoneCountry?: string;
  readonly preferredCountries?: readonly string[];
}

function blended(language: string, region: string): string {
  try {
    const target = new Intl.Locale(region).region;
    if (target === undefined) return region;
    return new Intl.Locale(new Intl.Locale(language).language, { region: target }).toString();
  } catch {
    return region;
  }
}

export function createFormatters(input: FormatterInput): Formatters {
  const fixed = input.format === undefined || input.format === "browser" ? undefined : input.format;
  const regional = regionalLocale(input.locale, input.browser);
  const typed = formatLocale(input.locale, input.browser);
  const numbers = fixed?.locale ?? regional;
  const locale = fixed?.locale === undefined ? regional : blended(input.locale, fixed.locale);
  const currency = fixed?.currency ?? input.currency;
  const ungrouped = fixed?.numberGrouping === false;
  const grouping = ungrouped ? { grouping: false } : {};
  const money = { ...grouping, ...(fixed?.currencyDisplay && { display: fixed.currencyDisplay }) };
  const clock = fixed?.hour12 === undefined ? {} : { hour12: fixed.hour12 };
  const phoneCountry = defaultPhoneCountry(locale, input.phoneCountry);
  const localZone = browserZone();
  const timeZone = fixed?.timeZone ?? localZone;
  const day = { time: false, timeZone, ...clock, ...(fixed?.date && { pattern: fixed.date }) };
  const instant = {
    time: true,
    timeZone,
    ...clock,
    ...(fixed?.dateTime && { pattern: fixed.dateTime }),
  };
  const entries = new Map<string, DateEntry>();
  const keyed = { getCacheKey: (options?: object) => JSON.stringify(options ?? {}) };
  return {
    locale,
    currency,
    timeZone,
    foreignZone: timeZone !== localZone,
    fixedDate: fixed?.date !== undefined,
    entry: dateEntry(locale, timeZone, fixed?.locale ?? (fixed?.date ? locale : typed), {
      ...(fixed?.date && { pattern: fixed.date }),
      ...clock,
    }),
    patternEntry: (pattern) => {
      const known = entries.get(pattern);
      if (known !== undefined) return known;
      const made = dateEntry(locale, timeZone, locale, { pattern, ...clock });
      entries.set(pattern, made);
      return made;
    },
    phoneCountry,
    preferredCountries: preferredPhoneCountries(phoneCountry, input.preferredCountries),
    number: numberFormatter(numbers, grouping),
    numberFormat: memoize(
      (options?: Intl.NumberFormatOptions) =>
        numberFormat(numbers, { ...options, ...(ungrouped && { useGrouping: false }) }),
      keyed,
    ),
    dateFormat: memoize(
      (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, { ...clock, ...options }),
      keyed,
    ),
    count: countFormatter(numbers, grouping),
    money: moneyFormatter(numbers, currency, money),
    moneyParts: (value, code, digits, sign) =>
      moneyParts(numbers, code ?? currency, value, {
        ...money,
        ...(digits === undefined ? {} : { digits }),
        ...(sign === undefined ? {} : { sign }),
      }),
    moneyIn: (value, code, digits, sign) =>
      moneyFormatter(numbers, code, {
        ...money,
        ...(digits === undefined ? {} : { digits }),
        ...(sign === undefined ? {} : { sign }),
      })(value),
    percent: percentFormatter(numbers, grouping),
    duration: durationFormatter(locale),
    date: dateFormatter(locale, day),
    dateTime: dateFormatter(locale, instant),
    patterned: (value, pattern, { time, seconds }) =>
      dateFormatter(locale, { time, timeZone, pattern })(value, { seconds: seconds === true }),
    clock: clockFormatter(locale, { timeZone, ...clock }),
    monthDay: monthDayFormatter(locale, timeZone),
    relative: relativeDateFormatter(locale),
    listDate: listDateFormatter(locale, day),
    listDateTime: listDateFormatter(locale, instant),
    fullDate: fullDateFormatter(locale, { time: false, timeZone, ...clock }),
    fullDateTime: fullDateFormatter(locale, { time: true, timeZone, ...clock }),
    period: periodFormatter(locale),
    language: languageName(locale),
    zone: timeZoneName(locale),
  };
}
