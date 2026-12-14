import type { AggregateBucket, AggregateRequest, FieldDef, Query } from "@admigo/core";
import { TZDate } from "@date-fns/tz";
import { omit } from "es-toolkit";
import { allowsFilter, firstPage } from "@/entities/resource";
import {
  addDays,
  addHours,
  constructFrom,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { zonedDate } from "@/shared/lib";
import type { Day } from "date-fns";

type Filter = Query["filters"][number];
import type { Row } from "./use-view";

export interface Span {
  readonly from: Date;
  readonly to: Date;
}

export interface ScheduleFields {
  readonly start: FieldDef;
  readonly end: FieldDef | undefined;
  readonly timeZone?: string;
}

const DAYS_IN_WEEK = 7;
const DATE_ONLY = "yyyy-MM-dd";
const HOUR_MS = 3_600_000;
export const MONTH_LIMIT = 500;

export function monthDays(anchor: Date, first: Day): readonly Date[] {
  const from = startOfWeek(startOfMonth(anchor), { weekStartsOn: first });
  const to = endOfWeek(endOfMonth(anchor), { weekStartsOn: first });
  const count = differenceInCalendarDays(to, from) + 1;
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}

export function weekdays(first: Day): readonly number[] {
  return Array.from({ length: DAYS_IN_WEEK }, (_, index) => (first + index) % DAYS_IN_WEEK);
}

export function zoned(date: Date | number, timeZone: string | undefined): Date {
  return timeZone === undefined ? new Date(date) : new TZDate(+date, timeZone);
}

export function parseWhen(value: unknown, timeZone?: string): Date | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  return zonedDate(value, timeZone);
}

export function spanOf(row: Row, fields: ScheduleFields): Span | undefined {
  const from = parseWhen(row[fields.start.name], fields.timeZone);
  if (from === undefined) return undefined;
  const to =
    fields.end === undefined ? undefined : parseWhen(row[fields.end.name], fields.timeZone);
  return { from, to: to === undefined || to < from ? from : to };
}

export function dayKey(date: Date): string {
  return format(date, DATE_ONLY);
}

function writeWhen(field: FieldDef, date: Date, previous: unknown, timeZone?: string): string {
  if (field.type === "date") return dayKey(date);
  const before = parseWhen(previous, timeZone);
  const kept = constructFrom(date, date);
  if (before !== undefined) {
    kept.setHours(before.getHours(), before.getMinutes(), before.getSeconds(), 0);
  }
  return kept.toISOString();
}

export function moved(row: Row, fields: ScheduleFields, days: number): Row {
  const span = spanOf(row, fields);
  if (span === undefined || days === 0) return {};
  const { start, end } = fields;
  return {
    [start.name]: writeWhen(start, addDays(span.from, days), row[start.name], fields.timeZone),
    ...(end === undefined || row[end.name] === null || row[end.name] === undefined
      ? {}
      : { [end.name]: writeWhen(end, addDays(span.to, days), row[end.name], fields.timeZone) }),
  };
}

export function resized(
  row: Row,
  fields: ScheduleFields,
  edge: "start" | "end",
  days: number,
): Row {
  const span = spanOf(row, fields);
  const { start, end } = fields;
  if (span === undefined || end === undefined || days === 0) return {};
  if (edge === "end") {
    const to = addDays(span.to, days);
    return to < span.from ? {} : { [end.name]: writeWhen(end, to, row[end.name], fields.timeZone) };
  }
  const from = addDays(span.from, days);
  return from > span.to
    ? {}
    : { [start.name]: writeWhen(start, from, row[start.name], fields.timeZone) };
}

function until(field: FieldDef, window: Span): Filter[] {
  if (!allowsFilter(field, "lte")) return [];
  const value =
    field.type === "date" ? dayKey(window.to) : startOfDay(addDays(window.to, 1)).toISOString();
  return [{ field: field.name, op: "lte", value }];
}

function since(field: FieldDef, window: Span): Filter[] {
  if (!allowsFilter(field, "gte")) return [];
  const value = field.type === "date" ? dayKey(window.from) : startOfDay(window.from).toISOString();
  return [{ field: field.name, op: "gte", value }];
}

