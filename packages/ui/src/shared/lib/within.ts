import type { FieldDef, Query, ResourceDef } from "@admigo/core";
import { TZDate } from "@date-fns/tz";
import { format, isValid, parseISO, subDays } from "date-fns";
import { calendarWindow, rangeFilters } from "./period";
import type { CalendarPeriod, PeriodPreset } from "./period";

type Filter = Query["filters"][number];
type Dated = Pick<FieldDef, "name" | "type">;

export const WITHIN = "within";
export const WITHIN_PRESETS = [
  "today",
  "yesterday",
  "week",
  "7d",
  "30d",
  "90d",
  "month",
  "last_month",
  "year",
] as const satisfies readonly PeriodPreset[] & NonNullable<FieldDef["filterPeriods"]>;
export type WithinPreset = (typeof WITHIN_PRESETS)[number];
export interface WithinRange {
  readonly from: string;
  readonly to: string;
}
export type WithinValue = WithinPreset | WithinRange;
export interface WithinFilter {
  readonly field: string;
  readonly op: typeof WITHIN;
  readonly value: WithinValue;
}

const ISO_DATE = "yyyy-MM-dd";
const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const FILTER_KEY = "f.";
const LOWER = "gte";
const UPPER = "lt";

export function withinPresets(field: Pick<FieldDef, "filterPeriods">): readonly WithinPreset[] {
  const own = field.filterPeriods;
  return own === undefined
    ? WITHIN_PRESETS
    : WITHIN_PRESETS.filter((preset) => own.includes(preset));
}

export function isDated(field: Pick<FieldDef, "type">): boolean {
  return field.type === "date" || field.type === "datetime";
}

function isDay(text: unknown): text is string {
  return typeof text === "string" && DAY_TEXT.test(text) && isValid(parseISO(text));
}

export function withinValue(value: unknown): WithinValue | undefined {
  const preset = WITHIN_PRESETS.find((candidate) => candidate === value);
  if (preset !== undefined) return preset;
  if (typeof value !== "object" || value === null) return undefined;
  const from = "from" in value ? value.from : undefined;
  const to = "to" in value ? value.to : undefined;
  return isDay(from) && isDay(to) ? { from, to } : undefined;
}

const origins = new WeakMap<object, WithinPreset>();

function remember(filters: readonly Filter[], preset: WithinPreset): void {
  for (const filter of filters) origins.set(filter, preset);
}

export function withinFilters(field: Dated, value: unknown, now: Date, timeZone: string): Filter[] {
  const within = withinValue(value);
  if (within === undefined || !isDated(field)) return [];
  const period: CalendarPeriod = within;
  const bounds = [...rangeFilters(field, calendarWindow(period, now, timeZone), false)];
  if (typeof within === "string") remember(bounds, within);
  return bounds;
}

export function withinOrigins(filters: readonly Filter[]): ReadonlyMap<string, WithinPreset> {
  return new Map(
    filters.flatMap((filter) => {
      const preset = origins.get(filter);
      return preset === undefined ? [] : [[filter.field, preset] as const];
    }),
  );
}

export function markWithin(
  filters: readonly Filter[],
  params: URLSearchParams,
  def: Pick<ResourceDef, "fields">,
  prefix = "",
): void {
  for (const field of def.fields) {
    const preset = withinValue(params.get(keyOf(prefix, field.name, WITHIN)));
    if (typeof preset !== "string") continue;
    remember(
      filters.filter((filter) => filter.field === field.name),
      preset,
    );
  }
}

function sameBounds(left: readonly Filter[], right: readonly Filter[]): boolean {
  return (
    left.length === right.length &&
    left.every((filter, index) => {
      const other = right[index];
      return other !== undefined && other.op === filter.op && other.value === filter.value;
    })
  );
}

