import type { KeyboardEvent } from "react";

export function cellAt(
  body: HTMLElement | null,
  rowId: string,
  columnId: string,
): HTMLElement | null {
  return (
    body?.querySelector<HTMLElement>(
      `tr[data-row-id="${CSS.escape(rowId)}"] td[data-col="${CSS.escape(columnId)}"]`,
    ) ?? null
  );
}

export function focusLater(find: () => HTMLElement | null): void {
  requestAnimationFrame(() => find()?.focus());
}

function siblingRow(row: Element | null, down: boolean): Element | null {
  let next = down ? row?.nextElementSibling : row?.previousElementSibling;
  while (next !== null && next !== undefined && next.getAttribute("data-slot") !== "row") {
    if (next.getAttribute("data-slot") === "row-gap") return null;
    next = down ? next.nextElementSibling : next.previousElementSibling;
  }
  return next ?? null;
}

export function stepCell(cell: HTMLElement, key: string): HTMLElement | null {
  const row = cell.closest("tr");
  if (key === "ArrowUp" || key === "ArrowDown") {
    const column = cell.dataset.col ?? "";
    return (
      siblingRow(row, key === "ArrowDown")?.querySelector<HTMLElement>(
        `td[data-col="${CSS.escape(column)}"]`,
      ) ?? null
    );
  }
  const forward = (key === "ArrowRight") !== (getComputedStyle(cell).direction === "rtl");
  const cells = [...(row?.querySelectorAll<HTMLElement>("td[data-col]") ?? [])];
  const next = cells[cells.indexOf(cell) + (forward ? 1 : -1)];
  return next ?? (forward ? null : row);
}

export interface CellPlace {
  readonly row: number;
  readonly column: number;
}

export function nextEditable(
  size: CellPlace,
  editable: (place: CellPlace) => boolean,
  from: CellPlace,
  back: boolean,
): CellPlace | undefined {
  const step = back ? -1 : 1;
  const last = size.row * size.column;
  for (let at = from.row * size.column + from.column + step; at >= 0 && at < last; at += step) {
    const place = { row: Math.floor(at / size.column), column: at % size.column };
    if (editable(place)) return place;
  }
  return undefined;
}

export function printable(event: KeyboardEvent): boolean {
  return (
    event.key.length === 1 && event.key !== " " && !event.metaKey && !event.ctrlKey && !event.altKey
  );
}

export const ARROWS: ReadonlySet<string> = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);
