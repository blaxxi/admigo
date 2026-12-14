import { AdminError } from "@admigo/core";
import type { AdminResource, AggregateBucket, FieldDef, Query } from "@admigo/core";
import { TZDate } from "@date-fns/tz";
import { format, isValid, parseISO } from "date-fns";
import { pageSize } from "@/entities/resource";
import type { DateWindow } from "@/shared/lib";
import { toNumber } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;

export type RowMetric = { readonly fn: "count" } | { readonly fn: "sum"; readonly field: FieldDef };

export interface RowTotal {
  readonly sum: number;
  readonly count: number;
}

const ISO_DATE = "yyyy-MM-dd";
const PAGE_SIZE = 500;
export const MAX_ROWS = 2000;

function momentOf(value: unknown): Date | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const moment = parseISO(value);
  return isValid(moment) ? moment : undefined;
}

function dayOf(value: unknown, time: FieldDef, timeZone: string): string | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  if (time.type === "date") return value.slice(0, ISO_DATE.length);
  const moment = momentOf(value);
  return moment === undefined
    ? undefined
    : format(new TZDate(moment.getTime(), timeZone), ISO_DATE);
}

function measured(row: Row, metric: RowMetric): number | undefined {
  return metric.fn === "count" ? 1 : toNumber(row[metric.field.name]);
}

export function dailyBuckets(
  rows: readonly Row[],
  time: FieldDef,
  metric: RowMetric,
  timeZone: string,
): readonly AggregateBucket[] {
  const days = new Map<string, number>();
  for (const row of rows) {
    const day = dayOf(row[time.name], time, timeZone);
    const amount = measured(row, metric);
    if (day === undefined || amount === undefined) continue;
    days.set(day, (days.get(day) ?? 0) + amount);
  }
  return [...days.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => ({ key, value }));
}

function within(value: unknown, time: FieldDef, window: DateWindow): boolean {
  if (time.type === "date") {
    if (typeof value !== "string" || value === "") return false;
    const day = value.slice(0, ISO_DATE.length);
    return (window.from === null || day >= window.from) && day <= window.to;
  }
  const moment = momentOf(value)?.getTime();
  if (moment === undefined) return false;
  const start = window.start === null ? -Infinity : new Date(window.start).getTime();
  return moment >= start && moment < new Date(window.end).getTime();
}

export function rowTotal(
  rows: readonly Row[],
  time: FieldDef,
  metric: RowMetric,
  window: DateWindow,
): RowTotal {
  return rows.reduce<RowTotal>(
    (total, row) => {
      const amount = measured(row, metric);
      if (amount === undefined || !within(row[time.name], time, window)) return total;
      return { sum: total.sum + amount, count: total.count + 1 };
    },
    { sum: 0, count: 0 },
  );
}

export async function readRows(
  resource: AdminResource,
  filters: Query["filters"],
  signal: AbortSignal,
): Promise<readonly Row[]> {
  const rows: Row[] = [];
  const perPage = pageSize(resource.def, PAGE_SIZE);
  for (let page = 1; ; page += 1) {
    const result = await resource.list(
      { filters, sort: [], page: { kind: "offset", page, perPage } },
      { signal },
    );
    rows.push(...result.items);
    if (rows.length > MAX_ROWS) {
      throw new AdminError("unsupported", `More than ${MAX_ROWS} rows to chart`, {
        delivery: "answered",
      });
    }
    const done =
      result.items.length < perPage || (result.total !== undefined && rows.length >= result.total);
    if (done) return rows;
  }
}
