import type { Formatters } from "@/shared/i18n";
import { chartDates, readDate } from "./axis";
import type { ChartBucket, ChartDates } from "./axis";
import { toNumber } from "@/shared/lib";

export type ChartKind = "line" | "area" | "bar" | "stacked-bar";

export type ChartRow = Readonly<Record<string, unknown>>;

export function chartRows(data: readonly object[]): readonly ChartRow[] {
  return data.map((row): ChartRow => Object.fromEntries(Object.entries(row)));
}

export interface ChartSeries {
  readonly key: string;
  readonly label?: string;
  readonly compare?: string;
  readonly color?: string;
  readonly dash?: boolean;
}

export interface PlotSeries {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly compare?: string;
  readonly dash: boolean;
}

export interface Plot {
  readonly rows: Record<string, unknown>[];
  readonly labels: string[];
  readonly dates: ChartDates | undefined;
  readonly at: readonly (Date | undefined)[];
  readonly series: readonly PlotSeries[];
  readonly whole: boolean;
  readonly floor: number;
  readonly top: number;
}

export const X_KEY = "__x";
export const COMPARE_COLOR = "var(--chart-line-secondary)";
export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-2)",
] as const;
const SLOT_MS = 86_400_000;

export function numberOf(value: unknown): number {
  return toNumber(value) ?? 0;
}

export function plotSeries(series: readonly (string | ChartSeries)[]): readonly PlotSeries[] {
  return series.map((item, index) => {
    const entry = typeof item === "string" ? { key: item } : item;
    return {
      key: entry.key,
      label: entry.label ?? entry.key,
      color: entry.color ?? CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0],
      dash: entry.dash === true,
      ...(entry.compare === undefined ? {} : { compare: entry.compare }),
    };
  });
}

export function plotOf(
  data: readonly ChartRow[],
  x: string,
  series: readonly PlotSeries[],
  options: {
    readonly dateFormat: Formatters["dateFormat"];
    readonly timeZone?: string;
    readonly timeline: boolean;
    readonly bucket?: ChartBucket;
    readonly tick?: (value: Date | string) => string;
  },
): Plot {
  const at = data.map((row) => readDate(row[x], options.timeZone));
  const dated = at.flatMap((date) => (date === undefined ? [] : [date]));
  const timed = data.length > 0 && dated.length === data.length;
  const dates = timed
    ? chartDates(dated, options.dateFormat, options.bucket, options.timeZone)
    : undefined;
  const keys = series.flatMap((item) =>
    item.compare === undefined ? [item.key] : [item.key, item.compare],
  );
  const labels = data.map((row, index) => {
    const date = at[index];
    if (options.tick !== undefined)
      return options.tick(timed && date ? date : String(row[x] ?? ""));
    return dates !== undefined && date !== undefined ? dates.tick(date) : String(row[x] ?? "");
  });
  const rows = data.map((row, index): Record<string, unknown> => ({
    [X_KEY]: options.timeline ? (timed ? at[index] : new Date(index * SLOT_MS)) : String(index),
    ...Object.fromEntries(keys.map((key) => [key, toNumber(row[key])])),
  }));
  const values = rows.flatMap((row) =>
    keys.flatMap((key) => {
      const value = toNumber(row[key]);
      return value === undefined ? [] : [value];
    }),
  );
  return {
    rows,
    labels,
    dates,
    at: timed ? at : data.map(() => undefined),
    series,
    whole: values.every((value) => Number.isInteger(value)),
    floor: Math.min(0, ...values),
    top: Math.max(
      0,
      ...values,
      ...rows.map((row) => series.reduce((sum, item) => sum + numberOf(row[item.key]), 0)),
    ),
  };
}
