import { TZDate } from "@date-fns/tz";
import { AdminError } from "@admigo/core";
import type { AdminResource, AggregateBucket, AggregateRequest } from "@admigo/core";
import { format, startOfISOWeek, startOfMonth } from "date-fns";
import type { TimeBucket } from "@/shared/lib";

const HOUR_MS = 3_600_000;
const HALF_HOUR_MS = HOUR_MS / 2;
const HOURLY_DAYS = 93;
const HOURLY_LIMIT = HOURLY_DAYS * 24;
const ISO_DAY = "yyyy-MM-dd";

type Aggregating = Pick<AdminResource, "def" | "capabilities" | "aggregate">;
type Metric = AggregateRequest["metric"];
type Fold = (left: number, right: number) => number;

const FOLDS: Readonly<Record<"count" | "sum" | "min" | "max", Fold>> = {
  count: (left, right) => left + right,
  sum: (left, right) => left + right,
  min: Math.min,
  max: Math.max,
};

function bound(request: AggregateRequest, field: string, ops: readonly string[]): number {
  const filter = request.filters?.find((item) => item.field === field && ops.includes(item.op));
  return typeof filter?.value === "string" ? Date.parse(filter.value) : Number.NaN;
}

function hourlyBucket(resource: Aggregating, request: AggregateRequest): TimeBucket | undefined {
  const { groupBy } = request;
  if (groupBy?.bucket === undefined || groupBy.bucket === "hour") return undefined;
  const field = resource.def.fields.find((item) => item.name === groupBy.field);
  if (field?.type !== "datetime" || resource.capabilities().hourBuckets !== true) return undefined;
  const upper = bound(request, groupBy.field, ["lt", "lte"]);
  const lower = bound(request, groupBy.field, ["gte", "gt"]);
  const hours = ((Number.isNaN(upper) ? Date.now() : upper) - lower) / HOUR_MS;
  return hours > 0 && hours <= HOURLY_LIMIT ? groupBy.bucket : undefined;
}

function startOf(key: string | null, bucket: TimeBucket, timeZone: string) {
  if (key === null) return null;
  const at = Date.parse(key);
  if (Number.isNaN(at)) return null;
  const local = new TZDate(at + HALF_HOUR_MS, timeZone);
  const start =
    bucket === "day" ? local : bucket === "week" ? startOfISOWeek(local) : startOfMonth(local);
  return format(start, ISO_DAY);
}

function regroup(
  hours: readonly AggregateBucket[],
  bucket: TimeBucket,
  timeZone: string,
  fold: Fold,
): ReadonlyMap<string | null, number> {
  const totals = new Map<string | null, number>();
  for (const hour of hours) {
    const key = startOf(hour.key, bucket, timeZone);
    const before = totals.get(key);
    totals.set(key, before === undefined ? hour.value : fold(before, hour.value));
  }
  return totals;
}

function sorted(totals: ReadonlyMap<string | null, number>): readonly AggregateBucket[] {
  return [...totals]
    .map(([key, value]) => ({ key, value }))
    .toSorted((left, right) => String(left.key).localeCompare(String(right.key)));
}

async function fromHours(
  resource: Aggregating,
  request: AggregateRequest,
  bucket: TimeBucket,
  timeZone: string,
  signal: AbortSignal | undefined,
): Promise<readonly AggregateBucket[]> {
  const field = request.groupBy?.field ?? "";
  const hours = (metric: Metric) =>
    resource.aggregate({ ...request, metric, groupBy: { field, bucket: "hour" } }, { signal });
  const { metric } = request;
  if (metric.fn !== "avg")
    return sorted(regroup(await hours(metric), bucket, timeZone, FOLDS[metric.fn]));
  const [sums, counts] = await Promise.all([
    hours({ fn: "sum", field: metric.field }),
    hours({ fn: "count", field: metric.field }),
  ]);
  const totals = regroup(sums, bucket, timeZone, FOLDS.sum);
  const sizes = regroup(counts, bucket, timeZone, FOLDS.count);
  return sorted(
    new Map(
      [...totals].flatMap(([key, value]) => {
        const size = sizes.get(key) ?? 0;
        return size === 0 ? [] : [[key, value / size] as const];
      }),
    ),
  );
}

export async function zonedAggregate(
  resource: Aggregating,
  request: AggregateRequest,
  timeZone: string,
  signal?: AbortSignal,
): Promise<readonly AggregateBucket[]> {
  const bucket = hourlyBucket(resource, request);
  if (bucket === undefined) return resource.aggregate(request, { signal });
  try {
    return await fromHours(resource, request, bucket, timeZone, signal);
  } catch (error) {
    if (error instanceof AdminError && error.kind === "unsupported" && error.delivery === "notSent")
      return resource.aggregate(request, { signal });
    throw error;
  }
}
