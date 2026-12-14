import type { AdapterCapabilities } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { readProperty } from "../internal/property-path.js";
import type {
  AggregateBucket,
  AggregateRequest,
  FieldDef,
  OperationDef,
  ResourceDef,
} from "../model/index.js";
import { AGGREGATE_PROFILE } from "./conventions.js";
import { appendFilters } from "./mapping.js";
import type { RestQueryMapping } from "./mapping-types.js";
import { malformedAggregate } from "../internal/malformed-aggregate.js";

const { segment, metricParam, groupByParam, separator } = AGGREGATE_PROFILE;

export function aggregateOperation(
  r: ResourceDef,
  operations: readonly OperationDef[],
): OperationDef | undefined {
  const path = `${r.path}/${segment}`;
  return operations.find((op) => op.method === "get" && op.resource === r.name && op.path === path);
}

function wireValue(name: string, bucket: string | undefined): string {
  return bucket === undefined ? name : `${name}${separator}${bucket}`;
}

export function aggregateCapabilities(
  op: OperationDef | undefined,
): Pick<AdapterCapabilities, "aggregate" | "hourBuckets"> {
  if (op === undefined) return {};
  const hourly = `${separator}hour`;
  const groups = declaredValues(op, groupByParam) ?? [];
  return { aggregate: "native", hourBuckets: groups.some((value) => value.endsWith(hourly)) };
}

function declaredValues(op: OperationDef, name: string): readonly string[] | undefined {
  const param = op.params.find((p) => p.in === "query" && p.name === name);
  return param?.field.enumValues?.map(String);
}

function assertDeclared(op: OperationDef, name: string, value: string): void {
  const declared = declaredValues(op, name);
  if (declared === undefined || declared.includes(value)) return;
  throw new AdminError("unsupported", `${op.id} does not offer ${name} "${value}"`, {
    delivery: "notSent",
  });
}

export function aggregateUrl(
  op: OperationDef,
  request: AggregateRequest,
  mapping: RestQueryMapping,
  fields: readonly FieldDef[] = [],
): string {
  const { metric, groupBy } = request;
  const params = new URLSearchParams();
  const metricValue = wireValue(metric.fn, metric.field);
  assertDeclared(op, metricParam, metricValue);
  params.append(metricParam, metricValue);
  if (groupBy !== undefined) {
    const groupValue = wireValue(groupBy.field, groupBy.bucket);
    assertDeclared(op, groupByParam, groupValue);
    params.append(groupByParam, groupValue);
  }
  appendFilters(params, request.filters ?? [], mapping, fields);
  return `${op.path}?${params.toString()}`;
}

function bucketKey(key: unknown): string | null {
  if (key === null) return null;
  if (typeof key === "string") return key;
  if (typeof key === "number" || typeof key === "boolean") return String(key);
  throw malformedAggregate("a bucket key is not a scalar");
}

function bucketValue(value: unknown): number {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof number === "number" && Number.isFinite(number)) return number;
  throw malformedAggregate("a bucket value is not a number");
}

function bucketOf(entry: unknown): AggregateBucket {
  if (typeof entry !== "object" || entry === null || !("value" in entry)) {
    throw malformedAggregate("a bucket has no value");
  }
  const key = "key" in entry ? entry.key : null;
  return { key: bucketKey(key), value: bucketValue(entry.value) };
}

export function parseBuckets(body: unknown, mapping: RestQueryMapping): AggregateBucket[] {
  const entries = readProperty(body, mapping.response.itemsPath);
  if (!Array.isArray(entries))
    throw malformedAggregate(`no list at "${mapping.response.itemsPath}"`);
  return entries.map(bucketOf);
}
