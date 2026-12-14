import type { AdapterRequestOptions } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { beforeSending } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import type {
  AggregateBucket,
  AggregateFn,
  AggregateRequest,
  FieldDef,
  ResourceDef,
  TimeBucket,
} from "../model/index.js";
import { identifier } from "./keys.js";
import { isMembership, withSelect } from "./membership.js";
import type { Joins } from "./membership.js";
import { queryParams } from "./query.js";
import type { Answer, Outgoing } from "./transport.js";
import type { ResourceOptions } from "./types.js";
import { malformedAggregate } from "../internal/malformed-aggregate.js";
import { unsupported } from "../internal/unsupported.js";

const MAX_GROUPS = 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

interface Accumulated {
  readonly value: number | null;
  readonly count: number;
}

interface Requirement {
  readonly types: ReadonlySet<FieldDef["type"]>;
  readonly role: string;
}

const NUMERIC: Requirement = {
  types: new Set(["number", "integer", "money"]),
  role: "aggregated as a number",
};
const TIME: Requirement = { types: new Set(["date", "datetime"]), role: "bucketed by time" };

function column(r: ResourceDef, name: string, requirement?: Requirement): string {
  const field = r.fields.find((f) => f.name === name);
  if (field === undefined) unsupported(`Unknown aggregate field ${name} on ${r.name}`);
  if (requirement !== undefined && !requirement.types.has(field.type))
    unsupported(`Field ${name} on ${r.name} cannot be ${requirement.role}`);
  return identifier(name);
}

function selection(r: ResourceDef, request: AggregateRequest, splitAverage: boolean): string {
  const { metric, groupBy } = request;
  const key =
    groupBy === undefined
      ? []
      : groupBy.bucket === undefined
        ? [`key:${column(r, groupBy.field)}`]
        : [`key:${column(r, groupBy.field, TIME)}::date`];
  if (metric.fn === "count")
    return [
      ...key,
      metric.field === undefined ? "value:count()" : `value:${column(r, metric.field)}.count()`,
    ].join(",");
  if (metric.field === undefined) unsupported(`Aggregate ${metric.fn} needs a field`);
  const field = column(r, metric.field, NUMERIC);
  const value = splitAverage
    ? [`value:${field}.sum()`, `n:${field}.count()`]
    : [`value:${field}.${metric.fn}()`];
  return [...key, ...value].join(",");
}

function bucketStart(day: unknown, bucket: TimeBucket | "hour"): string {
  if (typeof day !== "string" || !ISO_DATE.test(day))
    throw malformedAggregate("a time key is not a date");
  if (bucket === "day" || bucket === "hour") return day;
  if (bucket === "month") return `${day.slice(0, 7)}-01`;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw malformedAggregate("a time key is not a date");
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function groupKey(key: unknown): string | null {
  if (key === null) return null;
  if (typeof key === "string" || typeof key === "number" || typeof key === "boolean")
    return String(key);
  throw malformedAggregate("a group key is not a scalar");
}

function numberOrNull(value: unknown): number | null {
  if (value === null) return null;
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof number === "number" && Number.isFinite(number)) return number;
  throw malformedAggregate("a value is not a number");
}

function combine(fn: AggregateFn, left: number | null, right: number | null): number | null {
  if (left === null) return right;
  if (right === null) return left;
  if (fn === "min") return Math.min(left, right);
  if (fn === "max") return Math.max(left, right);
  return left + right;
}

function finalValue(fn: AggregateFn, partial: Accumulated, splitAverage: boolean): number | null {
  const value = splitAverage
    ? partial.count > 0 && partial.value !== null
      ? partial.value / partial.count
      : null
    : partial.value;
  if (value !== null) return value;
  return fn === "count" || fn === "sum" ? 0 : null;
}

function buckets(
  body: unknown,
  request: AggregateRequest,
  splitAverage: boolean,
  joined: boolean,
): AggregateBucket[] {
  if (!Array.isArray(body)) throw malformedAggregate("the body is not a list");
  if (body.length > MAX_GROUPS)
    throw new AdminError(
      "unsupported",
      `Aggregate has more than ${MAX_GROUPS} groups; narrow the filters or the time bucket`,
      { delivery: "answered" },
    );
  const { metric, groupBy } = request;
  const folds = joined || groupBy?.bucket === "week" || groupBy?.bucket === "month";
  const partials = new Map<string | null, Accumulated>();
  for (const row of body) {
    if (!isRecord(row)) throw malformedAggregate("a group is not an object");
    const key =
      groupBy === undefined
        ? null
        : groupBy.bucket === undefined
          ? groupKey(row["key"])
          : bucketStart(row["key"], groupBy.bucket);
    const next = {
      value: numberOrNull(row["value"]),
      count: splitAverage ? (numberOrNull(row["n"]) ?? 0) : 0,
    };
    const previous = partials.get(key);
    if (previous !== undefined && !folds) throw malformedAggregate("a group is repeated");
    partials.set(
      key,
      previous === undefined
        ? next
        : {
            value: combine(metric.fn, previous.value, next.value),
            count: previous.count + next.count,
          },
    );
  }
  const result = [...partials].flatMap(([key, partial]) => {
    const value = finalValue(metric.fn, partial, splitAverage);
    return value === null ? [] : [{ key, value }];
  });
  return groupBy?.bucket === undefined
    ? result
    : result.sort((a, b) => (a.key ?? "").localeCompare(b.key ?? ""));
}

export async function aggregateRows(
  send: (req: Outgoing) => Promise<Answer>,
  r: ResourceDef,
  settings: ResourceOptions,
  request: AggregateRequest,
  { call, joins }: { readonly call?: AdapterRequestOptions; readonly joins?: Joins } = {},
): Promise<AggregateBucket[]> {
  const bucket = request.groupBy?.bucket;
  if (bucket === "hour") unsupported("PostgREST aggregates cannot group by hour");
  const joined = (request.filters ?? []).some(isMembership);
  const splitAverage =
    request.metric.fn === "avg" && (joined || bucket === "week" || bucket === "month");
  const params = beforeSending(() => {
    const params = queryParams(r, { filters: request.filters ?? [] }, settings, {
      paginate: false,
      joins,
    });
    withSelect(params, selection(r, request, splitAverage));
    if (request.groupBy !== undefined && bucket === undefined)
      params.set("order", `${identifier(request.groupBy.field)}.asc`);
    params.set("limit", String(MAX_GROUPS + 1));
    return params;
  });
  const answer = await send({ path: r.path, method: "GET", resource: r, params, call });
  return buckets(answer.body, request, splitAverage, joined);
}