function dayOf(field: Dated, value: unknown, timeZone: string): string | undefined {
  if (field.type === "date") return isDay(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return undefined;
  return format(new TZDate(instant.getTime(), timeZone), ISO_DATE);
}

function foldedValue(
  field: Dated,
  bounds: readonly Filter[],
  now: Date,
  timeZone: string,
  custom: boolean,
  preferred?: WithinPreset,
): WithinValue | undefined {
  const preset = [...(preferred === undefined ? [] : [preferred]), ...WITHIN_PRESETS].find(
    (candidate) => sameBounds(withinFilters(field, candidate, now, timeZone), bounds),
  );
  if (preset !== undefined || !custom) return preset;
  const first = dayOf(field, bounds[0]?.value, timeZone);
  const next = dayOf(field, bounds[1]?.value, timeZone);
  if (first === undefined || next === undefined) return undefined;
  const range = { from: first, to: format(subDays(parseISO(next), 1), ISO_DATE) };
  if (range.from > range.to) return undefined;
  return sameBounds(withinFilters(field, range, now, timeZone), bounds) ? range : undefined;
}

function boundsOf(filters: readonly Filter[], name: string): Filter[] | undefined {
  const own = filters.filter((filter) => filter.field === name);
  const lower = own.filter((filter) => filter.op === LOWER);
  const upper = own.filter((filter) => filter.op === UPPER);
  const [first] = lower;
  const [last] = upper;
  return lower.length === 1 && upper.length === 1 && first !== undefined && last !== undefined
    ? [first, last]
    : undefined;
}

export function foldWithin(
  filters: readonly Filter[],
  def: Pick<ResourceDef, "fields">,
  now: Date,
  timeZone: string,
): (Filter | WithinFilter)[] {
  const folded = new Map<string, WithinFilter>();
  for (const field of def.fields) {
    if (!isDated(field)) continue;
    const bounds = boundsOf(filters, field.name);
    const value =
      bounds &&
      foldedValue(field, bounds, now, timeZone, true, withinOrigins(bounds).get(field.name));
    if (value !== undefined) folded.set(field.name, { field: field.name, op: WITHIN, value });
  }
  const placed = new Set<string>();
  return filters.flatMap((filter): (Filter | WithinFilter)[] => {
    const within = folded.get(filter.field);
    if (within === undefined || (filter.op !== LOWER && filter.op !== UPPER)) return [filter];
    if (placed.has(filter.field)) return [];
    placed.add(filter.field);
    return [within];
  });
}

function keyOf(prefix: string, field: string, op: string): string {
  return `${prefix}${FILTER_KEY}${field}.${op}`;
}

export function expandWithinSearch(
  params: URLSearchParams,
  def: Pick<ResourceDef, "fields">,
  now: Date,
  timeZone: string,
  prefix = "",
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const field of def.fields) {
    const key = keyOf(prefix, field.name, WITHIN);
    const raw = next.get(key);
    if (raw === null) continue;
    next.delete(key);
    for (const bound of withinFilters(field, raw, now, timeZone)) {
      next.append(keyOf(prefix, field.name, bound.op), String(bound.value));
    }
  }
  return next;
}

export function foldWithinSearch(
  params: URLSearchParams,
  def: Pick<ResourceDef, "fields">,
  now: Date,
  timeZone: string,
  prefix = "",
  preferred: ReadonlyMap<string, WithinPreset> = new Map(),
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const field of def.fields) {
    if (!isDated(field)) continue;
    const lower = next.getAll(keyOf(prefix, field.name, LOWER));
    const upper = next.getAll(keyOf(prefix, field.name, UPPER));
    if (lower.length !== 1 || upper.length !== 1) continue;
    const bounds: Filter[] = [
      { field: field.name, op: LOWER, value: lower[0] },
      { field: field.name, op: UPPER, value: upper[0] },
    ];
    const preset = foldedValue(field, bounds, now, timeZone, false, preferred.get(field.name));
    if (typeof preset !== "string") continue;
    next.delete(keyOf(prefix, field.name, LOWER));
    next.delete(keyOf(prefix, field.name, UPPER));
    next.append(keyOf(prefix, field.name, WITHIN), preset);
  }
  return next;
}
