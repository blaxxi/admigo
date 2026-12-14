import { isRecord } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { FieldDef, ResourceDef } from "@admigo/core";
import type { LifecycleTimelineSetting } from "@/shared/config";

type Row = Readonly<Record<string, unknown>>;

export interface LifecycleStep {
  readonly to: string;
  readonly label: string;
}

export function lifecycleField(def: ResourceDef): FieldDef | undefined {
  return def.fields.find((field) => field.lifecycle !== undefined);
}

export interface StepEnds {
  readonly from: string;
  readonly to: string;
  readonly back: boolean;
}

export function lifecycleOrder(field: FieldDef): readonly string[] {
  const values = (field.enumValues ?? []).map(String);
  return values.length > 0 ? values : Object.keys(field.lifecycle?.transitions ?? {});
}

export function canMove(field: FieldDef, row: Row, to: string): boolean {
  const lifecycle = field.lifecycle;
  if (lifecycle === undefined) return true;
  const from = row[field.name];
  if (String(from) === to) return true;
  const path = lifecycle.allowedFrom;
  if (path !== undefined) return evaluateRule({ field: path, op: "eq", value: to }, { ...row });
  const declared = typeof from === "string" ? lifecycle.transitions[from] : undefined;
  return declared === undefined || declared.includes(to);
}

export function nextSteps(
  field: FieldDef,
  value: unknown,
  name: (ends: StepEnds) => string,
  record: Row = { [field.name]: value },
): readonly LifecycleStep[] {
  const lifecycle = field.lifecycle;
  if (typeof value !== "string" || lifecycle === undefined) return [];
  const order = lifecycleOrder(field);
  const rank = (state: string) => order.indexOf(state);
  const candidates =
    lifecycle.allowedFrom === undefined
      ? (lifecycle.transitions[value] ?? [])
      : order.filter((to) => to !== value && canMove(field, record, to));
  return candidates.map((to) => ({
    to,
    label:
      lifecycle.steps?.[value]?.[to] ??
      lifecycle.actions?.[to] ??
      name({ from: value, to, back: rank(to) !== -1 && rank(to) < rank(value) }),
  }));
}

export interface TimelineStep {
  readonly value: string;
  readonly state: "done" | "current" | "next";
  readonly at?: string;
  readonly from?: string;
}

export interface TimelinePlan {
  readonly steps: readonly TimelineStep[];
  readonly offPath: boolean;
}

const DEFAULT_TO = "to";
const DEFAULT_AT = "created_at";

function stamp(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
}

function firstMoves(
  record: Readonly<Record<string, unknown>>,
  input: LifecycleTimelineSetting,
): ReadonlyMap<string, string> {
  const history = input.historyField === undefined ? undefined : record[input.historyField];
  const to = input.toField ?? DEFAULT_TO;
  const at = input.atField ?? DEFAULT_AT;
  const moves = new Map<string, string>();
  if (!Array.isArray(history)) return moves;
  for (const entry of history) {
    if (!isRecord(entry)) continue;
    const state = entry[to];
    const when = stamp(entry[at]);
    if (typeof state !== "string" || when === undefined) continue;
    const known = moves.get(state);
    if (known === undefined || Date.parse(when) < Date.parse(known)) moves.set(state, when);
  }
  return moves;
}

export function lifecycleTimeline(
  field: FieldDef,
  record: Readonly<Record<string, unknown>>,
  input: LifecycleTimelineSetting,
): TimelinePlan {
  const order = input.steps ?? lifecycleOrder(field);
  const current = record[field.name];
  const reached = typeof current === "string" ? order.indexOf(current) : -1;
  const moves = firstMoves(record, input);
  const steps = order.map((value, index): TimelineStep => {
    const state =
      reached === -1 || index > reached ? "next" : index === reached ? "current" : "done";
    const moved = moves.get(value);
    if (moved !== undefined) return { value, state, at: moved };
    const fallback = input.fallbacks?.[value];
    const at = fallback === undefined ? undefined : stamp(record[fallback]);
    return at === undefined || fallback === undefined
      ? { value, state }
      : { value, state, at, from: fallback };
  });
  return { steps, offPath: reached === -1 };
}
