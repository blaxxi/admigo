import type { AggregateBucket, AggregateRequest, FieldDef, Query } from "@admigo/core";
import { TZDate } from "@date-fns/tz";
import { dayRangeFormatter } from "./format/date";
import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  differenceInCalendarDays,
  format,
  isValid,
  parseISO,
  startOfDay,
  startOfISOWeek,
  startOfMonth,
  startOfYear,
  subDays,
  subMilliseconds,
  subMonths,
  subWeeks,
  subYears,
} from "date-fns";

export type TimeBucket = Exclude<
  NonNullable<NonNullable<AggregateRequest["groupBy"]>["bucket"]>,
  "hour"
>;

export const PERIOD_PRESETS = [
  "today",
  "yesterday",
  "week",
  "7d",
  "30d",
  "90d",
  "365d",
  "month",
  "last_month",
  "year",
  "all",
  "custom",
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PERIOD_COMPARES = ["previous", "year", "none"] as const;
export type PeriodCompare = (typeof PERIOD_COMPARES)[number];

export type PeriodChoice =
  | { readonly preset: Exclude<PeriodPreset, "custom">; readonly compare: PeriodCompare }
  | {
      readonly preset: "custom";
      readonly from: string;
      readonly to: string;
      readonly compare: PeriodCompare;
    };

export interface PeriodDefaults {
  readonly preset: PeriodPreset;
  readonly compare: PeriodCompare;
  readonly presets: readonly PeriodPreset[];
}

export interface DateWindow {
  readonly from: string | null;
  readonly to: string;
  readonly start: string | null;
  readonly end: string;
  readonly days: number | null;
}

export interface PeriodWindows {
  readonly current: DateWindow;
  readonly previous: DateWindow | undefined;
  readonly compare: PeriodCompare;
  readonly open: boolean;
  readonly today: string;
}

export interface SeriesPoint {
  readonly key: string;
  readonly current: number;
  readonly previous: number;
}

type Search = Readonly<Record<string, unknown>>;
type Moment = TZDate;
type Span = readonly [Moment | null, Moment];

const ISO_DATE = "yyyy-MM-dd";
const ISO_DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const ROLLING: Readonly<Partial<Record<PeriodPreset, number>>> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
};
const LEGACY_COMPARE_OFF = "0";
const MAX_DAY_BUCKETS = 31;
const MAX_WEEK_BUCKETS = 120;
const SETTLED_MIN = 3;

const STEP: Readonly<Record<TimeBucket, (date: Date, amount: number) => Date>> = {
  day: addDays,
  week: addWeeks,
  month: addMonths,
};

const START: Readonly<Record<TimeBucket, (date: Date) => Date>> = {
  day: (date) => date,
  week: startOfISOWeek,
  month: startOfMonth,
};

function isoDate(date: Date): string {
  return format(date, ISO_DATE);
}

function parsedDate(text: unknown): string | undefined {
  if (typeof text !== "string" || !ISO_DATE_TEXT.test(text)) return undefined;
  return isValid(parseISO(text)) ? text : undefined;
}

function zonedDay(day: string, timeZone: string): Moment {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new TZDate(year, month - 1, date, timeZone);
}

function earlier(left: Moment, right: Moment): Moment {
  return left.getTime() <= right.getTime() ? left : right;
}

function customSpan(from: string, to: string, today: Moment, now: Moment): Span {
  const zone = today.timeZone ?? "UTC";
  const [first, last] = from <= to ? [from, to] : [to, from];
  const start = earlier(zonedDay(first, zone), today);
  return [start, earlier(addDays(zonedDay(last, zone), 1), now)];
}

function span(choice: PeriodChoice, now: Moment): Span {
  const today = startOfDay(now);
  const days = ROLLING[choice.preset];
  if (days !== undefined) return [subDays(today, days - 1), now];
  switch (choice.preset) {
    case "today":
      return [today, now];
    case "yesterday":
      return [subDays(today, 1), today];
    case "week":
      return [startOfISOWeek(today), now];
    case "month":
      return [startOfMonth(today), now];
    case "last_month":
      return [startOfMonth(subMonths(today, 1)), startOfMonth(today)];
    case "year":
      return [startOfYear(today), now];
    case "all":
      return [null, now];
    case "custom":
      return customSpan(choice.from, choice.to, today, now);
    default:
      return [startOfDay(subDays(today, 29)), now];
  }
}

function sameElapsed(previousStart: Moment, start: Moment, end: Moment): Moment {
  const day = addDays(previousStart, differenceInCalendarDays(end, start));
  const shifted = new TZDate(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    end.getHours(),
    end.getMinutes(),
    end.getSeconds(),
    end.getMilliseconds(),
    start.timeZone ?? "UTC",
  );
  return earlier(shifted, start);
}

