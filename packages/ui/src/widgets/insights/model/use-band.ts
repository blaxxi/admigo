import { evaluateRule } from "@admigo/core";
import type {
  AdminResource,
  AggregateBucket,
  AggregateRequest,
  FieldDef,
  ListResult,
  Query,
} from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { aggregateQuery, boundable, countQuery, listQuery } from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import { change, rangeFilters, totalWithin } from "@/shared/lib";
import type { PeriodWindows } from "@/shared/lib";
import { bucketDays, pageMeasure } from "./page-measure";
import { breakdownGroups } from "./band";
import type { BandTile } from "./band";
import type { MetricFilter as Filter, MetricZero } from "@/shared/config";
import { isUnsupported, spanOf } from "./series";

type Rule = NonNullable<FieldDef["visibleWhen"]>;

type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

export type Scope = "all" | "page";

export type TileData =
  | {
      readonly kind: "count";
      readonly scope: Scope;
      readonly total: number;
      readonly recent?: { readonly days: readonly number[]; readonly added: number };
    }
  | {
      readonly kind: "breakdown";
      readonly scope: Scope;
      readonly total: number;
      readonly groups: readonly { readonly value: EnumValue; readonly count: number }[];
    }
  | {
      readonly kind: "value";
      readonly scope: Scope;
      readonly value: number;
      readonly count?: number;
      readonly windowed: boolean;
      readonly previous?: number;
      readonly change: number | null;
    }
  | {
      readonly kind: "filter";
      readonly scope: Scope;
      readonly count: number;
      readonly counts?: Readonly<Record<string, number>>;
    };

export type TileState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly data: TileData }
  | { readonly status: "hidden" }
  | { readonly status: "failed"; readonly retry: () => void };

function request(
  metric: AggregateRequest["metric"],
  filters: readonly Filter[],
  groupBy?: AggregateRequest["groupBy"],
): AggregateRequest {
  return {
    metric,
    ...(groupBy === undefined ? {} : { groupBy }),
    ...(filters.length > 0 ? { filters } : {}),
  };
}

function timed(
  resource: AdminResource,
  time: FieldDef,
  filters: readonly Filter[],
  windows: PeriodWindows,
): readonly Filter[] {
  return boundable(resource, time)
    ? [...filters, ...rangeFilters(time, spanOf(windows), windows.open)]
    : filters;
}

function tileRequest(
  tile: BandTile,
  filters: readonly Filter[],
  resource: AdminResource,
  windows: PeriodWindows,
): AggregateRequest | undefined {
  switch (tile.kind) {
    case "count":
      return tile.time === undefined
        ? undefined
        : request({ fn: "count" }, timed(resource, tile.time, filters, windows), {
            field: tile.time.name,
            bucket: "day",
          });
    case "breakdown":
      return request({ fn: "count" }, filters, { field: tile.field.name });
    case "value":
      if (tile.fn === "average") return request({ fn: "avg", field: tile.field.name }, filters);
      return tile.time === undefined
        ? request({ fn: "sum", field: tile.field.name }, filters)
        : request(
            { fn: "sum", field: tile.field.name },
            timed(resource, tile.time, filters, windows),
            { field: tile.time.name, bucket: "day" },
          );
    case "filter":
      return undefined;
    default: {
      const never: never = tile;
      return never;
    }
  }
}

function fromBuckets(
  tile: BandTile,
  buckets: readonly AggregateBucket[],
  windows: PeriodWindows,
): TileData | undefined {
  switch (tile.kind) {
    case "count":
      return undefined;
    case "breakdown": {
      const groups = breakdownGroups(
        tile.field,
        buckets.map(({ key, value }) => ({ key, count: value })),
      );
      return {
        kind: "breakdown",
        scope: "all",
        groups,
        total: groups.reduce((sum, group) => sum + group.count, 0),
      };
    }
    case "value": {
      if (tile.fn === "average" || tile.time === undefined) {
        return {
          kind: "value",
          scope: "all",
          value: buckets[0]?.value ?? 0,
          windowed: false,
          change: null,
        };
      }
      const current = totalWithin(buckets, windows.current);
      const previous =
        windows.previous === undefined ? undefined : totalWithin(buckets, windows.previous);
      return {
        kind: "value",
        scope: "all",
        value: current,
        windowed: true,
        ...(previous === undefined ? {} : { previous }),
        change: previous === undefined ? null : change(current, previous),
      };
    }
    case "filter":
      return undefined;
    default: {
      const never: never = tile;
      return never;
    }
  }
}

interface BandInput {
  readonly resource: AdminResource;
  readonly query: Query;
  readonly windows: PeriodWindows;
}

function settle<T>(
  query: UseQueryResult<T>,
  ready: (data: T) => TileData | undefined,
  fallback: () => TileState,
): TileState {
  if (query.error !== null) {
    return isUnsupported(query.error)
      ? fallback()
      : { status: "failed", retry: () => void query.refetch() };
  }
  if (query.data === undefined) return { status: "loading" };
  const data = ready(query.data);
  return data === undefined ? fallback() : { status: "ready", data };
}

function hasMore(result: ListResult, query: Query): boolean {
  if (result.nextCursor !== undefined || result.pagination?.next !== undefined) return true;
  if (result.total !== undefined) return result.total > result.items.length;
  const size = query.page.kind === "offset" ? query.page.perPage : query.page.first;
  return result.items.length >= size;
}

