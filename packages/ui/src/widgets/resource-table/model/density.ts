import type { ResourceDef } from "@admigo/core";
import { isEvent, isPerson, kindField, nameRelations, titleField } from "@/entities/resource";
import type { ColumnSpec, Row } from "./columns";

const SPARSE_SHARE = 0.9;
const CONSTANT_MIN_ROWS = 10;
const PERSON_NAME = "name";
const MEASURES: ReadonlySet<string> = new Set(["number", "money", "year"]);

function isEmpty(value: unknown, zero: boolean): boolean {
  return (
    (zero && value === 0) ||
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

function isSparse(column: ColumnSpec, rows: readonly Row[]): boolean {
  return (
    column.field.emptyText === undefined &&
    rows.filter((row) => isEmpty(column.read(row), column.emptyAtZero === true)).length /
      rows.length >
      SPARSE_SHARE
  );
}

function isConstant(column: ColumnSpec, rows: readonly Row[]): boolean {
  if (rows.length < CONSTANT_MIN_ROWS || MEASURES.has(column.kind)) return false;
  const values = new Set(rows.map((row) => JSON.stringify(column.read(row) ?? null)));
  return values.size === 1;
}

export function namingRelation(
  def: ResourceDef | undefined,
  rows: readonly Row[],
): string | undefined {
  const first = rows[0];
  if (def === undefined || first === undefined || isEvent(def)) return undefined;
  const naming = nameRelations(def, first);
  return naming.length === 1 ? naming[0]?.field.name : undefined;
}

function personName(def: ResourceDef | undefined): string | undefined {
  if (def === undefined || !isPerson(def) || titleField(def)?.type !== "email") return undefined;
  return def.fields.find((field) => field.name === PERSON_NAME)?.name;
}

export function demotedColumnIds(
  columns: readonly ColumnSpec[],
  rows: readonly Row[],
  def?: ResourceDef,
): ReadonlySet<string> {
  if (rows.length === 0) return new Set();
  const naming = namingRelation(def, rows);
  const kind = naming === undefined && def !== undefined ? kindField(def)?.name : undefined;
  const kept = personName(def);
  return new Set(
    columns
      .slice(1)
      .filter(
        (column) =>
          column.field.name === naming ||
          column.field.name === kind ||
          (column.field.name !== kept && (isSparse(column, rows) || isConstant(column, rows))),
      )
      .map((column) => column.id),
  );
}

export function fillRates(
  columns: readonly ColumnSpec[],
  rows: readonly Row[],
): ReadonlyMap<string, number> {
  if (rows.length === 0) return new Map();
  return new Map(
    columns.map((column) => [
      column.id,
      rows.filter((row) => !isEmpty(column.read(row), column.emptyAtZero === true)).length /
        rows.length,
    ]),
  );
}
