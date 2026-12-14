import { TZDate, tzOffset } from "@date-fns/tz";
import type { Chrono } from "chrono-node";
import { addDays, format, isValid, parse } from "date-fns";

export type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type HourCycle = 12 | 24;

type Unit = "day" | "month" | "year";
type Piece = { readonly unit: Unit; readonly token?: string } | { readonly literal: string };

export interface DayTokens {
  readonly day: string;
  readonly month: string;
  readonly monthName: string;
  readonly year: string;
}

export interface InstantParts {
  readonly day: string;
  readonly time: string;
}

export interface DateEntry {
  readonly locale: string;
  readonly timeZone: string;
  readonly weekStartsOn: WeekDay;
  readonly hourCycle: HourCycle;
  readonly placeholder: (tokens: DayTokens) => string;
  readonly formatDay: (day: string) => string;
  readonly loadNatural: () => Promise<void>;
  readonly parseDay: (text: string, now?: Date) => string | undefined;
  readonly formatTime: (time: string) => string;
  readonly formatInstant: (instant: string) => string;
  readonly parseInstant: (text: string, now?: Date, time?: string) => string | undefined;
  readonly splitInstant: (instant: string) => InstantParts;
  readonly joinInstant: (day: string, time: string) => string;
  readonly today: (now?: Date) => string;
  readonly shiftDay: (day: string, days: number) => string;
  readonly zoneName: (now?: Date) => string;
}

const ISO_DAY = "yyyy-MM-dd";
const ISO_DAY_TEXT = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const SAMPLE = new Date(Date.UTC(2026, 10, 22));
const TOKEN: Readonly<Record<Unit, string>> = { day: "dd", month: "MM", year: "yyyy" };
const DIGITS = /\d+/g;
const NAMED_MONTH = 3;
const TIME_TEXT = /^(\d{1,2})(?:[:.h](\d{2}))?\s*([ap])?\.?\s*m?\.?$/i;
const TWO_DIGIT_YEAR = 100;
const CENTURY = 2000;
const NOON = 12;
const SUNDAY = 7;
const DEFAULT_WEEK_START: WeekDay = 1;
const MIDNIGHT = "00:00";
const UTC = "UTC";
const UTC_ZONES: ReadonlySet<string> = new Set([UTC, "Etc/UTC", "Etc/GMT"]);

const NATURAL: Readonly<Record<string, () => Promise<{ readonly casual: Chrono }>>> = {
  en: () => import("chrono-node/en"),
  de: () => import("chrono-node/de"),
  fr: () => import("chrono-node/fr"),
  ja: () => import("chrono-node/ja"),
  pt: () => import("chrono-node/pt"),
  nl: () => import("chrono-node/nl"),
  zh: () => import("chrono-node/zh"),
  ru: () => import("chrono-node/ru"),
  es: () => import("chrono-node/es"),
  uk: () => import("chrono-node/uk"),
  it: () => import("chrono-node/it"),
  sv: () => import("chrono-node/sv"),
  fi: () => import("chrono-node/fi"),
  vi: () => import("chrono-node/vi"),
  id: () => import("chrono-node/id"),
};
const FALLBACK_LANGUAGE = "en";
const naturals = new Map<string, Chrono>();

function pieces(locale: string): readonly Piece[] {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  })
    .formatToParts(SAMPLE)
    .flatMap((part): Piece[] => {
      if (part.type === "day" || part.type === "month" || part.type === "year") {
        return [{ unit: part.type }];
      }
      return part.type === "literal" ? [{ literal: part.value }] : [];
    });
}

function patternPieces(pattern: string): readonly Piece[] {
  const result: Piece[] = [];
  for (const match of pattern.matchAll(/d+|M+|y+|'[^']*'|[^dMy']+/g)) {
    const text = match[0];
    if (text.startsWith("d")) result.push({ unit: "day", token: text });
    else if (text.startsWith("M")) result.push({ unit: "month", token: text });
    else if (text.startsWith("y")) result.push({ unit: "year", token: text });
    else result.push({ literal: text.startsWith("'") ? text.slice(1, -1) : text });
  }
  return result;
}

function quoted(literal: string): string {
  return /[a-z]/i.test(literal) ? `'${literal.replaceAll("'", "''")}'` : literal;
}