const FEWEST_AVERAGED = 4;

function trivialAverage(tile: BandTile, data: TileData, total: number | undefined): boolean {
  if (tile.kind !== "value" || tile.fn !== "average" || data.kind !== "value") return false;
  return data.value === 0 || (total !== undefined && total < FEWEST_AVERAGED);
}

const WHOLE_PAGE: Query["page"] = { kind: "offset", page: 1, perPage: 1000 };

function useLoadedRows(resource: AdminResource, query: Query, enabled: boolean) {
  const whole = resource.def.listing?.paginated === false;
  return useQuery({
    ...listQuery(resource, whole ? { ...query, page: WHOLE_PAGE } : query),
    enabled,
    retry: false,
  });
}

function ruleCount(rows: readonly object[], rule: Rule): number {
  return rows.filter((row) => evaluateRule(rule, { ...row })).length;
}

function ruleCounts(
  rows: readonly object[],
  counts: Readonly<Record<string, Rule>> | undefined,
): { readonly counts?: Readonly<Record<string, number>> } {
  if (counts === undefined) return {};
  return {
    counts: Object.fromEntries(
      Object.entries(counts).map(([name, rule]) => [name, ruleCount(rows, rule)]),
    ),
  };
}

export function useBandTile(tile: BandTile, input: BandInput): TileState {
  const { resource, query, windows } = input;
  const { timeZone } = useFormat();
  const capabilities = resource.capabilities();
  const searching = (query.search ?? "").trim() !== "";
  const ruled = tile.kind === "filter" ? tile.where : undefined;
  const named = tile.kind === "filter" ? tile.counts : undefined;
  const loaded = useLoadedRows(resource, query, ruled !== undefined || named !== undefined);
  const counting = capabilities.total && ruled === undefined;
  const aggregates = capabilities.aggregate !== "none" && !searching;
  const aggregate = tileRequest(tile, query.filters, resource, windows);
  const extra = tile.kind === "filter" ? tile.filters : [];
  const averaged = tile.kind === "value" && tile.fn === "average";
  const counted = useQuery({
    ...countQuery(resource, { ...query, filters: [...query.filters, ...extra] }),
    enabled: counting && (tile.kind === "count" || tile.kind === "filter" || averaged),
    retry: false,
  });
  const aggregated = useQuery({
    ...aggregateQuery(resource, aggregate ?? request({ fn: "count" }, []), timeZone),
    enabled: aggregates && aggregate !== undefined,
    retry: false,
  });
  const usePage =
    ruled === undefined &&
    (!counting ||
      (tile.kind !== "count" &&
        tile.kind !== "filter" &&
        (!aggregates || isUnsupported(aggregated.error))));
  const page = useQuery({ ...listQuery(resource, query), enabled: usePage, retry: false });
  const fromPage = (): TileState => {
    if (page.error !== null) return { status: "hidden" };
    if (page.data === undefined) return usePage ? { status: "loading" } : { status: "hidden" };
    const data = pageMeasure(tile, page.data.items, page.data.total, hasMore(page.data, query));
    return data === undefined ? { status: "hidden" } : { status: "ready", data };
  };
  if (tile.kind === "filter" && ruled !== undefined) {
    return settle(
      loaded,
      ({ items, total }) => ({
        kind: "filter",
        scope: total !== undefined && total > items.length ? "page" : "all",
        count: ruleCount(items, ruled),
        ...ruleCounts(items, named),
      }),
      () => ({ status: "hidden" }),
    );
  }
  const withCounts = (state: TileState): TileState =>
    named === undefined ||
    loaded.data === undefined ||
    state.status !== "ready" ||
    state.data.kind !== "filter"
      ? state
      : { status: "ready", data: { ...state.data, ...ruleCounts(loaded.data.items, named) } };
  if (tile.kind === "count" || tile.kind === "filter") {
    if (!counting) return withCounts(fromPage());
    const total = settle(
      counted,
      (value) =>
        value === undefined
          ? undefined
          : tile.kind === "filter"
            ? { kind: "filter", scope: "all", count: value }
            : { kind: "count", scope: "all", total: value },
      fromPage,
    );
    if (tile.kind === "filter") return withCounts(total);
    if (total.status !== "ready" || total.data.kind !== "count") return total;
    if (
      aggregate === undefined ||
      !aggregates ||
      aggregated.data === undefined ||
      windows.current.days === null
    ) {
      return total;
    }
    const days = bucketDays(aggregated.data, windows.current);
    return {
      status: "ready",
      data: { ...total.data, recent: { days, added: days.reduce((sum, n) => sum + n, 0) } },
    };
  }
  if (!aggregates) return fromPage();
  const state = settle(aggregated, (buckets) => fromBuckets(tile, buckets, windows), fromPage);
  if (state.status !== "ready" || state.data.scope !== "all") return state;
  if (averaged && counting && counted.isPending) return { status: "loading" };
  return trivialAverage(tile, state.data, counted.data) ? { status: "hidden" } : state;
}

const ROWS = "$rows";

export function useZeroShown(
  resource: AdminResource,
  query: Query,
  zero: MetricZero | undefined,
): boolean {
  const when = typeof zero === "object" ? zero.when : undefined;
  const page = useLoadedRows(resource, query, when !== undefined);
  if (when === undefined) return true;
  const rows = page.data?.items;
  return rows !== undefined && evaluateRule(when, { [ROWS]: rows });
}
