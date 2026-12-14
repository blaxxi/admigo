import { isRecord } from "@admigo/core/primitives";
import { evaluateRule, fillTemplate } from "@admigo/core";
import type { FieldDef, OperationDef } from "@admigo/core";
import { get } from "es-toolkit/compat";

export type PickSource = NonNullable<FieldDef["pick"]>[number];
type Scalar = string | number;

export interface PickInput {
  readonly path?: Readonly<Record<string, Scalar>>;
  readonly query?: Readonly<Record<string, Scalar>>;
}

export function pickRows(body: unknown, path: string | undefined): readonly unknown[] {
  const found: unknown = path === undefined ? body : get(body, path);
  return Array.isArray(found) ? found : [];
}

export function pickValue(source: PickSource, row: unknown): unknown {
  if (source.valueField === undefined || !isRecord(row)) return row;
  return get(row, source.valueField);
}

export function pickInput(source: PickSource, operation: OperationDef, term: Scalar): PickInput {
  const param = source.from?.param ?? source.search ?? "";
  const inPath = operation.params.some((entry) => entry.name === param && entry.in === "path");
  return inPath ? { path: { [param]: term } } : { query: { [param]: term } };
}

function keyOf(source: PickSource, item: unknown): unknown {
  return source.item !== undefined && isRecord(item) ? item[source.item.field] : item;
}

export function addPicked(
  source: PickSource,
  current: unknown,
  values: readonly unknown[],
): unknown[] {
  const list: unknown[] = Array.isArray(current) ? [...current] : [];
  const seen = new Set(list.map((item) => keyOf(source, item)));
  for (const value of values) {
    if (value === undefined || value === null || seen.has(value)) continue;
    seen.add(value);
    list.push(
      source.item === undefined ? value : { ...source.item.values, [source.item.field]: value },
    );
  }
  return list;
}

export function preselected(source: PickSource, rows: readonly unknown[]): unknown[] {
  const rule = source.preselectWhen;
  if (rule === undefined) return [];
  return rows
    .filter((row) => isRecord(row) && evaluateRule(rule, { ...row }))
    .map((row) => pickValue(source, row));
}

const TEMPLATE = /\{[^}]+\}/;

export function pickText(row: unknown, field: string | undefined): string {
  if (field === undefined || !isRecord(row)) return "";
  if (TEMPLATE.test(field)) return fillTemplate(field, row, { partial: true }) ?? "";
  const value: unknown = get(row, field);
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
