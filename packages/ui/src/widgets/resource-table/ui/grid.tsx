import { cn } from "cn";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { CellSurfaceScope, KIND_LIMITS, useRecordNames } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import { useMediaQuery, useScrollportHeight } from "@/shared/lib";
import type { ColumnSpec } from "../model/columns";
import {
  linesOf,
  useGridGeometry,
  useGridSelection,
  useHiddenEnd,
  useMovedRows,
  useRowShared,
} from "../model/grid";
import type { ColumnPlan, GridProps } from "../model/grid";
import { useBodyWindow } from "../model/use-body-window";
import type { CellEditing } from "../model/use-cell-editing";
import { useGridEvents } from "../model/use-grid-events";
import { ColumnHover, GridHead } from "./grid-head";
import { GridBodyRows } from "./grid-lines";
import type { LineContext } from "./grid-lines";
import { RowDragContext } from "./row-drag";

const VIRTUAL_FROM = 100;

const ROW_ESTIMATE_PX = 36;

const OVERSCAN = 10;

const HEADER_ROWS = 1;

const PRINT_QUERY = "print";

export function Grid(props: GridProps): ReactElement {
  return (
    <CellSurfaceScope value="list">
      <GridTable {...props} />
    </CellSurfaceScope>
  );
}

function useGridScroller() {
  const [watchEnd, hiddenEnd, checkEnd, sideways] = useHiddenEnd();
  const [watchPort, port] = useScrollportHeight();
  const [scrollNode, setScrollNode] = useState<HTMLDivElement | null>(null);
  const scroller = useCallback(
    (node: HTMLDivElement | null) => {
      setScrollNode(node);
      const ends = watchEnd(node);
      const ports = watchPort(node);
      return () => {
        ends?.();
        ports?.();
      };
    },
    [watchEnd, watchPort],
  );
  return { scroller, scrollNode, hiddenEnd, checkEnd, sideways, port };
}

