import { isEmptyValue } from "@admigo/core/primitives";
import type { FieldDef, Query, ResourceDef } from "@admigo/core";
import { TZDate } from "@date-fns/tz";
import { format as formatDate } from "date-fns";
import { isEqual } from "es-toolkit/predicate";
import { isPhone } from "@/entities/resource";
import { defaultKindFormat, kindText } from "@/shared/config";
import type { FilterBounds, KindFormat, KindParts } from "@/shared/config";
import {
  browserZone,
  displayPhone,
  foldWithin,
  isDated,
  searchablePhone,
  WITHIN,
  withinFilters,
} from "@/shared/lib";
import type { PhoneCountry } from "@/shared/lib";
import type {
  FilterField,
  FilterOperator,
  FilterQuery,
  FilterRule,
  FilterValueType,
} from "@/shared/ui/reui";

import { boundField, boundPath } from "./bound-filters";

export type Filter = Query["filters"][number];
export type FilterOp = Filter["op"];
type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

export interface FilterNaming {
  readonly field: (def: ResourceDef, field: FieldDef) => string;
  readonly enumValue: (def: ResourceDef, field: FieldDef, value: EnumValue) => string;
  readonly operator: (op: FilterOp | typeof WITHIN) => string;
  readonly unset?: string;
}

export const UNSET = "$unset";
const PRESET = "$preset:";

const BOOLEANS = [true, false] as const;

function booleanOptions(def: ResourceDef, field: FieldDef, naming: FilterNaming) {
  const own = { ...field.enumLabels, ...field.surfaces?.filter?.enumLabels };
  if (!BOOLEANS.some((value) => own[String(value)] !== undefined)) return undefined;
  return BOOLEANS.map((value) => ({
    value: String(value),
    label: naming.enumValue(def, field, value),
  }));
}

function choiceOptions(
  def: ResourceDef,
  field: FieldDef,
  ops: readonly FilterOp[],
  naming: FilterNaming,
) {
  if (field.type === "boolean") return booleanOptions(def, field, naming);
  if (field.enumValues === undefined) return undefined;
  const presets = (field.filterPresets ?? []).map((preset, index) => ({
    value: `${PRESET}${index}`,
    label: preset.label,
  }));
  const values = field.enumValues.map((value) => ({
    value: String(value),
    label: naming.enumValue(def, field, value),
  }));
  const unset =
    field.nullable && ops.includes("isNull") && naming.unset !== undefined
      ? [{ value: UNSET, label: naming.unset, exclusive: true }]
      : [];
  return [...presets, ...values, ...unset];
}

function expandPresets(field: FieldDef, value: unknown): unknown {
  if (field.filterPresets === undefined) return value;
  const values = Array.isArray(value) ? value : [value];
  const expanded = values.flatMap((item: unknown) => {
    if (typeof item !== "string" || !item.startsWith(PRESET)) return [item];
    const preset = field.filterPresets?.[Number(item.slice(PRESET.length))];
    return preset === undefined ? [] : preset.values.map(String);
  });
  const unique = [...new Set(expanded)];
  return Array.isArray(value) ? unique : (unique[0] ?? value);
}

function isUnset(value: unknown): boolean {
  return value === UNSET || (Array.isArray(value) && value.includes(UNSET));
}

const ROOT_ID = "root";

const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer", "money"]);
const ARITY: Partial<Record<FilterOp, FilterOperator["arity"]>> = {
  in: "many",
  notIn: "many",
  isNull: "none",
  hasAny: "many",
  hasAll: "many",
  hasNone: "many",
};
const INVERSE: Partial<Record<FilterOp, FilterOp>> = {
  eq: "neq",
  neq: "eq",
  in: "notIn",
  notIn: "in",
  lt: "gte",
  gte: "lt",
  gt: "lte",
  lte: "gt",
  hasAny: "hasNone",
  hasNone: "hasAny",
};
const MEMBERSHIP: ReadonlySet<FilterOp> = new Set(["hasAny", "hasAll", "hasNone"]);
const CANONICAL_INTEGER = /^-?(?:0|[1-9]\d*)$/;

function valueType(field: FieldDef): FilterValueType {
  if (field.type === "enum") return "select";
  if (field.type === "boolean") return "boolean";
  if (NUMERIC.has(field.type)) return "number";
  return "text";
}

