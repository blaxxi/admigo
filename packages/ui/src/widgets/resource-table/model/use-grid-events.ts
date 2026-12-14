import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Dispatch, KeyboardEvent, MouseEvent, RefObject, SetStateAction } from "react";
import { inlineEditable, nextInCycle } from "@/features/edit-record";
import type { InlineTarget } from "@/features/edit-record";
import { leaveTo } from "@/shared/lib";
import { ARROWS, cellAt, focusLater, nextEditable, printable, stepCell } from "./cell-navigation";
import type { ColumnSpec, Row } from "./columns";
import type { ColumnPlan, GridProps } from "./grid";

const NEXT = new Set(["ArrowDown", "j", "J"]);
const PREVIOUS = new Set(["ArrowUp", "k", "K"]);
const OPEN_DELAY_MS = 240;
const PICKED: ReadonlySet<string> = new Set(["enum", "relation", "boolean"]);

const INTERACTIVE =
  "a, button, input, select, textarea, label, [role='checkbox'], [role='menuitem']";

function isInteractive(target: EventTarget, row: Element): boolean {
  return target instanceof Element && target.closest(INTERACTIVE) !== null && row.contains(target);
}

function endsSelection(row: Element): boolean {
  const selection = window.getSelection();
  return (
    selection !== null &&
    !selection.isCollapsed &&
    selection.anchorNode !== null &&
    row.contains(selection.anchorNode)
  );
}

export interface GridEvents {
  readonly rowKeyDown: (event: KeyboardEvent<HTMLTableRowElement>, position: number) => void;
  readonly rowClick: (event: MouseEvent<HTMLTableRowElement>, row: Row) => void;
  readonly rowFocus: (position: number) => void;
  readonly open: (row: Row, event: MouseEvent) => void;
  readonly toggle: (id: string, on: boolean) => void;
  readonly flip: (id: string) => void;
  readonly toggleRow: (row: Row) => void;
  readonly cellKeyDown: (
    event: KeyboardEvent<HTMLTableCellElement>,
    row: Row,
    column: ColumnSpec,
    goal: InlineTarget | undefined,
  ) => void;
  readonly begin: (row: Row, column: ColumnSpec, goal: InlineTarget) => void;
  readonly commit: (
    row: Row,
    column: ColumnSpec,
    next: unknown,
    refocus: boolean,
  ) => Promise<boolean>;
  readonly cancel: (row: Row, column: ColumnSpec) => void;
  readonly tab: (row: Row, column: ColumnSpec, back: boolean, next: unknown) => Promise<boolean>;
}

export interface GridEventsInput {
  readonly props: GridProps;
  readonly rows: readonly Row[];
  readonly plans: readonly ColumnPlan[];
  readonly pickableIds: ReadonlySet<string>;
  readonly body: RefObject<HTMLTableSectionElement | null>;
  readonly setFocused: (position: number) => void;
  readonly setOpened: Dispatch<SetStateAction<ReadonlySet<string>>>;
}

function useEvents<T extends object>(events: T): T {
  const latest = useRef(events);
  useLayoutEffect(() => {
    latest.current = events;
  });
  const [stable] = useState(
    () =>
      new Proxy(events, {
        get:
          (_, name) =>
          (...args: unknown[]) =>
            (Reflect.get(latest.current, name) as (...given: unknown[]) => unknown)(...args),
      }),
  );
  return stable;
}

interface GridFocus {
  readonly focusRow: (index: number) => void;
  readonly focusCell: (index: number, column: ColumnSpec) => void;
  readonly refocus: (row: Row, column: ColumnSpec) => void;
}

function gridFocus(
  rows: readonly Row[],
  rowId: (row: Row) => string,
  body: RefObject<HTMLTableSectionElement | null>,
  setFocused: (position: number) => void,
): GridFocus {
  const rowElement = (row: Row | undefined) =>
    row === undefined
      ? null
      : (body.current?.querySelector<HTMLElement>(
          `tr[data-slot="row"][data-row-id="${CSS.escape(rowId(row))}"]`,
        ) ?? null);
  const focusRow = (index: number) => {
    const goal = Math.max(0, Math.min(rows.length - 1, index));
    setFocused(goal);
    const found = rowElement(rows[goal]);
    if (found === null) focusLater(() => rowElement(rows[goal]));
    else found.focus();
  };
  const focusCell = (index: number, column: ColumnSpec) => {
    const row = rows[index];
    if (row === undefined) return;
    setFocused(index);
    focusLater(() => cellAt(body.current, rowId(row), column.id));
  };
  const refocus = (row: Row, column: ColumnSpec) =>
    focusLater(() => cellAt(body.current, rowId(row), column.id));
  return { focusRow, focusCell, refocus };
}

