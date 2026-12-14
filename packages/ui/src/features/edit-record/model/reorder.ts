import { isId } from "@admigo/core/primitives";
import type { Id, ResourceDef } from "@admigo/core";

type Row = Readonly<Record<string, unknown>>;
type Direction = "up" | "down";

export interface ReorderRequest {
  readonly operationId: string;
  readonly path?: Readonly<Record<string, Id>>;
  readonly body: Readonly<Record<string, unknown>>;
}

interface TreeNode {
  readonly id: unknown;
  readonly children: TreeNode[];
}

function parentOf(def: ResourceDef, row: Row): unknown {
  const parent = def.listing?.tree?.parent;
  return parent === undefined ? undefined : (row[parent] ?? null);
}

export function siblingsOf(def: ResourceDef, rows: readonly Row[], row: Row): readonly Row[] {
  const parent = parentOf(def, row);
  return rows.filter((other) => parentOf(def, other) === parent);
}

function placed(rows: readonly Row[], from: number, to: number): readonly Row[] {
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return rows;
  next.splice(to, 0, moved);
  return next;
}

function swapped(rows: readonly Row[], index: number, direction: Direction): readonly Row[] {
  return placed(rows, index, direction === "up" ? index - 1 : index + 1);
}

function nest(def: ResourceDef, rows: readonly Row[], parent: unknown): TreeNode[] {
  return rows
    .filter((row) => parentOf(def, row) === parent)
    .map((row) => ({ id: row[def.idField], children: nest(def, rows, row[def.idField]) }));
}

export function canReorder(
  def: ResourceDef,
  rows: readonly Row[],
  row: Row,
  direction: Direction,
): boolean {
  if (def.reorder === undefined) return false;
  const siblings = siblingsOf(def, rows, row);
  const index = siblings.indexOf(row);
  return direction === "up" ? index > 0 : index !== -1 && index < siblings.length - 1;
}

function orderedRequest(
  def: ResourceDef,
  rows: readonly Row[],
  siblings: readonly Row[],
  ordered: readonly Row[],
): ReorderRequest | undefined {
  const settings = def.reorder;
  if (settings === undefined) return undefined;
  const operationId = settings.operation;
  if (settings.strategy === "positions")
    return {
      operationId,
      body: { [settings.param ?? "ids"]: ordered.map((own) => own[def.idField]) },
    };
  const others = rows.filter((own) => !siblings.includes(own));
  return {
    operationId,
    body: { [settings.param ?? "tree"]: nest(def, [...ordered, ...others], null) },
  };
}

function stepRequest(def: ResourceDef, id: Id, direction: Direction): ReorderRequest | undefined {
  const settings = def.reorder;
  if (settings === undefined) return undefined;
  return {
    operationId: settings.operation,
    path: { id },
    body: { [settings.param ?? "direction"]: direction },
  };
}

export function reorderRequest(
  def: ResourceDef,
  rows: readonly Row[],
  row: Row,
  direction: Direction,
): ReorderRequest | undefined {
  const settings = def.reorder;
  const id = row[def.idField];
  if (settings === undefined || !isId(id) || !canReorder(def, rows, row, direction))
    return undefined;
  if (settings.strategy === "move") return stepRequest(def, id, direction);
  const siblings = siblingsOf(def, rows, row);
  return orderedRequest(def, rows, siblings, swapped(siblings, siblings.indexOf(row), direction));
}

export function dropRequests(
  def: ResourceDef,
  rows: readonly Row[],
  row: Row,
  over: Row,
): readonly ReorderRequest[] {
  const settings = def.reorder;
  const id = row[def.idField];
  const siblings = siblingsOf(def, rows, row);
  const from = siblings.indexOf(row);
  const to = siblings.indexOf(over);
  if (settings === undefined || !isId(id) || from === -1 || to === -1 || from === to) return [];
  if (settings.strategy === "move") {
    const direction: Direction = to < from ? "up" : "down";
    return Array.from({ length: Math.abs(to - from) }, () =>
      stepRequest(def, id, direction),
    ).filter((request): request is ReorderRequest => request !== undefined);
  }
  const request = orderedRequest(def, rows, siblings, placed(siblings, from, to));
  return request === undefined ? [] : [request];
}