function weekStart(locale: string): WeekDay {
  const info = new Intl.Locale(locale) as Intl.Locale & {
    readonly getWeekInfo?: () => { readonly firstDay: number };
    readonly weekInfo?: { readonly firstDay: number };
  };
  const firstDay = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay;
  if (firstDay === undefined) return DEFAULT_WEEK_START;
  const day = firstDay % SUNDAY;
  return day === 0 || day === 1 || day === 2 || day === 3 || day === 4 || day === 5 || day === 6
    ? day
    : DEFAULT_WEEK_START;
}

function hourCycleOf(locale: string): HourCycle {
  const cycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
  return cycle === "h11" || cycle === "h12" ? 12 : 24;
}

function calendarDay(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return date.toISOString().slice(0, ISO_DAY.length);
}

function fullYear(text: string): number {
  const year = Number(text);
  return text.length <= 2 && year < TWO_DIGIT_YEAR ? CENTURY + year : year;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function clock(hour: number, minute: number): string {
  return `${pad(hour)}:${pad(minute)}`;
}

function typedTime(text: string): string | undefined {
  const match = TIME_TEXT.exec(text.trim());
  if (match === null) return undefined;
  let hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  const period = match[3]?.toLowerCase();
  if (period !== undefined) {
    if (hour < 1 || hour > NOON) return undefined;
    hour = (hour % NOON) + (period === "p" ? NOON : 0);
  }
  return hour < 24 && minute < 60 ? clock(hour, minute) : undefined;
}

function naturalLanguage(locale: string): string {
  const language = new Intl.Locale(locale).language;
  return Object.hasOwn(NATURAL, language) ? language : FALLBACK_LANGUAGE;
}

async function loadNatural(language: string): Promise<void> {
  const load = NATURAL[language];
  if (naturals.has(language) || load === undefined) return;
  naturals.set(language, (await load()).casual);
}

export interface EntryOptions {
  readonly pattern?: string;
  readonly hour12?: boolean;
}

interface EntryLayout {
  readonly order: readonly Piece[];
  readonly units: readonly Unit[];
  readonly named: boolean;
  readonly pattern: string;
  readonly hourCycle: HourCycle;
  readonly timeFormat: Intl.DateTimeFormat;
}

function entryLayout(regional: string, options: EntryOptions): EntryLayout {
  const order = options.pattern === undefined ? pieces(regional) : patternPieces(options.pattern);
  const units = order.flatMap((piece) => ("unit" in piece ? [piece.unit] : []));
  const named = order.some(
    (piece) =>
      "unit" in piece && piece.unit === "month" && (piece.token?.length ?? 0) >= NAMED_MONTH,
  );
  const pattern = order
    .map((piece) => {
      if (!("unit" in piece)) return quoted(piece.literal);
      return named && piece.token !== undefined ? piece.token : TOKEN[piece.unit];
    })
    .join("");
  const hourCycle: HourCycle =
    options.hour12 === undefined ? hourCycleOf(regional) : options.hour12 ? 12 : 24;
  const timeFormat = new Intl.DateTimeFormat(regional, {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: hourCycle === 12 ? "h12" : "h23",
    timeZone: "UTC",
  });
  return { order, units, named, pattern, hourCycle, timeFormat };
}

function zoneNameOf(locale: string, timeZone: string, now: Date): string {
  return UTC_ZONES.has(timeZone)
    ? UTC
    : (new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "shortOffset" })
        .formatToParts(now)
        .find((part) => part.type === "timeZoneName")?.value ?? timeZone);
}