function previousSpan(choice: PeriodChoice, start: Moment, end: Moment): Span {
  if (choice.compare === "year") return [subYears(start, 1), subYears(end, 1)];
  switch (choice.preset) {
    case "today":
      return [subDays(start, 1), sameElapsed(subDays(start, 1), start, end)];
    case "yesterday":
      return [subDays(start, 1), start];
    case "week":
      return [subWeeks(start, 1), sameElapsed(subWeeks(start, 1), start, end)];
    case "month":
      return [subMonths(start, 1), sameElapsed(subMonths(start, 1), start, end)];
    case "last_month":
      return [subMonths(start, 1), start];
    case "year":
      return [subYears(start, 1), subYears(end, 1)];
    default: {
      const days = differenceInCalendarDays(subMilliseconds(end, 1), start) + 1;
      return [subDays(start, days), subDays(end, days)];
    }
  }
}

function windowOf([start, end]: Span): DateWindow {
  const from = start === null ? null : isoDate(start);
  const to =
    start !== null && end.getTime() <= start.getTime()
      ? isoDate(start)
      : isoDate(subMilliseconds(end, 1));
  return {
    from,
    to,
    start: start === null ? null : new Date(start.getTime()).toISOString(),
    end: new Date(end.getTime()).toISOString(),
    days: from === null ? null : differenceInCalendarDays(parseISO(to), parseISO(from)) + 1,
  };
}

export function resolvePeriod(choice: PeriodChoice, now: Date, timeZone: string): PeriodWindows {
  const zonedNow = new TZDate(now.getTime(), timeZone);
  const [start, end] = span(choice, zonedNow);
  const open = end.getTime() >= zonedNow.getTime();
  const compare = start === null ? "none" : choice.compare;
  const previous =
    start === null || compare === "none"
      ? undefined
      : windowOf(previousSpan(choice, start, open ? zonedNow : end));
  return {
    current: windowOf([start, open ? zonedNow : end]),
    previous,
    compare,
    open,
    today: isoDate(zonedNow),
  };
}

export type CalendarPeriod =
  Exclude<PeriodPreset, "custom" | "all"> | { readonly from: string; readonly to: string };

const WHOLE: Readonly<Partial<Record<PeriodPreset, (start: Moment) => Moment>>> = {
  ...Object.fromEntries(
    Object.entries(ROLLING).map(([preset, days]) => [
      preset,
      (start: Moment) => addDays(start, days),
    ]),
  ),
  today: (start) => addDays(start, 1),
  week: (start) => addWeeks(start, 1),
  month: (start) => addMonths(start, 1),
  year: (start) => addYears(start, 1),
};

export function calendarWindow(period: CalendarPeriod, now: Date, timeZone: string): DateWindow {
  const zonedNow = new TZDate(now.getTime(), timeZone);
  if (typeof period !== "string") {
    const [first, last] =
      period.from <= period.to ? [period.from, period.to] : [period.to, period.from];
    return windowOf([zonedDay(first, timeZone), addDays(zonedDay(last, timeZone), 1)]);
  }
  const [start, end] = span({ preset: period, compare: "none" }, zonedNow);
  const whole = WHOLE[period];
  return windowOf([start, start !== null && whole !== undefined ? whole(start) : end]);
}

export function periodLabel(
  window: DateWindow,
  locale: string,
  timeZone: string,
): string | undefined {
  if (window.start === null) return undefined;
  const first = new Date(window.start);
  const last = new Date(Math.max(first.getTime(), new Date(window.end).getTime() - 1));
  return dayRangeFormatter(locale, timeZone)(first, last).replace(/[\u2009\u202f\u00a0]/gu, " ");
}

export function rangeFilters(
  time: Pick<FieldDef, "name" | "type">,
  window: DateWindow,
  open: boolean,
): Query["filters"] {
  const dated = time.type === "date";
  const lower = dated ? window.from : window.start;
  const upper = dated ? isoDate(addDays(parseISO(window.to), 1)) : window.end;
  return [
    ...(lower === null ? [] : [{ field: time.name, op: "gte" as const, value: lower }]),
    ...(open ? [] : [{ field: time.name, op: "lt" as const, value: upper }]),
  ];
}

function inside(key: string | null, window: DateWindow, from: string | null): key is string {
  return key !== null && (from === null || key >= from) && key <= window.to;
}

export function totalWithin(buckets: readonly AggregateBucket[], window: DateWindow): number {
  return buckets.reduce(
    (sum, { key, value }) => (inside(key, window, window.from) ? sum + value : sum),
    0,
  );
}