function isOp(value: string, ops: readonly FilterOp[]): value is FilterOp {
  return ops.some((op) => op === value);
}

function phoneText(value: unknown, home: PhoneCountry): string {
  const values = Array.isArray(value) ? value : [value];
  return values
    .filter((item) => item !== undefined && item !== null && item !== "")
    .map((item) => displayPhone(String(item), home).text)
    .join(", ");
}

export type KindOf = (field: FieldDef) => KindParts | undefined;

function kindOps(kind: KindParts | undefined, ops: readonly FilterOp[]): readonly FilterOp[] {
  const preferred = kind?.operators?.filter((op) => ops.includes(op)) ?? [];
  return preferred.length === 0 ? ops : preferred;
}

function kindValueText(kind: KindParts, field: FieldDef, format: KindFormat) {
  return ({ value }: { readonly value: unknown }) =>
    (Array.isArray(value) ? value : [value])
      .filter((item) => item !== undefined && item !== null && item !== "")
      .map((item) => kindText(kind, item, field, format) ?? String(item))
      .join(", ");
}

export function filterFields(
  def: ResourceDef,
  supported: readonly FilterOp[],
  naming: FilterNaming,
  home: PhoneCountry,
  kindOf: KindOf = () => undefined,
  format: KindFormat = { ...defaultKindFormat(), resource: def.name, country: home },
): FilterField[] {
  return def.fields.flatMap((field): FilterField[] => {
    const found = kindOf(field);
    const kind = found?.native === true ? undefined : found;
    const ops = kindOps(
      kind,
      (field.filterOps ?? []).filter(
        (op) => supported.includes(op) && MEMBERSHIP.has(op) === (field.type === "list"),
      ),
    );
    const hidden =
      (field.writeOnly === true && field.filterParams === undefined) ||
      field.absentFrom?.includes("filter") === true;
    if (ops.length === 0 || hidden || field.type === "json") return [];
    const ranged = isDated(field) && ops.includes("gte") && ops.includes("lt");
    const operators = [
      ...(ranged ? [{ value: WITHIN, label: naming.operator(WITHIN) }] : []),
      ...ops.map((op): FilterOperator => {
        const inverse = INVERSE[op];
        return {
          value: op,
          label: naming.operator(op),
          arity: ARITY[op],
          ...(inverse !== undefined && ops.includes(inverse) ? { inverse } : {}),
        };
      }),
    ];
    const options = choiceOptions(def, field, field.filterOps ?? [], naming);
    return [
      {
        id: field.name,
        label: naming.field(def, field),
        type: valueType(field),
        operators,
        defaultOperator: operators[0]?.value,
        ...(options === undefined ? {} : { options }),
        ...(isPhone(field)
          ? { valueText: ({ value }: { readonly value: unknown }) => phoneText(value, home) }
          : {}),
        ...(kind === undefined ? {} : { valueText: kindValueText(kind, field, format) }),
      },
    ];
  });
}

const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_TEXT = /^\d{4}-\d{2}-\d{2}T/;

function zonedMidnight(value: unknown, timeZone: string): unknown {
  if (typeof value !== "string" || !DAY_TEXT.test(value)) return value;
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(new TZDate(year, month - 1, day, timeZone).getTime()).toISOString();
}

function zonedDay(value: unknown, timeZone: string): unknown {
  if (typeof value !== "string" || !INSTANT_TEXT.test(value)) return value;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return value;
  return formatDate(new TZDate(instant.getTime(), timeZone), "yyyy-MM-dd");
}

function shownValue(def: ResourceDef | undefined, filter: Filter, timeZone: string | undefined) {
  const field = def?.fields.find((candidate) => candidate.name === filter.field);
  if (field?.type !== "datetime" || timeZone === undefined) return filter.value;
  return Array.isArray(filter.value)
    ? filter.value.map((item: unknown) => zonedDay(item, timeZone))
    : zonedDay(filter.value, timeZone);
}

function zoneOf(timeZone: string | undefined): string {
  return timeZone ?? browserZone();
}