export function dateEntry(
  locale: string,
  timeZone: string,
  regional: string = locale,
  options: EntryOptions = {},
): DateEntry {
  const { order, units, named, pattern, hourCycle, timeFormat } = entryLayout(regional, options);
  const language = naturalLanguage(locale);

  const today = (now: Date = new Date()): string => format(new TZDate(now, timeZone), ISO_DAY);

  const numericDay = (text: string, now: Date): string | undefined => {
    const iso = ISO_DAY_TEXT.exec(text);
    if (iso !== null) return calendarDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (!/^[\d\s./\-,]+$/.test(text)) return undefined;
    const numbers = text.match(DIGITS) ?? [];
    const yearless = numbers.length === 2;
    if (numbers.length !== 3 && !yearless) return undefined;
    const used = yearless ? units.filter((unit) => unit !== "year") : units;
    const value = (unit: Unit): string | undefined => numbers[used.indexOf(unit)];
    const year = yearless ? today(now).slice(0, 4) : value("year");
    const month = value("month");
    const day = value("day");
    if (year === undefined || month === undefined || day === undefined) return undefined;
    return calendarDay(fullYear(year), Number(month), Number(day));
  };

  const spelledDay = (text: string, now: Date): string | undefined => {
    if (!named) return undefined;
    const date = parse(text, pattern, now);
    return isValid(date) ? format(date, ISO_DAY) : undefined;
  };

  const reference = (now: Date) => ({ instant: now, timezone: tzOffset(timeZone, now) });

  const naturalParts = (
    text: string,
    now: Date,
  ): { readonly day: string; readonly time?: string } | undefined => {
    const [result] =
      naturals.get(language)?.parse(text, reference(now), { forwardDate: true }) ?? [];
    if (result === undefined) return undefined;
    const { start } = result;
    const day = calendarDay(start.get("year") ?? 0, start.get("month") ?? 0, start.get("day") ?? 0);
    if (day === undefined) return undefined;
    if (!start.isCertain("hour")) return { day };
    return { day, time: clock(start.get("hour") ?? 0, start.get("minute") ?? 0) };
  };

  const parseDay = (text: string, now: Date = new Date()): string | undefined => {
    const trimmed = text.trim();
    if (trimmed === "") return undefined;
    return numericDay(trimmed, now) ?? spelledDay(trimmed, now) ?? naturalParts(trimmed, now)?.day;
  };

  const joinInstant = (day: string, time: string): string => {
    const [year, month, date] = day.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    const zoned = new TZDate(
      year ?? 0,
      (month ?? 1) - 1,
      date ?? 1,
      hour ?? 0,
      minute ?? 0,
      timeZone,
    );
    return new Date(zoned.getTime()).toISOString();
  };

  const splitInstant = (instant: string): InstantParts => {
    const zoned = new TZDate(new Date(instant).getTime(), timeZone);
    return { day: format(zoned, ISO_DAY), time: format(zoned, "HH:mm") };
  };

  const formatDay = (day: string): string => {
    const date = parse(day, ISO_DAY, SAMPLE);
    return isValid(date) ? format(date, pattern) : day;
  };

  const formatTime = (time: string): string => {
    const [hour, minute] = time.split(":").map(Number);
    return timeFormat
      .format(new Date(Date.UTC(2026, 0, 1, hour ?? 0, minute ?? 0)))
      .replace(/[\u202f\u00a0]/gu, " ");
  };

  const parseInstant = (
    text: string,
    now: Date = new Date(),
    time: string = MIDNIGHT,
  ): string | undefined => {
    const trimmed = text.trim();
    if (trimmed === "") return undefined;
    const split = /^(\S+)(?:[\s,]+(.+))?$/.exec(trimmed);
    const day = split?.[1] === undefined ? undefined : numericDay(split[1], now);
    if (day !== undefined) {
      const clockText = split?.[2];
      if (clockText === undefined) return joinInstant(day, time);
      const typed = typedTime(clockText);
      return typed === undefined ? undefined : joinInstant(day, typed);
    }
    const spoken = naturalParts(trimmed, now);
    return spoken === undefined ? undefined : joinInstant(spoken.day, spoken.time ?? time);
  };

  return {
    locale,
    timeZone,
    weekStartsOn: weekStart(regional),
    hourCycle,
    placeholder: (tokens) =>
      order
        .map((piece) => {
          if (!("unit" in piece)) return piece.literal;
          return named && piece.unit === "month" ? tokens.monthName : tokens[piece.unit];
        })
        .join(""),
    formatDay,
    loadNatural: () => loadNatural(language),
    parseDay,
    formatTime,
    formatInstant: (instant) => {
      const date = new Date(instant);
      if (Number.isNaN(date.getTime())) return instant;
      const parts = splitInstant(instant);
      return `${formatDay(parts.day)} ${formatTime(parts.time)}`;
    },
    parseInstant,
    splitInstant,
    joinInstant,
    today,
    zoneName: (now = new Date()) => zoneNameOf(locale, timeZone, now),
    shiftDay: (day, days) => format(addDays(parse(day, ISO_DAY, SAMPLE), days), ISO_DAY),
  };
}
