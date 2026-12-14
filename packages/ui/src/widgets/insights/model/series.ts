import { AdminError } from "@admigo/core";
import type {
  AdminResource,
  AggregateBucket,
  AggregateRequest,
  FieldDef,
  Query,
} from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { aggregateQuery, boundable } from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import { change, rangeFilters, seriesPoints, settledPoints, totalWithin } from "@/shared/lib";
import type { DateWindow, PeriodWindows, SeriesPoint, TimeBucket } from "@/shared/lib";
import type { Metric, MetricSpec } from "./spec";
import { dailyBuckets, readRows, rowTotal } from "./rows";
import type { RowMetric, RowTotal } from "./rows";

export type Loaded<T> =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly data: T }
  | { readonly status: "missing" }
  | { readonly status: "failed"; readonly retry: () => void };

export interface MetricSeries {
  readonly points: readonly SeriesPoint[];
  readonly current: number;
  readonly previous: number;
  readonly change: number | null;
  readonly daily: readonly AggregateBucket[];
}

const DAY = "day";
const ROWS_STALE_MS = 60_000;
const NO_BUCKETS: readonly AggregateBucket[] = [];

export function isUnsupported(error: unknown): boolean {
  return error instanceof AdminError && error.kind === "unsupported";
}

function combine<T>(
  queries: readonly UseQueryResult<readonly AggregateBucket[]>[],
  select: (results: readonly (readonly AggregateBucket[])[]) => T,
): Loaded<T> {
  const active = queries.filter((query) => !query.isPending || query.fetchStatus !== "idle");
  if (active.some((query) => isUnsupported(query.error))) return { status: "missing" };
  const failed = active.find((query) => query.isError);
  if (failed !== undefined) return { status: "failed", retry: () => void failed.refetch() };
  if (active.some((query) => query.data === undefined)) return { status: "loading" };
  return { status: "ready", data: select(queries.map((query) => query.data ?? NO_BUCKETS)) };
}

function fieldOf(metric: Metric): FieldDef | undefined {
  return metric.fn === "count" ? undefined : metric.field;
}

function request(
  metric: AggregateRequest["metric"],
  filters: Query["filters"],
  groupBy?: AggregateRequest["groupBy"],
): AggregateRequest {
  return {
    metric,
    ...(groupBy === undefined ? {} : { groupBy }),
    ...(filters.length > 0 && { filters }),
  };
}

function summed(metric: Metric): AggregateRequest["metric"] {
  const field = fieldOf(metric);
  return field === undefined ? { fn: "count" } : { fn: "sum", field: field.name };
}

function totalOf(metric: Metric): AggregateRequest["metric"] {
  return metric.fn === "average" ? { fn: "avg", field: metric.field.name } : summed(metric);
}

function rowMetric(metric: Metric): RowMetric {
  return metric.fn === "count" ? { fn: "count" } : { fn: "sum", field: metric.field };
}

export function spanOf(windows: PeriodWindows): DateWindow {
  const { current, previous } = windows;
  return previous === undefined
    ? current
    : { ...current, from: previous.from, start: previous.start };
}

function requestedBucket(windows: PeriodWindows, bucket: TimeBucket): TimeBucket {
  return windows.previous === undefined ? bucket : DAY;
}

function ratio(
  sums: readonly AggregateBucket[],
  counts: readonly AggregateBucket[],
): readonly AggregateBucket[] {
  const byKey = new Map(counts.map((bucket) => [bucket.key, bucket.value]));
  return sums.map((bucket) => {
    const count = byKey.get(bucket.key) ?? 0;
    return { key: bucket.key, value: count === 0 ? 0 : bucket.value / count };
  });
}

interface Parts {
  readonly sums: readonly AggregateBucket[];
  readonly counts: readonly AggregateBucket[] | undefined;
  readonly current: number;
  readonly previous: number;
}

function assemble(
  parts: Parts,
  windows: PeriodWindows,
  bucket: TimeBucket,
  requested: TimeBucket,
): MetricSeries {
  const { sums, counts } = parts;
  const sumPoints = seriesPoints(sums, windows, bucket, requested);
  const countPoints =
    counts === undefined ? undefined : seriesPoints(counts, windows, bucket, requested);
  const points =
    countPoints === undefined
      ? sumPoints
      : sumPoints.map((point, index) => {
          const count = countPoints[index];
          return {
            key: point.key,
            current: count === undefined || count.current === 0 ? 0 : point.current / count.current,
            previous:
              count === undefined || count.previous === 0 ? 0 : point.previous / count.previous,
          };
        });
  return {
    points: settledPoints(points, windows.today),
    current: parts.current,
    previous: parts.previous,
    change: windows.previous === undefined ? null : change(parts.current, parts.previous),
    daily: counts === undefined ? sums : ratio(sums, counts),
  };
}