export function toFilterQuery(
  filters: readonly Filter[],
  def?: ResourceDef,
  timeZone?: string,
  now: Date = new Date(),
  bounds: Readonly<Record<string, FilterBounds>> = {},
): FilterQuery {
  const unbounded = def?.fields.filter((field) => !Object.hasOwn(bounds, field.name));
  const shown =
    unbounded === undefined
      ? filters
      : foldWithin(filters, { fields: unbounded }, now, zoneOf(timeZone));
  return {
    id: ROOT_ID,
    type: "group",
    combinator: "and",
    rules: shown.map((filter, index): FilterRule => ({
      id: `${index}:${filter.field}:${filter.op}`,
      type: "rule",
      path: [boundPath(filter.field, filter.op, bounds)],
      operator: filter.op,
      value:
        filter.op === WITHIN
          ? filter.value
          : filter.op === "isNull"
            ? undefined
            : shownValue(def, filter, timeZone),
    })),
  };
}

function memberId(value: unknown): unknown {
  return typeof value === "string" &&
    CANONICAL_INTEGER.test(value) &&
    Number.isSafeInteger(Number(value))
    ? Number(value)
    : value;
}

function coerce(field: FieldDef, value: unknown, home: PhoneCountry): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => coerce(field, item, home));
  if (field.type === "list") return memberId(value);
  if (isPhone(field) && typeof value === "string") return searchablePhone(value.trim(), home);
  if (NUMERIC.has(field.type) && typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isNaN(number) ? value : number;
  }
  if (field.type === "enum" && field.enumValues !== undefined) {
    return field.enumValues.find((option) => String(option) === String(value)) ?? value;
  }
  return value;
}

export function paramFilters(
  def: ResourceDef,
  params: URLSearchParams,
  home: PhoneCountry,
): readonly Filter[] {
  return def.fields.flatMap((field): Filter[] => {
    const value = params.get(field.name);
    return value === null || value === "" || !(field.filterOps ?? []).includes("eq")
      ? []
      : [{ field: field.name, op: "eq", value: coerce(field, value, home) }];
  });
}

export function fromFilterQuery(
  query: FilterQuery,
  def: ResourceDef,
  supported: readonly FilterOp[],
  home: PhoneCountry,
  timeZone?: string,
  now: Date = new Date(),
): Filter[] {
  return query.rules.flatMap((node): Filter[] => {
    if (node.type !== "rule") return fromFilterQuery(node, def, supported, home, timeZone, now);
    const name = boundField(node.path[0] ?? "");
    const field = def.fields.find((candidate) => candidate.name === name);
    if (field !== undefined && node.operator === WITHIN)
      return withinFilters(field, node.value, now, zoneOf(timeZone));
    if (field === undefined || !isOp(node.operator, supported)) return [];
    if (node.operator === "isNull" || (isUnset(node.value) && supported.includes("isNull")))
      return [{ field: field.name, op: "isNull", value: true }];
    if (isEmptyValue(node.value)) return [];
    const coerced = coerce(field, expandPresets(field, node.value), home);
    const value =
      field.type === "datetime" && timeZone !== undefined
        ? Array.isArray(coerced)
          ? coerced.map((item: unknown) => zonedMidnight(item, timeZone))
          : zonedMidnight(coerced, timeZone)
        : coerced;
    return [{ field: field.name, op: node.operator, value }];
  });
}

export function filterSource(field: FieldDef): FieldDef["options"] {
  return field.surfaces?.filter?.options ?? field.options;
}

function parentsOf(field: FieldDef): readonly string[] {
  const source = filterSource(field);
  const none: readonly { readonly field: string }[] = [];
  return source?.kind === "resource" || source?.kind === "operation"
    ? none.concat(source.dependsOn ?? none).map((dependency) => dependency.field)
    : [];
}

function filtersOf(filters: readonly Filter[], name: string): readonly Filter[] {
  return filters.filter((filter) => filter.field === name);
}

export function withoutStaleDependents(
  def: ResourceDef,
  before: readonly Filter[],
  after: readonly Filter[],
): readonly Filter[] {
  const stale = def.fields.find((field) => {
    const own = filtersOf(after, field.name);
    return (
      own.length > 0 &&
      parentsOf(field).some(
        (parent) => !isEqual(filtersOf(before, parent), filtersOf(after, parent)),
      ) &&
      isEqual(filtersOf(before, field.name), own)
    );
  });
  if (stale === undefined) return after;
  return withoutStaleDependents(
    def,
    before,
    after.filter((filter) => filter.field !== stale.name),
  );
}