function outside(query: Query, fields: readonly FieldDef[]): Filter[] {
  const owned = new Set(fields.map((field) => field.name));
  return query.filters.filter((filter) => !owned.has(filter.field));
}

export function windowQuery(
  query: Query,
  fields: ScheduleFields,
  window: Span,
  dir: "asc" | "desc" = "asc",
): Query {
  const { start, end } = fields;
  const last = end ?? start;
  const filters = [
    ...outside(query, [start, last]),
    ...until(start, window),
    ...since(last, window),
  ];
  return {
    ...query,
    filters,
    sort: [{ field: start.name, dir }],
    page: firstPage(query.page),
  };
}

export function inWindow(row: Row, fields: ScheduleFields, window: Span): boolean {
  const span = spanOf(row, fields);
  if (span === undefined) return false;
  const last = fields.start.type === "date" ? window.to : addDays(window.to, 1);
  return (
    span.from <= startOfDay(last) &&
    (fields.end === undefined ? span.from : span.to) >= startOfDay(window.from)
  );
}

export function sampleQuery(query: Query, fields: ScheduleFields): Query {
  const { start } = fields;
  return {
    ...omit(query, ["search"]),
    filters: [],
    sort: start.sortable === false ? [] : [{ field: start.name, dir: "desc" }],
    page: firstPage(query.page),
  };
}

export function typicalHours(rows: readonly Row[], fields: ScheduleFields): number {
  const lengths = rows
    .flatMap((row) => {
      const span = spanOf(row, fields);
      return span === undefined ? [] : [(span.to.getTime() - span.from.getTime()) / HOUR_MS];
    })
    .toSorted((left, right) => left - right);
  return lengths[Math.floor(lengths.length / 2)] ?? 0;
}

function onePage(page: Query["page"]): Query["page"] {
  return page.kind === "offset"
    ? { kind: "offset", page: 1, perPage: 1 }
    : { kind: "cursor", first: 1 };
}

export function nearestQueries(
  query: Query,
  fields: ScheduleFields,
  window: Span,
): readonly [Query, Query] {
  const { start } = fields;
  const kept = outside(query, [start, fields.end ?? start]);
  const page = onePage(query.page);
  return [
    {
      ...query,
      filters: [...kept, ...since(start, { from: window.to, to: window.to })],
      sort: [{ field: start.name, dir: "asc" }],
      page,
    },
    {
      ...query,
      filters: [...kept, ...until(start, { from: window.from, to: addDays(window.from, -1) })],
      sort: [{ field: start.name, dir: "desc" }],
      page,
    },
  ];
}

export function dayCountsRequest(
  query: Query,
  fields: ScheduleFields,
  window: Span,
): AggregateRequest {
  const { start } = fields;
  return {
    metric: { fn: "count" },
    groupBy: { field: start.name, bucket: "day" },
    filters: [...outside(query, [start]), ...since(start, window), ...until(start, window)],
  };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

export function dayCounts(buckets: readonly AggregateBucket[]): ReadonlyMap<string, number> {
  return new Map(
    buckets.flatMap((bucket) => {
      const day = bucket.key?.match(ISO_DAY)?.[0];
      return day === undefined ? [] : [[day, bucket.value] as const];
    }),
  );
}

export type TimelineUnit = "day" | "hour";

export function shiftedHours(
  row: Row,
  fields: ScheduleFields,
  kind: "move" | "start" | "end",
  hours: number,
): Row {
  const span = spanOf(row, fields);
  const { start, end } = fields;
  if (span === undefined || hours === 0) return {};
  const from = kind === "end" ? span.from : addHours(span.from, hours);
  const to = kind === "start" ? span.to : addHours(span.to, hours);
  if (to < from) return {};
  const ends = end !== undefined && row[end.name] !== null && row[end.name] !== undefined;
  return {
    ...(kind === "end" ? {} : { [start.name]: from.toISOString() }),
    ...(kind === "start" || !ends ? {} : { [end.name]: to.toISOString() }),
  };
}

export function dayChips<T>(events: readonly T[], visible: number): readonly T[] {
  return events.slice(0, visible);
}