export function change(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous;
}

export function displayBucket(window: DateWindow): TimeBucket {
  if (window.days === null) return "month";
  if (window.days <= MAX_DAY_BUCKETS) return "day";
  return window.days <= MAX_WEEK_BUCKETS ? "week" : "month";
}

function firstKey(buckets: readonly AggregateBucket[], fallback: string): string {
  return buckets.reduce<string>(
    (first, { key }) => (key !== null && key < first ? key : first),
    fallback,
  );
}

function slotsOf(from: string, to: string, bucket: TimeBucket): string[] {
  const last = parseISO(to);
  const slots: string[] = [];
  for (let slot = START[bucket](parseISO(from)); slot <= last; slot = STEP[bucket](slot, 1)) {
    slots.push(isoDate(slot));
  }
  return slots;
}

function alignedFrom(window: DateWindow, requested: TimeBucket): string | null {
  return window.from === null ? null : isoDate(START[requested](parseISO(window.from)));
}

function foldInto(
  buckets: readonly AggregateBucket[],
  window: DateWindow,
  bucket: TimeBucket,
  requested: TimeBucket,
): Map<string, number> {
  const totals = new Map<string, number>();
  const from = alignedFrom(window, requested);
  for (const { key, value } of buckets) {
    if (!inside(key, window, from)) continue;
    const slot = isoDate(START[bucket](parseISO(key)));
    totals.set(slot, (totals.get(slot) ?? 0) + value);
  }
  return totals;
}

export function seriesPoints(
  buckets: readonly AggregateBucket[],
  windows: Pick<PeriodWindows, "current" | "previous">,
  bucket: TimeBucket,
  requested: TimeBucket = "day",
): SeriesPoint[] {
  const { current, previous } = windows;
  const currentTotals = foldInto(buckets, current, bucket, requested);
  const previousTotals =
    previous === undefined ? undefined : foldInto(buckets, previous, bucket, requested);
  const previousSlots =
    previous?.from === null || previous?.from === undefined
      ? []
      : slotsOf(previous.from, previous.to, bucket);
  const from = current.from ?? firstKey(buckets, current.to);
  return slotsOf(from, current.to, bucket).map((key, index) => {
    const previousKey = previousSlots[index];
    return {
      key,
      current: currentTotals.get(key) ?? 0,
      previous: previousKey === undefined ? 0 : (previousTotals?.get(previousKey) ?? 0),
    };
  });
}

export function settledPoints(points: readonly SeriesPoint[], today: string): SeriesPoint[] {
  return points.length >= SETTLED_MIN && points.at(-1)?.key === today
    ? points.slice(0, -1)
    : [...points];
}

function presetOf(text: unknown, allowed: readonly PeriodPreset[]): PeriodPreset | undefined {
  return allowed.find((preset) => preset === text);
}

function compareOf(text: unknown, fallback: PeriodCompare): PeriodCompare {
  if (text === LEGACY_COMPARE_OFF) return "none";
  return PERIOD_COMPARES.find((compare) => compare === text) ?? fallback;
}

function defaultChoice(defaults: PeriodDefaults, compare: PeriodCompare): PeriodChoice {
  const preset = defaults.preset === "custom" ? "30d" : defaults.preset;
  return { preset, compare };
}

export function parsePeriod(search: Search, defaults: PeriodDefaults): PeriodChoice {
  const compare = compareOf(search["compare"], defaults.compare);
  const from = parsedDate(search["from"]);
  const to = parsedDate(search["to"]);
  const named = search["period"];
  const customAllowed = defaults.presets.includes("custom");
  if (
    customAllowed &&
    from !== undefined &&
    to !== undefined &&
    from <= to &&
    (named === undefined || named === "custom")
  ) {
    return { preset: "custom", from, to, compare };
  }
  const preset = presetOf(named, defaults.presets);
  if (preset === undefined || preset === "custom") return defaultChoice(defaults, compare);
  return { preset, compare };
}

export function periodSearch(
  choice: PeriodChoice,
  defaults: PeriodDefaults,
): Readonly<Record<string, string>> {
  return {
    ...(choice.preset === "custom"
      ? { from: choice.from, to: choice.to }
      : choice.preset === defaults.preset
        ? {}
        : { period: choice.preset }),
    ...(choice.compare === defaults.compare ? {} : { compare: choice.compare }),
  };
}

export function latestFilled(points: readonly SeriesPoint[]): number {
  const filled = points.findLastIndex((point) => point.current > 0);
  return filled === -1 ? points.length - 1 : filled;
}
