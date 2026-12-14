import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/shared/config";
import type { FieldSettings, FilterBounds } from "@/shared/config";
import type { FilterField, FilterOperator } from "@/shared/ui/reui";
import type { Filter } from "./filter-fields";

const MARK = "@";
const SIDES = ["gte", "lte"] as const;

type Side = (typeof SIDES)[number];
type Bounds = Readonly<Record<string, FilterBounds>>;

export function boundPath(field: string, op: string, bounds: Bounds): string {
  return Object.hasOwn(bounds, field) && SIDES.some((side) => side === op)
    ? `${field}${MARK}${op}`
    : field;
}

export function boundField(path: string): string {
  const at = path.indexOf(MARK);
  return at === -1 ? path : path.slice(0, at);
}

function operatorsOf(field: FilterField): readonly FilterOperator[] {
  return (typeof field.operators === "function" ? field.operators(field) : field.operators) ?? [];
}

function side(field: FilterField, op: Side, label: string): FilterField[] {
  const operator = operatorsOf(field).find((candidate) => candidate.value === op);
  if (operator === undefined) return [];
  return [
    { ...field, id: `${field.id}${MARK}${op}`, label, operators: [operator], defaultOperator: op },
  ];
}

export function withBounds(fields: readonly FilterField[], bounds: Bounds): FilterField[] {
  return fields.flatMap((field) => {
    const own = Object.hasOwn(bounds, field.id) ? bounds[field.id] : undefined;
    if (own === undefined) return [field];
    return SIDES.flatMap((op) => side(field, op, own[op]));
  });
}

function valueOf(filters: readonly Filter[], field: string, op: Side): number | undefined {
  const value = filters.find((filter) => filter.field === field && filter.op === op)?.value;
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? undefined : time;
}

export function boundIssue(
  filters: readonly Filter[],
  bounds: Bounds,
): { readonly lower: string; readonly upper: string } | undefined {
  for (const [field, own] of Object.entries(bounds)) {
    const lower = valueOf(filters, field, "gte");
    const upper = valueOf(filters, field, "lte");
    if (lower !== undefined && upper !== undefined && upper < lower)
      return { lower: own.gte, upper: own.lte };
  }
  return undefined;
}

export function boundsOf(fields: FieldSettings | undefined, resource: string): Bounds {
  return Object.fromEntries(
    Object.entries(fields?.[resource] ?? {}).flatMap(([name, display]) =>
      display.filterBounds === undefined ? [] : [[name, display.filterBounds] as const],
    ),
  );
}

export function useBoundsIssue(resource: string, filters: readonly Filter[]): string | undefined {
  const { fields } = useSettings();
  const { t } = useTranslation();
  const bounds = useMemo(() => boundsOf(fields, resource), [fields, resource]);
  const issue = boundIssue(filters, bounds);
  return issue === undefined ? undefined : t(($) => $.filters.boundsOrder, issue);
}
