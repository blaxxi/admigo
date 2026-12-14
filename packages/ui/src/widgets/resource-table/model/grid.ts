import type { FieldDef, ResourceDef } from "@admigo/core";
import { evaluateRule } from "@admigo/core";
import { useCallback, useMemo, useState } from "react";
import type { ListSettings } from "@/shared/config";
import { fractionDigits, useMediaQuery } from "@/shared/lib";
import type { GridEvents } from "./use-grid-events";
import type { ReactNode } from "react";
import type { TreeSlot } from "@/entities/resource";
import type { ColumnSpec, Row } from "./columns";
import { ACTIONS_FADE_PX, SLIVER_PX } from "./sizing";
import type { GroupItem } from "./grouping";
import type { CellEditing } from "./use-cell-editing";
import type { InlineTarget } from "@/features/edit-record";

const SELECT_PX = 48;

const EDGE_PX = 8;

export function leadWidth(selectable: boolean): number {
  return selectable ? SELECT_PX : EDGE_PX;
}

export const ACTIONS_PX = 36;

export const HOVER_QUERY = "(hover: hover) and (pointer: fine)";

type Sort = { readonly field: string; readonly dir: "asc" | "desc" };

export interface GridProps {
  readonly def: ResourceDef;
  readonly columns: readonly ColumnSpec[];
  readonly widths: Readonly<Record<string, number>>;
  readonly spare?: number;
  readonly grows?: readonly string[];
  readonly items: readonly GroupItem[];
  readonly loading: boolean;
  readonly settling?: boolean;
  readonly refreshing: boolean;
  readonly offset: number;
  readonly sort: readonly Sort[];
  readonly label: (column: ColumnSpec) => string;
  readonly rowId: (row: Row) => string;
  readonly tree: (row: Row) => TreeSlot | undefined;
  readonly selected: ReadonlySet<string>;
  readonly onSelect: (next: ReadonlySet<string>) => void;
  readonly onSort: (sort: Sort) => void;
  readonly onHide: ((id: string) => void) | undefined;
  readonly onResize: (id: string, width: number | undefined) => void;
  readonly group: ColumnSpec | undefined;
  readonly collapsedGroups: ReadonlySet<string>;
  readonly onToggleGroup: (key: string) => void;
  readonly onOpen?: (row: Row) => void;
  readonly onOpenPage?: (row: Row) => void;
  readonly pages?: boolean;
  readonly activeId?: string;
  readonly selectable?: boolean;
  readonly skeletonRows?: number;
  readonly embedded?: boolean;
  readonly rowActions?: (row: Row, focused: boolean) => ReactNode;
  readonly cellActions?: (row: Row, field: FieldDef) => ReactNode;
  readonly cellOpen?: (row: Row, field: FieldDef) => (() => void) | undefined;
  readonly onReorder?: (row: Row, over: Row) => boolean;
  readonly renderChildren?: (rows: readonly Row[], parent: Row) => ReactNode;
  readonly onToggleRow?: (row: Row) => void;
  readonly rowActionsWidth?: number;
  readonly rowHref?: (row: Row) => string | undefined;
  readonly empty: ReactNode;
  readonly search?: string;
  readonly onScroll?: (left: number) => void;
  readonly edit?: CellEditing;
}

function hidesEnd(scroller: HTMLElement): boolean {
  return Math.abs(scroller.scrollLeft) + scroller.clientWidth < scroller.scrollWidth - 1;
}

function overflows(scroller: HTMLElement): boolean {
  return scroller.clientWidth < scroller.scrollWidth - 1;
}

export function useHiddenEnd(): readonly [
  (node: HTMLDivElement | null) => (() => void) | undefined,
  boolean,
  (node: HTMLElement) => void,
  boolean,
] {
  const [hidden, setHidden] = useState(false);
  const [wide, setWide] = useState(false);
  const check = useCallback((node: HTMLElement) => {
    setHidden(hidesEnd(node));
    setWide(overflows(node));
  }, []);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === null) return undefined;
      const observer = new ResizeObserver(() => check(node));
      observer.observe(node);
      if (node.firstElementChild !== null) observer.observe(node.firstElementChild);
      for (const table of node.querySelectorAll("table")) observer.observe(table);
      return () => observer.disconnect();
    },
    [check],
  );
  return [ref, hidden, check, wide] as const;
}

