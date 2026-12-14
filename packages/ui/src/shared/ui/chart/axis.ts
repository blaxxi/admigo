import { TZDate } from "@date-fns/tz";
import { isSameDay, isValid } from "date-fns";
import type { Formatters } from "@/shared/i18n";
import { zonedDate } from "@/shared/lib";

export type ChartBucket = "hour" | "day" | "week" | "month";

export interface ChartDates {
  readonly bucket: ChartBucket;
  readonly week: boolean;
  readonly tick: (date: Date) => string;
  readonly full: (date: Date) => string;
}

const ISO_TEXT = /^\d{4}-\d{2}(-\d{2})?([T ][\d:.]+(Z|[+-][\d:]+)?)?$/;
const WEEK_DAYS = 6;
const MONTH_DAYS = 27;
const DAY_MS = 86_400_000;

export function readDate(value: unknown, timeZone?: string): Date | undefined {
  if (value instanceof Date) return isValid(value) ? value : undefined;
  if (typeof value !== "string" || !ISO_TEXT.test(value.trim())) return undefined;
  return zonedDate(value.trim(), timeZone);
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function inferBucket(dates: readonly Date[]): ChartBucket {
  const gaps = dates.slice(1).flatMap((date, index) => {
    const before = dates[index];
    return before === undefined ? [] : [Math.abs(date.getTime() - before.getTime())];
  });
  const gap = median(gaps);
  if (gaps.length > 0 && gap < DAY_MS) return "hour";
  if (gap >= MONTH_DAYS * DAY_MS) return "month";
  if (gap >= WEEK_DAYS * DAY_MS) return "week";
  return "day";
}

function crossesYear(dates: readonly Date[], timeZone: string | undefined): boolean {
  const years = new Set(
    dates.map((date) => (timeZone === undefined ? date : new TZDate(date, timeZone)).getFullYear()),
  );
  return years.size > 1;
}

function spansDays(dates: readonly Date[], timeZone: string | undefined): boolean {
  const first = dates[0];
  const last = dates.at(-1);
  if (first === undefined || last === undefined) return false;
  if (timeZone === undefined) return !isSameDay(first, last);
  return !isSameDay(new TZDate(first, timeZone), new TZDate(last, timeZone));
}

function formats(
  bucket: ChartBucket,
  dates: readonly Date[],
  timeZone: string | undefined,
): readonly [Intl.DateTimeFormatOptions, Intl.DateTimeFormatOptions] {
  switch (bucket) {
    case "hour":
      return [
        spansDays(dates, timeZone)
          ? { month: "short", day: "numeric", hour: "numeric" }
          : { hour: "numeric", minute: "2-digit" },
        { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
      ];
    case "day":
      return [
        { month: "short", day: "numeric" },
        { weekday: "short", month: "short", day: "numeric", year: "numeric" },
      ];
    case "week":
      return [
        { month: "short", day: "numeric" },
        { month: "short", day: "numeric", year: "numeric" },
      ];
    case "month":
      return [
        crossesYear(dates, timeZone) ? { month: "short", year: "numeric" } : { month: "short" },
        { month: "long", year: "numeric" },
      ];
    default: {
      const never: never = bucket;
      return never;
    }
  }
}

export function chartDates(
  dates: readonly Date[],
  dateFormat: Formatters["dateFormat"],
  bucket: ChartBucket = inferBucket(dates),
  timeZone?: string,
): ChartDates {
  const [tick, full] = formats(bucket, dates, timeZone);
  const tickFormat = dateFormat({ ...tick, timeZone });
  const fullFormat = dateFormat({ ...full, timeZone });
  return {
    bucket,
    week: bucket === "week",
    tick: (date) => tickFormat.format(date),
    full: (date) => fullFormat.format(date),
  };
}