function bucketTotal(
  sums: readonly AggregateBucket[],
  counts: readonly AggregateBucket[] | undefined,
  window: DateWindow | undefined,
): number {
  if (window === undefined) return 0;
  const sum = totalWithin(sums, window);
  if (counts === undefined) return sum;
  const count = totalWithin(counts, window);
  return count === 0 ? 0 : sum / count;
}

function averageOf(total: RowTotal, metric: Metric): number {
  if (metric.fn !== "average") return total.sum;
  return total.count === 0 ? 0 : total.sum / total.count;
}

function useRowSeries(
  spec: MetricSpec,
  windows: PeriodWindows,
  bucket: TimeBucket,
): UseQueryResult<MetricSeries> {
  const { resource, metric, time } = spec;
  const { timeZone } = useFormat();
  const bounded = boundable(resource, time);
  const filters = [
    ...spec.filters,
    ...(bounded ? rangeFilters(time, spanOf(windows), windows.open) : []),
  ];
  return useQuery({
    queryKey: [resource.def.name, "rows", time.name, filters],
    queryFn: ({ signal }) => readRows(resource, filters, signal),
    select: (rows): MetricSeries => {
      const measure = rowMetric(metric);
      const sums = dailyBuckets(rows, time, measure, timeZone);
      const counts =
        metric.fn === "average" ? dailyBuckets(rows, time, { fn: "count" }, timeZone) : undefined;
      const total = (window: DateWindow | undefined) =>
        window === undefined ? 0 : averageOf(rowTotal(rows, time, measure, window), metric);
      return assemble(
        { sums, counts, current: total(windows.current), previous: total(windows.previous) },
        windows,
        bucket,
        DAY,
      );
    },
    enabled: spec.source === "rows",
    retry: false,
    staleTime: ROWS_STALE_MS,
  });
}

function fromRows(rows: UseQueryResult<MetricSeries>): Loaded<MetricSeries> {
  if (rows.error !== null) {
    return isUnsupported(rows.error)
      ? { status: "missing" }
      : { status: "failed", retry: () => void rows.refetch() };
  }
  return rows.data === undefined ? { status: "loading" } : { status: "ready", data: rows.data };
}

export function useMetricSeries(
  spec: MetricSpec,
  windows: PeriodWindows,
  bucket: TimeBucket,
): Loaded<MetricSeries> {
  const { resource, metric, time, filters } = spec;
  const aggregated = spec.source === "aggregate";
  const bounded = boundable(resource, time);
  const requested = requestedBucket(windows, bucket);
  const groupBy = { field: time.name, bucket: requested };
  const span = bounded ? rangeFilters(time, spanOf(windows), windows.open) : [];
  const { timeZone } = useFormat();
  const sums = useQuery({
    ...aggregateQuery(resource, request(summed(metric), [...filters, ...span], groupBy), timeZone),
    enabled: aggregated,
    retry: false,
  });
  const counts = useQuery({
    ...aggregateQuery(resource, request({ fn: "count" }, [...filters, ...span], groupBy), timeZone),
    enabled: aggregated && metric.fn === "average",
    retry: false,
  });
  const current = useQuery({
    ...aggregateQuery(
      resource,
      request(totalOf(metric), [...filters, ...rangeFilters(time, windows.current, windows.open)]),
    ),
    enabled: aggregated && bounded,
    retry: false,
  });
  const previous = useQuery({
    ...aggregateQuery(
      resource,
      request(totalOf(metric), [
        ...filters,
        ...(windows.previous === undefined ? [] : rangeFilters(time, windows.previous, false)),
      ]),
    ),
    enabled: aggregated && bounded && windows.previous !== undefined,
    retry: false,
  });
  const rows = useRowSeries(spec, windows, bucket);
  if (!aggregated) return fromRows(rows);
  return combine(
    [sums, counts, current, previous],
    ([sumBuckets = NO_BUCKETS, countBuckets, currentTotal, previousTotal]) => {
      const averaged = metric.fn === "average" ? countBuckets : undefined;
      const exact = (answer: readonly AggregateBucket[] | undefined, window?: DateWindow) =>
        bounded ? (answer?.[0]?.value ?? 0) : bucketTotal(sumBuckets, averaged, window);
      return assemble(
        {
          sums: sumBuckets,
          counts: averaged,
          current: exact(currentTotal, windows.current),
          previous: exact(previousTotal, windows.previous),
        },
        windows,
        bucket,
        requested,
      );
    },
  );
}

export function useGroups(
  resource: AdminResource,
  field: FieldDef,
  metric: Metric,
  filters: Query["filters"] = [],
): Loaded<readonly AggregateBucket[]> {
  const query = useQuery({
    ...aggregateQuery(resource, request(summed(metric), filters, { field: field.name })),
    retry: false,
  });
  return combine([query], ([buckets = NO_BUCKETS]) => buckets);
}