function GridTable(props: GridProps): ReactElement {
  const { def, columns, items, edit, rowId } = props;
  const embedded = props.embedded === true;
  const listSettings = useSettings().lists?.[def.name];
  const detailsBase = useId();
  const scope = useId();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [focused, setFocused] = useState(0);
  const { scroller, scrollNode, hiddenEnd, checkEnd, sideways, port } = useGridScroller();
  const body = useRef<HTMLTableSectionElement>(null);
  const reorder = embedded ? undefined : props.onReorder;
  const moved = useMovedRows(items, rowId, reorder);
  const { rows } = moved;
  const rowName = useRecordNames(def, rows);
  const selection = useGridSelection(props, rows);
  const geometry = useGridGeometry(props, rows, sideways);
  const { lead, span, widthOf } = geometry;
  const plans = useColumnPlans(columns, edit?.target);
  const events = useGridEvents({
    props,
    rows,
    plans,
    pickableIds: selection.pickable,
    body,
    setFocused,
    setOpened,
  });
  const shared = useRowShared(props, {
    geometry,
    plans,
    reorder: reorder !== undefined,
    rows,
    listSettings,
    detailsBase,
    rowName,
    events,
  });
  const lines = useMemo(
    () => linesOf(moved.items, opened, rowId, props.group !== undefined),
    [moved.items, opened, rowId, props.group],
  );
  const rowLines = useMemo(
    () => lines.flatMap((line, at) => (line.position === undefined || line.details ? [] : [at])),
    [lines],
  );
  const tabStop = Math.min(focused, Math.max(rowLines.length - 1, 0));
  const editingId = edit?.editing?.rowId;
  const editingLine =
    editingId === undefined ? undefined : lines.findIndex((line) => line.key === editingId);
  const printing = useMediaQuery(PRINT_QUERY);
  const virtual =
    lines.length > VIRTUAL_FROM && reorder === undefined && !printing && !props.loading;
  const bodyWindow = useBodyWindow({
    count: lines.length,
    enabled: virtual,
    scroller: scrollNode,
    estimate: ROW_ESTIMATE_PX,
    overscan: OVERSCAN,
    keyOf: (at) => lines[at]?.key ?? String(at),
    keep: [rowLines[tabStop], editingLine].filter(
      (at): at is number => at !== undefined && at >= 0,
    ),
  });
  const context: LineContext = {
    props,
    span,
    measure: virtual ? bodyWindow.measure : undefined,
    rowName,
    detailsBase,
    detailFields: listSettings?.rowDetails?.fields,
    shared,
    pickable: selection.pickable,
    focused: tabStop,
    opened,
  };
  return (
    <div
      ref={scroller}
      data-slot="grid-scroller"
      data-grid-scope={scope}
      data-overflow-end={hiddenEnd ? "" : undefined}
      className="relative min-h-0 flex-1 scroll-pt-(--table-header-h) overflow-auto [scrollbar-width:thin] data-overflow-end:[mask-image:linear-gradient(to_left,transparent,black_2rem)] rtl:data-overflow-end:[mask-image:linear-gradient(to_right,transparent,black_2rem)]"
      style={{
        maxBlockSize: port,
        ...(embedded || columns[0] === undefined
          ? {}
          : { scrollPaddingInlineStart: lead + widthOf(columns[0].id) }),
      }}
      onScroll={(event) => {
        checkEnd(event.currentTarget);
        props.onScroll?.(event.currentTarget.scrollLeft);
      }}
    >
      <ColumnHover scope={scope} columns={columns} />
      {edit === undefined ? null : (
        <div role="status" aria-live="polite" className="sr-only">
          {edit.announcement}
        </div>
      )}
      <MaybeDrag
        ids={reorder === undefined ? undefined : rows.map(rowId)}
        name={(id) => {
          const found = rows.find((row) => rowId(row) === id);
          return found === undefined ? id : rowName(found);
        }}
        onDrop={moved.drop}
      >
        <table
          role="grid"
          aria-rowcount={lines.length + HEADER_ROWS}
          aria-multiselectable
          aria-busy={props.settling === true || props.loading === true ? true : undefined}
          className={cn(
            "table-fixed border-separate border-spacing-0",
            props.settling === true && "invisible",
          )}
          style={
            {
              inlineSize: geometry.total,
              minInlineSize: "100%",
              "--grid-lead": `${String(lead)}px`,
            } as CSSProperties
          }
        >
          <colgroup>
            {embedded ? null : <col style={{ inlineSize: lead }} />}
            {columns.map((column) => (
              <col key={column.id} style={{ inlineSize: widthOf(column.id) }} />
            ))}
            {geometry.pinnedActions ? <col style={{ inlineSize: 0 }} /> : null}
          </colgroup>
          <GridHead props={props} geometry={geometry} selection={selection} />
          <tbody ref={body}>
            <GridBodyRows
              context={context}
              lines={lines}
              spots={virtual ? bodyWindow : undefined}
            />
          </tbody>
        </table>
      </MaybeDrag>
    </div>
  );
}

function useColumnPlans(
  columns: readonly ColumnSpec[],
  target: CellEditing["target"] | undefined,
): readonly ColumnPlan[] {
  return useMemo(
    () =>
      columns.map((column, place) => ({
        column,
        place,
        end: KIND_LIMITS[column.kind].end,
        target: target?.(column),
      })),
    [columns, target],
  );
}

function MaybeDrag({
  ids,
  name,
  onDrop,
  children,
}: {
  readonly ids: readonly string[] | undefined;
  readonly name: (id: string) => string;
  readonly onDrop: (id: string, over: string) => void;
  readonly children: ReactElement;
}): ReactElement {
  if (ids === undefined) return children;
  return (
    <RowDragContext ids={ids} name={name} onDrop={onDrop}>
      {children}
    </RowDragContext>
  );
}
