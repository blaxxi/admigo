import { TZDate } from "@date-fns/tz";
import { format as formatPattern, intlFormatDistance, isValid, parseISO } from "date-fns";
import { omit } from "es-toolkit";
import { numberFormat } from "./number-format";

export type DateInput = Date | string | number;

export interface ClockOptions {
  readonly seconds?: boolean;
}

interface DateOptions {
  readonly time: boolean;
  readonly timeZone?: string;
  readonly hour12?: boolean;
  readonly pattern?: string;
}

const CALENDAR_DATE = /^(\d{4}-\d{2}-\d{2})(?:T00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:?00)?)?$/;
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_OR_MONTH = /^\d{4}-\d{2}(?:-\d{2})?$/;

export function browserZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function zonedDate(text: string, timeZone: string | undefined): Date | undefined {
  const date = parseISO(text);
  if (!isValid(date)) return undefined;
  if (timeZone === undefined) return date;
  return DAY_OR_MONTH.test(text)
    ? new TZDate(date.getFullYear(), date.getMonth(), date.getDate(), timeZone)
    : new TZDate(date.getTime(), timeZone);
}

export function dayRangeFormatter(
  language: string,
  timeZone: string,
): (first: Date, last: Date) => string {
  const format = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });
  return (first, last) => format.formatRange(first, last);
}

function toDate(value: DateInput): Date {
  if (typeof value === "string") return parseISO(value);
  return value instanceof Date ? value : new Date(value);
}

function unreadable(value: DateInput): string {
  return typeof value === "string" ? value : "";
}

function absoluteDateFormatter(
  language: string,
  options: Intl.DateTimeFormatOptions,
): (value: DateInput) => string {
  const format = new Intl.DateTimeFormat(language, options);
  const calendar = new Intl.DateTimeFormat(language, {
    ...omit(options, ["timeStyle", "hour", "minute", "second"]),
    timeZone: "UTC",
  });
  const clock = options.timeStyle !== undefined || options.hour !== undefined;
  return (value) => {
    const day =
      typeof value === "string" && (!clock || DAY_ONLY.test(value))
        ? CALENDAR_DATE.exec(value)?.[1]
        : undefined;
    const date = day === undefined ? toDate(value) : parseISO(`${day}T00:00:00Z`);
    return isValid(date) ? (day === undefined ? format : calendar).format(date) : unreadable(value);
  };
}

const PATTERN_PARTS = /'(?:[^']|'')*'?|[^']+/g;
const MINUTES = /m+(?!.*m)/;
const QUOTE = "'";

function withSeconds(pattern: string): string {
  const parts = pattern.match(PATTERN_PARTS) ?? [];
  const plain = (part: string) => !part.startsWith(QUOTE);
  if (parts.some((part) => plain(part) && part.includes("s"))) return pattern;
  const last = parts.findLastIndex((part) => plain(part) && MINUTES.test(part));
  if (last === -1) return pattern;
  return parts
    .map((part, index) => (index === last ? part.replace(MINUTES, (run) => `${run}:ss`) : part))
    .join("");
}

function fixedFormatter(
  pattern: string,
  options: Pick<DateOptions, "time" | "timeZone">,
): (value: DateInput, clock?: ClockOptions) => string {
  const minutes = patternFormatter(pattern, options);
  const seconds = options.time ? patternFormatter(withSeconds(pattern), options) : minutes;
  return (value, clock) => (clock?.seconds === true ? seconds : minutes)(value);
}

export function patternFormatter(
  pattern: string,
  { time, timeZone = "UTC" }: Pick<DateOptions, "time" | "timeZone">,
): (value: DateInput) => string {
  return (value) => {
    const day =
      typeof value === "string" && (!time || DAY_ONLY.test(value))
        ? CALENDAR_DATE.exec(value)?.[1]
        : undefined;
    const date = day === undefined ? toDate(value) : parseISO(`${day}T00:00:00Z`);
    if (!isValid(date)) return unreadable(value);
    return formatPattern(new TZDate(date.getTime(), day === undefined ? timeZone : "UTC"), pattern);
  };
}

export function dateFormatter(
  language: string,
  { time, timeZone, hour12, pattern }: DateOptions,
): (value: DateInput, options?: ClockOptions) => string {
  if (pattern !== undefined) return fixedFormatter(pattern, { time, timeZone });
  const options = (timeStyle: "short" | "medium" | undefined) =>
    absoluteDateFormatter(language, {
      dateStyle: "medium",
      timeStyle,
      timeZone,
      ...(hour12 === undefined ? {} : { hour12 }),
    });
  const minutes = options(time ? "short" : undefined);
  const seconds = time ? options("medium") : minutes;
  return (value, clock) => (clock?.seconds === true ? seconds : minutes)(value);
}

