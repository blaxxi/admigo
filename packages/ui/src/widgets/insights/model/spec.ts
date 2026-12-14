import type { Admin, AdminResource, FieldDef, Query } from "@admigo/core";
import { eventField } from "@/entities/resource";
import type { MetricPolarity } from "@/shared/config";

export type Metric =
  | { readonly fn: "count" }
  | { readonly fn: "sum"; readonly field: FieldDef }
  | { readonly fn: "average"; readonly field: FieldDef };

export type MetricName = "count" | `sum:${string}` | `average:${string}`;

export type MetricSource = "aggregate" | "rows";

export interface MetricSpec {
  readonly id: string;
  readonly resource: AdminResource;
  readonly metric: Metric;
  readonly time: FieldDef;
  readonly polarity: MetricPolarity;
  readonly label?: string;
  readonly filters: Query["filters"];
  readonly source: MetricSource;
  readonly format?: (value: number) => string;
}

export const COUNT: Metric = { fn: "count" };

function invalid(widget: string, message: string): Error {
  return new Error(`${widget}: ${message}`);
}

export function resourceNamed(admin: Admin, name: string, widget: string): AdminResource {
  const resource = admin.findResource(name);
  if (resource === undefined) throw invalid(widget, `there is no resource "${name}".`);
  return resource;
}

export function fieldNamed(resource: AdminResource, name: string, widget: string): FieldDef {
  const field = resource.def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) {
    throw invalid(widget, `"${resource.def.name}" has no field "${name}".`);
  }
  return field;
}

export function metricNamed(resource: AdminResource, name: MetricName, widget: string): Metric {
  if (name === "count") return COUNT;
  const [fn, field = ""] = name.split(":");
  const def = fieldNamed(resource, field, widget);
  return fn === "average" ? { fn: "average", field: def } : { fn: "sum", field: def };
}

export function timeNamed(
  resource: AdminResource,
  name: string | undefined,
  widget: string,
): FieldDef {
  if (name !== undefined) return fieldNamed(resource, name, widget);
  const time = eventField(resource.def);
  if (time === undefined) {
    throw invalid(widget, `"${resource.def.name}" has no date field; pass time.`);
  }
  return time;
}

export interface MetricOptions {
  readonly metric?: MetricName;
  readonly time?: string;
  readonly filters?: Query["filters"];
  readonly label?: string;
  readonly polarity?: MetricPolarity;
  readonly source?: MetricSource;
  readonly format?: (value: number) => string;
}

export function metricSpec(
  resource: AdminResource,
  options: MetricOptions,
  widget: string,
): MetricSpec {
  const metric = metricNamed(resource, options.metric ?? "count", widget);
  const time = timeNamed(resource, options.time, widget);
  const filters = options.filters ?? [];
  const key = metric.fn === "count" ? "count" : `${metric.fn}:${metric.field.name}`;
  return {
    id: `${resource.def.name}:${key}:${time.name}:${JSON.stringify(filters)}`,
    resource,
    metric,
    time,
    polarity: options.polarity ?? (metric.fn === "average" ? "neutral" : "up-good"),
    filters,
    source: options.source ?? "aggregate",
    ...(options.label === undefined ? {} : { label: options.label }),
    ...(options.format === undefined ? {} : { format: options.format }),
  };
}
