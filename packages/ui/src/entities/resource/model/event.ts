import type { FieldDef, ResourceDef } from "@admigo/core";
import type { DataShape } from "./archetype";
import { relationResource } from "./presentation";
import { isAssigneeName } from "./vocabulary";

type Row = Readonly<Record<string, unknown>>;

export interface EventPlan {
  readonly person: FieldDef | undefined;
  readonly assignee: FieldDef | undefined;
  readonly parent: FieldDef | undefined;
  readonly event: FieldDef | undefined;
  readonly body: FieldDef | undefined;
  readonly time: FieldDef | undefined;
  readonly status: FieldDef | undefined;
}

export function eventPlan(def: ResourceDef, shape: DataShape, tenant?: string): EventPlan {
  const relations = def.fields.filter(
    (field) =>
      field.type === "relation" &&
      field.relation?.kind === "belongsTo" &&
      relationResource(field) !== def.name &&
      relationResource(field) !== tenant,
  );
  const assignee = relations.find((field) => field !== shape.person && isAssigneeName(field.name));
  return {
    person: shape.person,
    assignee,
    parent: relations.find((field) => field !== shape.person && field !== assignee),
    event: shape.event,
    body: shape.body,
    time: shape.time,
    status: shape.status === shape.event ? undefined : shape.status,
  };
}

export interface EventTarget {
  readonly resource: string;
  readonly id: string | number;
}

export interface EventChange {
  readonly from: string;
  readonly to: string;
}

const KEY_SUFFIX = /_?id$/i;
const CHANGES: readonly (readonly [string, string])[] = [
  ["from", "to"],
  ["old", "new"],
  ["before", "after"],
  ["previous", "current"],
];

function plainRow(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;
}

function scalar(value: unknown): string | number | undefined {
  return typeof value === "string" || typeof value === "number" ? value : undefined;
}

export function eventTarget(
  def: ResourceDef,
  plan: EventPlan,
  row: Row,
  names: readonly string[],
): EventTarget | undefined {
  for (const field of def.fields.filter((candidate) => candidate.type === "json")) {
    const payload = plainRow(row[field.name]);
    if (payload === undefined) continue;
    for (const [key, value] of Object.entries(payload)) {
      if (!KEY_SUFFIX.test(key) || key.toLowerCase() === "id") continue;
      const stem = key.replace(KEY_SUFFIX, "").toLowerCase();
      const resource = names.find((name) => [stem, `${stem}s`, `${stem}es`].includes(name));
      const id = scalar(value);
      if (resource !== undefined && id !== undefined) return { resource, id };
    }
  }
  if (plan.parent !== undefined) {
    const target = relationResource(plan.parent);
    const value = row[plan.parent.name];
    const id = scalar(plainRow(value)?.["id"] ?? value);
    if (target !== undefined && id !== undefined) return { resource: target, id };
  }
  return undefined;
}

const ACTION_STEM = /^([a-z][a-z0-9_]*)[.:/]/i;

function resourceNamed(stem: string, names: readonly string[]): string | undefined {
  const lower = stem.toLowerCase();
  return names.find((name) => [lower, `${lower}s`, `${lower}es`].includes(name));
}

export function eventSubject(
  def: ResourceDef,
  plan: EventPlan,
  row: Row,
  names: readonly string[],
): EventTarget | undefined {
  const action = plan.event === undefined ? undefined : row[plan.event.name];
  const stem = typeof action === "string" ? ACTION_STEM.exec(action)?.[1] : undefined;
  const resource = stem === undefined ? undefined : resourceNamed(stem, names);
  if (resource === undefined || resource === def.name) return undefined;
  for (const field of def.fields.filter((candidate) => candidate.type === "json")) {
    const id = scalar(plainRow(row[field.name])?.["id"]);
    if (id !== undefined) return { resource, id };
  }
  return undefined;
}

export type PayloadDetail =
  | {
      readonly key: string;
      readonly kind: "record";
      readonly resource: string;
      readonly id: string | number;
    }
  | { readonly key: string; readonly kind: "text"; readonly value: string | number | boolean };

function namedResource(key: string, names: readonly string[]): string | undefined {
  if (!KEY_SUFFIX.test(key) || key.toLowerCase() === "id") return undefined;
  const stem = key.replace(KEY_SUFFIX, "").toLowerCase();
  return names.find((name) => [stem, `${stem}s`, `${stem}es`].includes(name));
}

export function payloadDetails(
  def: ResourceDef,
  plan: EventPlan,
  row: Row,
  names: readonly string[],
  field: FieldDef,
): readonly PayloadDetail[] {
  const target = eventTarget(def, plan, row, names);
  const change = eventChange(def, row);
  const pair = CHANGES.find(([before, after]) =>
    def.fields.some((candidate) => {
      const payload = candidate.type === "json" ? plainRow(row[candidate.name]) : undefined;
      return (
        payload !== undefined &&
        scalar(payload[before]) !== undefined &&
        scalar(payload[after]) !== undefined
      );
    }),
  );
  const changed = new Set(change === undefined || pair === undefined ? [] : pair);
  return Object.entries(plainRow(row[field.name]) ?? {}).flatMap(
    ([key, value]): PayloadDetail[] => {
      if (changed.has(key)) return [];
      const resource = namedResource(key, names);
      const id = scalar(value);
      if (resource !== undefined && id !== undefined) {
        const shown = target !== undefined && target.resource === resource && target.id === id;
        return shown ? [] : [{ key, kind: "record", resource, id }];
      }
      if (KEY_SUFFIX.test(key)) return [];
      return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? [{ key, kind: "text", value }]
        : [];
    },
  );
}

export function eventChange(def: ResourceDef, row: Row): EventChange | undefined {
  for (const field of def.fields.filter((candidate) => candidate.type === "json")) {
    const payload = plainRow(row[field.name]);
    if (payload === undefined) continue;
    for (const [before, after] of CHANGES) {
      const from = scalar(payload[before]);
      const to = scalar(payload[after]);
      if (from !== undefined && to !== undefined) return { from: String(from), to: String(to) };
    }
  }
  return undefined;
}