export function clockFormatter(
  language: string,
  { timeZone, hour12 }: Pick<DateOptions, "timeZone" | "hour12">,
): (value: DateInput, options?: ClockOptions) => string {
  const shape = (second: boolean) =>
    new Intl.DateTimeFormat(language, {
      hour: "numeric",
      minute: "2-digit",
      ...(second ? { second: "2-digit" } : {}),
      ...(timeZone === undefined ? {} : { timeZone }),
      ...(hour12 === undefined ? {} : { hour12 }),
    });
  const minutes = shape(false);
  const seconds = shape(true);
  return (value, options) => {
    const date = toDate(value);
    if (!isValid(date)) return unreadable(value);
    return (options?.seconds === true ? seconds : minutes).format(date);
  };
}

export function monthDayFormatter(
  language: string,
  timeZone?: string,
): (value: DateInput) => string {
  return absoluteDateFormatter(language, {
    month: "short",
    day: "numeric",
    ...(timeZone === undefined ? {} : { timeZone }),
  });
}

export type PeriodUnit = "year" | "month" | "week" | "day";

export function periodFormatter(language: string): (value: DateInput, unit: PeriodUnit) => string {
  const formats: Readonly<Record<PeriodUnit, (value: DateInput) => string>> = {
    year: absoluteDateFormatter(language, { year: "numeric", timeZone: "UTC" }),
    month: absoluteDateFormatter(language, { month: "long", year: "numeric", timeZone: "UTC" }),
    week: absoluteDateFormatter(language, { dateStyle: "medium", timeZone: "UTC" }),
    day: absoluteDateFormatter(language, { dateStyle: "medium", timeZone: "UTC" }),
  };
  return (value, unit) => formats[unit](value);
}

export type RelativeStyle = "strict" | "day";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
type StrictUnit = readonly [Intl.RelativeTimeFormatUnit, number, number];
const YEAR: StrictUnit = ["year", 365 * DAY_MS, Number.POSITIVE_INFINITY];
const STRICT_UNITS: readonly StrictUnit[] = [
  ["second", 1000, 60],
  ["minute", MINUTE_MS, 60],
  ["hour", 60 * MINUTE_MS, 24],
  ["day", DAY_MS, 30],
  ["month", 30 * DAY_MS, 12],
  YEAR,
];

export interface RelativeOptions {
  readonly style?: RelativeStyle;
  readonly suffix?: boolean;
}

function strictSpan(date: Date, now: Date): readonly [Intl.RelativeTimeFormatUnit, number] {
  const span = date.getTime() - now.getTime();
  const [unit, size] =
    STRICT_UNITS.find(([, length, limit]) => Math.abs(Math.round(span / length)) < limit) ?? YEAR;
  return [unit, Math.round(span / size)];
}

export function relativeDateFormatter(
  language: string,
): (value: DateInput, now?: Date, options?: RelativeOptions) => string {
  const strict = new Intl.RelativeTimeFormat(language, { numeric: "always" });
  const bare = (unit: Intl.RelativeTimeFormatUnit, count: number) =>
    numberFormat(language, { style: "unit", unit, unitDisplay: "long" }).format(count);
  return (value, now = new Date(), options = {}) => {
    const date = toDate(value);
    if (!isValid(date)) return unreadable(value);
    if (options.suffix === false) {
      const [unit, count] = strictSpan(date, now);
      return bare(unit, Math.abs(count));
    }
    if (options.style === "day")
      return intlFormatDistance(date, now, { locale: language, unit: "day", numeric: "auto" });
    if (options.style !== "strict") return intlFormatDistance(date, now, { locale: language });
    const [unit, count] = strictSpan(date, now);
    return strict.format(count, unit);
  };
}

export function listDateFormatter(
  language: string,
  { time, timeZone, hour12, pattern }: DateOptions,
): (value: DateInput, now?: Date, options?: ClockOptions) => string {
  if (pattern !== undefined) {
    const fixed = fixedFormatter(pattern, { time, timeZone });
    return (value, _now, options) => fixed(value, options);
  }
  const year = absoluteDateFormatter(language, { year: "numeric", timeZone });
  const shapes = (second: boolean) => {
    const clock = time
      ? ({
          hour: "numeric",
          minute: "2-digit",
          ...(second ? { second: "2-digit" } : {}),
          ...(hour12 === undefined ? {} : { hour12 }),
        } as const)
      : {};
    return {
      thisYear: absoluteDateFormatter(language, {
        month: "short",
        day: "numeric",
        timeZone,
        ...clock,
      }),
      otherYear: absoluteDateFormatter(language, {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone,
        ...clock,
      }),
    };
  };
  const minutes = shapes(false);
  const seconds = time ? shapes(true) : minutes;
  return (value, now = new Date(), options) => {
    const date = toDate(value);
    if (!isValid(date)) return unreadable(value);
    const shape = options?.seconds === true ? seconds : minutes;
    return (year(value) === year(now) ? shape.thisYear : shape.otherYear)(value);
  };
}

export function fullDateFormatter(
  language: string,
  { time, timeZone, hour12 }: DateOptions,
): (value: DateInput) => string {
  return absoluteDateFormatter(language, {
    dateStyle: "full",
    timeZone,
    ...(time ? { timeStyle: "long" } : {}),
    ...(hour12 === undefined ? {} : { hour12 }),
  });
}
