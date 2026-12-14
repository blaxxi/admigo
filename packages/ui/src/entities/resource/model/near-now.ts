import type { FieldDef, Query, ResourceDef } from "@admigo/core";
import { useMemo } from "react";
import { useMinute } from "@/shared/lib";
import { scheduleEnd, scheduleStart } from "./archetype";
import { defaultQuery } from "./defaults";

type Filter = Query["filters"][number];
type Sort = Query["sort"][number];
type FilterOp = Filter["op"];

export interface Upcoming {
  readonly filter: Filter;
  readonly sort: Sort;
}

export interface NearNow {
  readonly ahead: Query;
  readonly past: Query;
}

export function allowsFilter(field: FieldDef, op: FilterOp): boolean {
  return field.filterOps === undefined || field.filterOps.includes(op);
}

function schedule(
  def: ResourceDef,
): { readonly start: FieldDef; readonly end: FieldDef } | undefined {
  const start = scheduleStart(def);
  if (start === undefined || start.sortable === false) return undefined;
  return { start, end: scheduleEnd(def, start) ?? start };
}

export function upcoming(def: ResourceDef, now: string): Upcoming | undefined {
  const found = schedule(def);
  if (found === undefined || !allowsFilter(found.end, "gte")) return undefined;
  return {
    filter: { field: found.end.name, op: "gte", value: now },
    sort: { field: found.start.name, dir: "asc" },
  };
}

function same(left: readonly Sort[], right: readonly Sort[]): boolean {
  return (
    left.length === right.length &&
    left.every(
      (sort, index) => sort.field === right[index]?.field && sort.dir === right[index]?.dir,
    )
  );
}

export function nearNow(def: ResourceDef, query: Query, now: string): NearNow | undefined {
  const found = schedule(def);
  const [sort] = query.sort;
  if (found === undefined || sort === undefined || query.sort.length > 1) return undefined;
  if (sort.field !== found.start.name || !same(query.sort, defaultQuery(def).sort))
    return undefined;
  const before = allowsFilter(found.end, "lt")
    ? "lt"
    : allowsFilter(found.end, "lte")
      ? "lte"
      : undefined;
  if (!allowsFilter(found.end, "gte") || before === undefined) return undefined;
  const start = found.start.name;
  const end = found.end.name;
  const edge = before === "lt" ? now : new Date(Date.parse(now) - 1).toISOString();
  return {
    ahead: {
      ...query,
      filters: [...query.filters, { field: end, op: "gte", value: now }],
      sort: [{ field: start, dir: "asc" }],
    },
    past: {
      ...query,
      filters: [...query.filters, { field: end, op: before, value: edge }],
      sort: [{ field: start, dir: "desc" }],
    },
  };
}

const HOUR_MS = 3_600_000;

export function useNearNow(def: ResourceDef, query: Query): NearNow | undefined {
  const hour = useMinute((now) => Math.floor(now / HOUR_MS) * HOUR_MS);
  return useMemo(() => nearNow(def, query, new Date(hour).toISOString()), [def, query, hour]);
}
