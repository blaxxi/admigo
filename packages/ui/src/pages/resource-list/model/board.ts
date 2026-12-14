import { compareRows, evaluateRule } from "@admigo/core";
import type { FieldDef, Query, ResourceDef } from "@admigo/core";
import type { BoardColumnSettings } from "@/shared/config";
import { useAdmin } from "@/shared/api";
import { visibleColumns } from "@/widgets/resource-table";
import type { TableModel } from "@/widgets/resource-table";
import { boardFields, dataShape } from "@/entities/resource";
import type { CellKind } from "@/entities/resource";

export type Row = Readonly<Record<string, unknown>>;
export type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

export const BOARD_PAGE = 25;

export function boardField(def: ResourceDef, name: string | undefined): FieldDef | undefined {
  const fields = boardFields(def);
  return fields.find((field) => field.name === name) ?? fields[0];
}

function allowed(query: Query, field: FieldDef): ReadonlySet<string> | undefined {
  const own = query.filters.filter((filter) => filter.field === field.name);
  if (own.length === 0) return undefined;
  return own.reduce<ReadonlySet<string> | undefined>((kept, filter) => {
    const values = (Array.isArray(filter.value) ? filter.value : [filter.value]).map(String);
    const next = new Set(filter.op === "in" || filter.op === "eq" ? values : []);
    return kept === undefined ? next : new Set([...kept].filter((value) => next.has(value)));
  }, undefined);
}

export interface BoardPlan {
  readonly values: readonly EnumValue[];
  readonly base: Query;
}

export function boardPlan(query: Query, field: FieldDef): BoardPlan {
  const kept = allowed(query, field);
  return {
    values: (field.enumValues ?? []).filter((value) => kept?.has(String(value)) ?? true),
    base: { ...query, filters: query.filters.filter((filter) => filter.field !== field.name) },
  };
}

export function columnQuery(
  plan: BoardPlan,
  field: FieldDef,
  value: EnumValue,
  page: number,
): Query {
  return {
    ...plan.base,
    filters: [...plan.base.filters, { field: field.name, op: "eq", value }],
    page:
      plan.base.page.kind === "cursor"
        ? { kind: "cursor", first: BOARD_PAGE * page }
        : { kind: "offset", page, perPage: BOARD_PAGE },
  };
}

export interface Move {
  readonly row: Row;
  readonly from: string;
  readonly to: string;
}

export interface ColumnRows {
  readonly rows: readonly Row[];
  readonly shift: number;
}

export function columnRows(
  value: string,
  field: string,
  loaded: readonly Row[],
  moves: ReadonlyMap<string, Move>,
  idOf: (row: Row) => string,
): ColumnRows {
  const fetched = loaded.filter((row) => String(row[field]) === value);
  const present = new Set(fetched.map(idOf));
  const stayed = fetched.filter((row) => (moves.get(idOf(row))?.to ?? value) === value);
  const arrived = [...moves.entries()]
    .filter(([id, move]) => move.to === value && move.from !== value && !present.has(id))
    .map(([, move]) => move.row);
  return {
    rows: [...arrived, ...stayed],
    shift: arrived.length - (fetched.length - stayed.length),
  };
}

const MEASURES: ReadonlySet<CellKind> = new Set(["money", "number", "date", "datetime", "payment"]);
const SETS: ReadonlySet<CellKind> = new Set(["chips", "list"]);

export type CardRowKind = "lead" | "measure" | "set";

export interface CardRow<T> {
  readonly kind: CardRowKind;
  readonly facts: readonly T[];
}

const ROW_ORDER: readonly CardRowKind[] = ["lead", "measure", "set"];

function rowOf(kind: CellKind): CardRowKind {
  if (SETS.has(kind)) return "set";
  return MEASURES.has(kind) ? "measure" : "lead";
}

export function cardRows<T extends { readonly kind: CellKind }>(
  facts: readonly T[],
): readonly CardRow<T>[] {
  return ROW_ORDER.map((kind) => ({
    kind,
    facts: facts.filter((fact) => rowOf(fact.kind) === kind),
  })).filter((row) => row.facts.length > 0);
}

export function startFirst<T extends { readonly field: FieldDef }>(
  facts: readonly T[],
  start: FieldDef | undefined,
): readonly T[] {
  return [
    ...facts.filter((fact) => fact.field === start),
    ...facts.filter((fact) => fact.field !== start),
  ];
}

export interface ArrangedColumn {
  readonly rows: readonly Row[];
  readonly folded: number;
  readonly summary: number | undefined;
}

export function arrangeColumn(
  rows: readonly Row[],
  settings: BoardColumnSettings | undefined,
  unfolded: boolean,
): ArrangedColumn {
  const sorted = settings?.sort === undefined ? rows : [...rows].sort(compareRows(settings.sort));
  const summaryRule = settings?.summary?.when;
  const summary =
    summaryRule === undefined
      ? undefined
      : rows.filter((row) => evaluateRule(summaryRule, { ...row })).length;
  const foldRule = settings?.fold?.when;
  if (foldRule === undefined || unfolded) return { rows: sorted, folded: 0, summary };
  const kept = sorted.filter((row) => !evaluateRule(foldRule, { ...row }));
  return { rows: kept, folded: sorted.length - kept.length, summary };
}

export interface BoardFact {
  readonly id: string;
  readonly field: FieldDef;
  readonly kind: CellKind;
  readonly label: string;
  readonly read: (row: Row) => unknown;
}

const BOARD_FACTS = 3;

export function useBoardFacts(
  def: ResourceDef,
  model: TableModel,
  board: FieldDef | undefined,
): readonly BoardFact[] {
  const admin = useAdmin();
  const start = dataShape(def, (name) => admin.findResource(name)?.def).start;
  return startFirst(
    visibleColumns(model).filter(
      (column) =>
        column.kind !== "primary" && column.kind !== "gallery" && column.field.name !== board?.name,
    ),
    start,
  )
    .slice(0, BOARD_FACTS)
    .map((column) => ({
      id: column.id,
      field: column.field,
      kind: column.kind,
      label: model.label(column),
      read: column.read,
    }));
}
