import { isRecord } from "@admigo/core/primitives";
import type { AggregateBucket } from "@admigo/core";
import { addDays, format, parseISO } from "date-fns";
import type { DateWindow } from "@/shared/lib";
import { breakdownGroups } from "./band";
import type { BandTile } from "./band";
import type { TileData } from "./use-band";
import { toNumber } from "@/shared/lib";

const ISO_DATE = "yyyy-MM-dd";
const ISO_DAY_LENGTH = 10;

type Row = Readonly<Record<string, unknown>>;

export function bucketDays(
  buckets: readonly AggregateBucket[],
  window: DateWindow,
): readonly number[] {
  const byDay = new Map<string, number>();
  for (const bucket of buckets) {
    if (bucket.key === null) continue;
    const day = bucket.key.slice(0, ISO_DAY_LENGTH);
    byDay.set(day, (byDay.get(day) ?? 0) + bucket.value);
  }
  if (window.from === null || window.days === null) return [];
  const start = parseISO(window.from);
  return Array.from({ length: window.days }, (_, index) => {
    return byDay.get(format(addDays(start, index), ISO_DATE)) ?? 0;
  });
}

function numberOf(value: unknown): number | undefined {
  return toNumber(isRecord(value) ? value["amount"] : value);
}

function memberIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item: unknown) =>
    typeof item === "object" && item !== null && "id" in item ? String(item.id) : String(item),
  );
}

function membership(op: "hasAny" | "hasAll" | "hasNone", actual: unknown, value: unknown): boolean {
  const members = memberIds(actual);
  const wanted = Array.isArray(value) ? value.map(String) : [];
  if (op === "hasAll") return wanted.every((id) => members.includes(id));
  const any = wanted.some((id) => members.includes(id));
  return op === "hasAny" ? any : !any;
}

function matches(row: Row, filters: Extract<BandTile, { kind: "filter" }>["filters"]): boolean {
  return filters.every(({ field, op, value }) => {
    const actual = row[field];
    switch (op) {
      case "eq":
        return actual === value;
      case "neq":
        return actual !== value;
      case "in":
        return Array.isArray(value) && value.includes(actual);
      case "notIn":
        return Array.isArray(value) && !value.includes(actual);
      case "isNull":
        return (actual === null || actual === undefined) === (value === true);
      case "lt":
        return typeof actual === "string" && typeof value === "string" && actual < value;
      case "lte":
        return typeof actual === "string" && typeof value === "string" && actual <= value;
      case "gt":
        return (numberOf(actual) ?? 0) > (numberOf(value) ?? 0);
      case "gte":
        return (numberOf(actual) ?? 0) >= (numberOf(value) ?? 0);
      case "contains":
      case "startsWith":
        return false;
      case "hasAny":
      case "hasAll":
      case "hasNone":
        return membership(op, actual, value);
      default: {
        const never: never = op;
        return never;
      }
    }
  });
}

const FEWEST_AVERAGED = 4;

function telling(fn: "sum" | "average", values: readonly number[]): boolean {
  if (fn === "sum") return true;
  return values.length >= FEWEST_AVERAGED && values.some((value) => value !== values[0]);
}

export function pageMeasure(
  tile: BandTile,
  rows: readonly Row[],
  total?: number,
  more = false,
): TileData | undefined {
  if (rows.length === 0 && tile.kind !== "count") return undefined;
  const scope = more || (total !== undefined && total > rows.length) ? "page" : "all";
  switch (tile.kind) {
    case "count":
      return { kind: "count", scope, total: rows.length };
    case "filter":
      return {
        kind: "filter",
        scope,
        count: rows.filter((row) => matches(row, tile.filters)).length,
      };
    case "breakdown": {
      const counts = new Map<string, number>();
      for (const row of rows) {
        const value = row[tile.field.name];
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
          counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
      }
      const groups = breakdownGroups(
        tile.field,
        [...counts].map(([key, count]) => ({ key, count })),
      );
      return { kind: "breakdown", scope, groups, total: rows.length };
    }
    case "value": {
      const values = rows.flatMap((row) => {
        const value = numberOf(row[tile.field.name]);
        return value === undefined ? [] : [value];
      });
      if (values.length === 0 || !telling(tile.fn, values)) return undefined;
      const sum = values.reduce((running, value) => running + value, 0);
      return {
        kind: "value",
        scope,
        value: tile.fn === "average" ? sum / values.length : sum,
        count: values.length,
        windowed: false,
        change: null,
      };
    }
    default: {
      const never: never = tile;
      return never;
    }
  }
}
