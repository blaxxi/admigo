import type {
  AggregateBucket,
  AggregateRequest,
  EnumValue,
  FieldType,
  Filter,
  ListResult,
  Query,
  ResourceDef,
  TimeBucket,
} from "../model/index.js";
import { readField } from "../internal/field-path.js";
import { isEmptyValue, isRecord } from "../primitives/value.js";
import { compareRows, meets, textsOf } from "../rules/compare.js";
import { evaluateRule } from "../rules/evaluate.js";

type Row = Record<string, unknown>;

const SEARCHED: ReadonlySet<FieldType> = new Set([
  "string",
  "text",
  "email",
  "url",
  "translatable",
  "enum",
]);

export function isWhole(def: ResourceDef): boolean {
  return def.listing?.paginated === false;
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function matches(def: ResourceDef, row: Row, filter: Filter): boolean {
  const path = def.fields.find((field) => field.name === filter.field)?.filterPath;
  if (path === undefined) return holds(row[filter.field], filter);
  const read = readField(row, path);
  if (!read.each) return holds(read.values[0], filter);
  if (filter.op === "isNull") return read.values.some(isEmptyValue) === (filter.value !== false);
  return read.values.some((value) => holds(value, filter));
}

function lowered(value: unknown): readonly string[] {
  return textsOf(value).map((text) => text.toLocaleLowerCase());
}

function holds(actual: unknown, { op, value: wanted }: Filter): boolean {
  switch (op) {
    case "isNull":
      return isEmptyValue(actual) === (wanted !== false);
    case "contains":
      return lowered(actual).some((text) => text.includes(String(wanted).toLocaleLowerCase()));
    case "startsWith":
      return lowered(actual).some((text) => text.startsWith(String(wanted).toLocaleLowerCase()));
    case "hasAny":
      return listOf(wanted).some((item) => meets("in", item, actual));
    case "hasAll":
      return listOf(wanted).every((item) => meets("in", item, actual));
    case "hasNone":
      return !listOf(wanted).some((item) => meets("in", item, actual));
    default:
      return meets(op, actual, wanted);
  }
}

function searched(def: ResourceDef, row: Row, term: string): boolean {
  const needle = term.trim().toLocaleLowerCase();
  if (needle === "") return true;
  return def.fields
    .filter((field) => SEARCHED.has(field.type))
    .some((field) => lowered(row[field.name]).some((text) => text.includes(needle)));
}

function rowOf(item: object): Row {
  return isRecord(item) ? item : {};
}

export function wholeList<T extends object>(
  def: ResourceDef,
  result: ListResult<T>,
  query: Query,
): ListResult<T> {
  const rows = result.items.filter((item) => {
    const row = rowOf(item);
    return (
      query.filters.every((filter) => matches(def, row, filter)) &&
      searched(def, row, query.search ?? "")
    );
  });
  const byQuery = compareRows(query.sort);
  const ranks = def.listing?.rank;
  const rank = (row: Row): number =>
    ranks?.find((rule) => evaluateRule(rule.when, row))?.rank ?? Number.MAX_SAFE_INTEGER;
  const sorted =
    query.sort.length === 0 && ranks === undefined
      ? rows
      : rows
          .map((item) => {
            const row = rowOf(item);
            return { item, row, rank: rank(row) };
          })
          .sort((a, b) => byQuery(a.row, b.row) || a.rank - b.rank)
          .map(({ item }) => item);
  return { ...result, items: sorted, total: sorted.length };
}

const DAY_MS = 86_400_000;

function bucketDay(value: unknown, bucket: TimeBucket | "hour"): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const instant = date.toISOString();
  if (bucket === "hour") return `${instant.slice(0, 13)}:00:00.000Z`;
  const day = instant.slice(0, 10);
  if (bucket === "day") return day;
  if (bucket === "month") return `${day.slice(0, 7)}-01`;
  const weekday = (date.getUTCDay() + 6) % 7;
  return new Date(Date.parse(day) - weekday * DAY_MS).toISOString().slice(0, 10);
}

function groupKey(value: unknown, bucket: TimeBucket | "hour" | undefined): string | null {
  if (bucket !== undefined) return bucketDay(value, bucket);
  return isEmptyValue(value) ? null : String(value);
}

function known(def: ResourceDef, name: string): readonly EnumValue[] {
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field?.type === "boolean") return [true, false];
  return field?.enumValues ?? [];
}

function measure(rows: readonly Row[], metric: AggregateRequest["metric"]): number {
  if (metric.fn === "count") return rows.length;
  const name = metric.field ?? "";
  const values = rows.map((row) => row[name]).filter((v): v is number => typeof v === "number");
  if (metric.fn === "sum") return values.reduce((sum, value) => sum + value, 0);
  if (values.length === 0) return 0;
  if (metric.fn === "avg") return values.reduce((sum, value) => sum + value, 0) / values.length;
  const pick = metric.fn === "min" ? Math.min : Math.max;
  return values.reduce((best, value) => pick(best, value));
}

export function wholeAggregate(
  def: ResourceDef,
  items: readonly object[],
  request: AggregateRequest,
): readonly AggregateBucket[] {
  const rows = items
    .map(rowOf)
    .filter((row) => (request.filters ?? []).every((filter) => matches(def, row, filter)));
  const { groupBy } = request;
  if (groupBy === undefined) return [{ key: null, value: measure(rows, request.metric) }];
  const groups = new Map<string | null, Row[]>(
    groupBy.bucket === undefined
      ? known(def, groupBy.field).map((value) => [String(value), []])
      : [],
  );
  for (const row of rows) {
    const key = groupKey(row[groupBy.field], groupBy.bucket);
    const members = groups.get(key);
    if (members === undefined) groups.set(key, [row]);
    else members.push(row);
  }
  const buckets = [...groups].map(([key, members]) => ({
    key,
    value: measure(members, request.metric),
  }));
  return groupBy.bucket === undefined
    ? buckets
    : buckets.sort((left, right) => String(left.key).localeCompare(String(right.key)));
}