function useDelayedOpen(props: GridProps) {
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pending.current), []);
  const cancelOpen = () => window.clearTimeout(pending.current);
  const openRow = (row: Row, event: MouseEvent) => {
    cancelOpen();
    const editable =
      props.edit !== undefined &&
      event.target instanceof Element &&
      event.target.closest("td[data-editable]") !== null;
    if (!editable) {
      props.onOpen?.(row);
      return;
    }
    if (event.detail > 1) return;
    pending.current = window.setTimeout(() => props.onOpen?.(row), OPEN_DELAY_MS);
  };
  return { openRow, cancelOpen };
}

export function useGridEvents({
  props,
  rows,
  plans,
  pickableIds,
  body,
  setFocused,
  setOpened,
}: GridEventsInput): GridEvents {
  const { edit, rowId, selected, onSelect } = props;
  const { openRow, cancelOpen } = useDelayedOpen(props);
  const begin = (row: Row, column: ColumnSpec, goal: InlineTarget, initialText?: string) => {
    cancelOpen();
    if (edit === undefined) return;
    if (goal.field.type === "boolean") {
      void edit.commit(row, column, goal.read(edit.shown(row)) !== true);
      return;
    }
    const cycled = nextInCycle(goal.field, goal.read(edit.shown(row)));
    if (cycled !== undefined) {
      void edit.commit(row, column, cycled);
      return;
    }
    edit.start(rowId(row), column.id, PICKED.has(goal.field.type) ? undefined : initialText);
  };
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    onSelect(next);
  };
  const { focusRow, focusCell, refocus } = gridFocus(rows, rowId, body, setFocused);
  return useEvents<GridEvents>({
    rowKeyDown: (event, position) => {
      const row = rows[position];
      if (event.target !== event.currentTarget || row === undefined) return;
      if (event.key === "ArrowRight" && edit !== undefined) {
        event.preventDefault();
        event.currentTarget.querySelector<HTMLElement>("td[data-col]")?.focus();
      } else if (NEXT.has(event.key)) {
        event.preventDefault();
        focusRow(position + 1);
      } else if (PREVIOUS.has(event.key)) {
        event.preventDefault();
        focusRow(position - 1);
      } else if (event.key === " " && pickableIds.has(rowId(row))) {
        event.preventDefault();
        const id = rowId(row);
        toggle(id, !selected.has(id));
      } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        props.onOpenPage?.(row);
      } else if (event.key === "Enter") {
        event.preventDefault();
        props.onOpen?.(row);
      }
    },
    rowClick: (event, row) => {
      if (!(event.target instanceof Node)) return;
      if (!event.currentTarget.contains(event.target)) return;
      if (isInteractive(event.target, event.currentTarget)) return;
      if (endsSelection(event.currentTarget)) return;
      if (event.metaKey || event.ctrlKey) {
        const href = props.rowHref?.(row);
        if (href === undefined) props.onOpenPage?.(row);
        else leaveTo(href, true);
      } else openRow(row, event);
    },
    rowFocus: setFocused,
    open: openRow,
    toggle,
    flip: (id) =>
      setOpened((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    toggleRow: (row) => props.onToggleRow?.(row),
    cellKeyDown: (event, row, column, goal) => {
      if (event.target !== event.currentTarget) return;
      const cell = event.currentTarget;
      if (ARROWS.has(event.key)) {
        event.preventDefault();
        const next = stepCell(cell, event.key);
        if (next !== null) next.focus();
        else if (event.key === "ArrowDown" || event.key === "ArrowUp")
          focusCell(rows.indexOf(row) + (event.key === "ArrowDown" ? 1 : -1), column);
      } else if (event.key === "Escape") {
        event.preventDefault();
        cell.closest<HTMLElement>("tr")?.focus();
      } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        props.onOpenPage?.(row);
      } else if ((event.key === "Enter" || event.key === "F2") && goal !== undefined) {
        event.preventDefault();
        begin(row, column, goal);
      } else if (event.key === "Enter") {
        event.preventDefault();
        props.onOpen?.(row);
      } else if (goal !== undefined && goal.field.type !== "boolean" && printable(event)) {
        event.preventDefault();
        begin(row, column, goal, event.key);
      }
    },
    begin: (row, column, goal) => begin(row, column, goal),
    commit: async (row, column, next, again) => {
      const closed = (await edit?.commit(row, column, next)) ?? true;
      if (closed && again) refocus(row, column);
      return closed;
    },
    cancel: (row, column) => {
      edit?.stop();
      refocus(row, column);
    },
    tab: async (row, column, back, next) => {
      const closed = (await edit?.commit(row, column, next)) ?? true;
      if (!closed) return closed;
      const goal = nextEditable(
        { row: rows.length, column: plans.length },
        (place) => {
          const target = plans[place.column]?.target;
          const candidate = rows[place.row];
          return (
            candidate !== undefined && inlineEditable(target, edit?.shown(candidate) ?? candidate)
          );
        },
        { row: rows.indexOf(row), column: plans.findIndex((plan) => plan.column.id === column.id) },
        back,
      );
      const goalColumn = goal === undefined ? undefined : plans[goal.column]?.column;
      if (goal === undefined || goalColumn === undefined) refocus(row, column);
      else focusCell(goal.row, goalColumn);
      return closed;
    },
  });
}