function holdsActions(
  column: ColumnSpec,
  rows: readonly Row[],
  cellActions: GridProps["cellActions"],
): boolean {
  if (column.actions === true) return true;
  if (cellActions === undefined) return false;
  return rows.some((row) => {
    const node = cellActions(row, column.field);
    return node !== null && node !== undefined && node !== false;
  });
}

export interface Line {
  readonly key: string;
  readonly item: GroupItem;
  readonly position?: number;
  readonly details?: boolean;
}

export function linesOf(
  items: readonly GroupItem[],
  opened: ReadonlySet<string>,
  rowId: (row: Row) => string,
  grouped: boolean,
): readonly Line[] {
  let position = -1;
  return items.flatMap((item): Line[] => {
    switch (item.type) {
      case "row": {
        position += 1;
        const id = rowId(item.row);
        const line = { key: id, item, position };
        return opened.has(id)
          ? [line, { key: `details:${id}`, item, position, details: true }]
          : [line];
      }
      case "group":
        return grouped ? [{ key: `group:${item.key}`, item }] : [];
      case "children":
        return [{ key: `children:${item.key}`, item }];
      default:
        return [{ key: "cutoff", item }];
    }
  });
}

export function rowStates(
  edit: CellEditing,
  id: string,
  columns: readonly ColumnSpec[],
): ReadonlyMap<string, ReturnType<CellEditing["state"]>> | undefined {
  const busy = columns.flatMap((column) => {
    const state = edit.state(id, column.id);
    return state.saving || state.error !== undefined ? [[column.id, state] as const] : [];
  });
  return busy.length === 0 ? undefined : new Map(busy);
}

export interface ColumnPlan {
  readonly column: ColumnSpec;
  readonly place: number;
  readonly end: boolean;
  readonly target: InlineTarget | undefined;
}

export interface GridGeometry {
  readonly lead: number;
  readonly trail: number;
  readonly reserve: number;
  readonly pad: number;
  readonly covers: boolean;
  readonly lastActs: boolean;
  readonly pinnedActions: boolean;
  readonly lastColumn: string | undefined;
  readonly span: number;
  readonly total: number;
  readonly widthOf: (id: string) => number;
}

export function useGridGeometry(
  props: GridProps,
  rows: readonly Row[],
  sideways: boolean,
): GridGeometry {
  const { columns, widths, cellActions } = props;
  const hover = useMediaQuery(HOVER_QUERY);
  const lead = props.embedded === true ? 0 : leadWidth(props.selectable ?? true);
  const actions = props.rowActions;
  const trail = actions === undefined ? 0 : (props.rowActionsWidth ?? ACTIONS_PX);
  const reserve = (hover ? 0 : trail) + (props.spare ?? 0);
  const lastColumn = columns.at(-1)?.id;
  const widthOf = (id: string) => (widths[id] ?? 0) + (id === lastColumn ? reserve : 0);
  const lastActs = useMemo(() => {
    const final = columns.at(-1);
    return trail > 0 && final !== undefined && holdsActions(final, rows, cellActions);
  }, [trail, columns, rows, cellActions]);
  return {
    lead,
    trail,
    reserve,
    pad: reserve + (hover && lastActs ? trail : 0),
    covers:
      !lastActs &&
      lastColumn !== undefined &&
      widthOf(lastColumn) - trail - ACTIONS_FADE_PX < SLIVER_PX,
    lastActs,
    pinnedActions: actions !== undefined && sideways,
    lastColumn,
    span: columns.length + 1,
    total: lead + columns.reduce((sum, column) => sum + widthOf(column.id), 0),
    widthOf,
  };
}

export interface GridSelection {
  readonly ids: readonly string[];
  readonly pickable: ReadonlySet<string>;
  readonly all: boolean;
  readonly some: boolean;
}

export function useGridSelection(props: GridProps, rows: readonly Row[]): GridSelection {
  const { rowId, selected } = props;
  const selectable = props.selectable ?? true;
  const rule = props.def.bulk?.selectableWhen;
  const ids = useMemo(
    () =>
      selectable
        ? rows.filter((row) => rule === undefined || evaluateRule(rule, row)).map(rowId)
        : [],
    [rows, selectable, rule, rowId],
  );
  const pickable = useMemo(() => new Set(ids), [ids]);
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  return { ids, pickable, all, some: !all && ids.some((id) => selected.has(id)) };
}

export interface MovedRows {
  readonly items: readonly GroupItem[];
  readonly rows: readonly Row[];
  readonly drop: (id: string, over: string) => void;
}

export function useMovedRows(
  items: readonly GroupItem[],
  rowId: (row: Row) => string,
  reorder: ((row: Row, over: Row) => boolean) | undefined,
): MovedRows {
  const [moved, setMoved] = useState<
    { readonly from: readonly GroupItem[]; readonly to: readonly GroupItem[] } | undefined
  >(undefined);
  const shown = moved !== undefined && moved.from === items ? moved.to : items;
  const rows = useMemo(
    () => shown.flatMap((item) => (item.type === "row" ? [item.row] : [])),
    [shown],
  );
  const drop = (id: string, over: string) => {
    const at = (key: string) =>
      shown.findIndex((item) => item.type === "row" && rowId(item.row) === key);
    const from = at(id);
    const to = at(over);
    const source = shown[from];
    const goal = shown[to];
    if (reorder === undefined || source?.type !== "row" || goal?.type !== "row") return;
    if (!reorder(source.row, goal.row)) return;
    const next = [...shown];
    next.splice(from, 1);
    next.splice(to, 0, source);
    setMoved({ from: items, to: next });
  };
  return { items: shown, rows, drop };
}

export interface RowShared {
  readonly def: ResourceDef;
  readonly plans: readonly ColumnPlan[];
  readonly lastColumn: string | undefined;
  readonly trail: number;
  readonly pad: number;
  readonly covers: boolean;
  readonly lastActs: boolean;
  readonly pinnedActions: boolean;
  readonly embedded: boolean;
  readonly selectable: boolean;
  readonly editable: boolean;
  readonly openable: boolean;
  readonly clickable: boolean;
  readonly reorder: boolean;
  readonly offset: number;
  readonly search: string | undefined;
  readonly digits: ReadonlyMap<string, number | undefined>;
  readonly reasons: boolean;
  readonly listSettings: ListSettings | undefined;
  readonly detailsBase: string;
  readonly rowName: (row: Row) => string;
  readonly rowHref: ((row: Row) => string | undefined) | undefined;
  readonly tree: (row: Row) => TreeSlot | undefined;
  readonly rowActions: ((row: Row, focused: boolean) => ReactNode) | undefined;
  readonly cellActions: ((row: Row, field: FieldDef) => ReactNode) | undefined;
  readonly cellOpen: ((row: Row, field: FieldDef) => (() => void) | undefined) | undefined;
  readonly events: GridEvents;
}

export interface RowSharedInput {
  readonly geometry: GridGeometry;
  readonly plans: readonly ColumnPlan[];
  readonly reorder: boolean;
  readonly rows: readonly Row[];
  readonly listSettings: ListSettings | undefined;
  readonly detailsBase: string;
  readonly rowName: (row: Row) => string;
  readonly events: GridEvents;
}

export function useRowShared(props: GridProps, input: RowSharedInput): RowShared {
  const { def, columns, rowHref, tree, cellActions, cellOpen, offset, search } = props;
  const { geometry, plans, reorder, rows, listSettings, detailsBase, rowName, events } = input;
  const { lastColumn, trail, pad, covers, lastActs, pinnedActions } = geometry;
  const embedded = props.embedded === true;
  const selectable = props.selectable ?? true;
  const editable = props.edit !== undefined;
  const openable = props.onOpen !== undefined && props.pages !== false;
  const clickable = props.onOpen !== undefined;
  const rowActions = props.rowActions;
  const reasons = columns.some((column) => column.field.disabledReason !== undefined);
  const digits = useMemo(
    () =>
      new Map(
        columns.flatMap((column) =>
          column.kind === "number"
            ? [[column.id, fractionDigits(rows.map(column.read))] as const]
            : [],
        ),
      ),
    [columns, rows],
  );
  return useMemo<RowShared>(
    () => ({
      def,
      plans,
      lastColumn,
      trail,
      pad,
      covers,
      lastActs,
      pinnedActions,
      embedded,
      selectable,
      editable,
      openable,
      clickable,
      reorder,
      offset,
      search,
      digits,
      reasons,
      listSettings,
      detailsBase,
      rowName,
      rowHref,
      tree,
      rowActions,
      cellActions,
      cellOpen,
      events,
    }),
    [
      def,
      plans,
      lastColumn,
      trail,
      pad,
      covers,
      lastActs,
      pinnedActions,
      embedded,
      selectable,
      editable,
      openable,
      clickable,
      reorder,
      offset,
      search,
      digits,
      reasons,
      listSettings,
      detailsBase,
      rowName,
      rowHref,
      tree,
      rowActions,
      cellActions,
      cellOpen,
      events,
    ],
  );
}
