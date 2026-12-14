import type { ResourceDef } from "@admigo/core";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { Cell, KIND_LIMITS } from "@/entities/resource";
import { Skeleton } from "@/shared/ui/shadcn";
import type { ColumnSpec, Row } from "../model/columns";
import type { GroupItem } from "../model/grouping";
import { CountBadge } from "@/shared/ui/data";
import { rowDetails } from "../model/row-details";
import { RowDetailsFacts } from "./row-details";
import { rowStates } from "../model/grid";
import type { BodyWindow } from "../model/use-body-window";
import type { GridProps, Line, RowShared } from "../model/grid";
import { CELL, GridRow } from "./grid-row";

const SKELETON_SHARE = 0.6;
const SKELETON_ROWS = 12;

export function GroupRow({
  item,
  span,
  group,
  def,
  collapsed,
  onToggle,
  index,
  measure,
}: {
  readonly item: Extract<GroupItem, { type: "group" }>;
  readonly span: number;
  readonly group: ColumnSpec;
  readonly def: ResourceDef;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly index: number;
  readonly measure: Ref<HTMLTableRowElement> | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <tr ref={measure} data-slot="group-row" data-index={index} aria-rowindex={index + 2}>
      <td
        colSpan={span}
        className="sticky top-(--table-header-h) z-10 h-(--group-row-h) border-b border-border-subtle bg-canvas p-0"
      >
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggle}
          className="sticky start-0 flex h-(--group-row-h) items-center gap-1.5 px-(--gutter) text-sm font-medium outline-none focus-visible:focus-inset"
        >
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            strokeWidth={1.5}
            className={cn(
              "size-3 text-icon transition-transform duration-fast rtl:-scale-x-100",
              !collapsed && "rotate-90",
            )}
          />
          {item.value === null ? (
            <span className="text-text-secondary">{t(($) => $.cells.empty)}</span>
          ) : (
            <Cell def={def} field={group.field} record={{}} value={item.value} />
          )}
          <CountBadge value={item.count} />
        </button>
      </td>
    </tr>
  );
}

function SkeletonRows({
  columns,
  widths,
  count,
  embedded,
}: {
  readonly columns: readonly ColumnSpec[];
  readonly widths: Readonly<Record<string, number>>;
  readonly count: number;
  readonly embedded: boolean;
}): ReactElement {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <tr key={index} className="[--row-tint:transparent]">
          {embedded ? null : <td className={CELL} />}
          {columns.map((column) => (
            <td key={column.id} className={cn(CELL, embedded && "border-e-0")}>
              <Skeleton
                className={cn(
                  "h-3 max-w-full rounded-xs",
                  KIND_LIMITS[column.kind].end && "ms-auto",
                )}
                style={{ inlineSize: Math.round((widths[column.id] ?? 0) * SKELETON_SHARE) }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function Gap({
  height,
  span,
}: {
  readonly height: number;
  readonly span: number;
}): ReactElement {
  return (
    <tr aria-hidden data-slot="row-gap">
      <td colSpan={span} className="border-0 p-0" style={{ blockSize: height }} />
    </tr>
  );
}

export function DetailsLine({
  row,
  name,
  region,
  span,
  fields,
  index,
  measure,
}: {
  readonly row: Row;
  readonly name: string;
  readonly region: string;
  readonly span: number;
  readonly fields: readonly string[] | undefined;
  readonly index: number;
  readonly measure: Ref<HTMLTableRowElement> | undefined;
}): ReactElement | null {
  const details = rowDetails(row, fields);
  if (details === undefined) return null;
  return (
    <tr
      ref={measure}
      id={region}
      data-slot="row-details"
      data-index={index}
      aria-rowindex={index + 2}
    >
      <td colSpan={span} className="border-b border-border-subtle bg-canvas p-0">
        <div className="sticky start-0 w-[min(100%,100cqw)] px-(--cell-px) py-2.5">
          <RowDetailsFacts name={name} value={details} />
        </div>
      </td>
    </tr>
  );
}

export interface LineContext {
  readonly props: GridProps;
  readonly span: number;
  readonly measure: Ref<HTMLTableRowElement> | undefined;
  readonly rowName: (row: Row) => string;
  readonly detailsBase: string;
  readonly detailFields: readonly string[] | undefined;
  readonly shared: RowShared;
  readonly pickable: ReadonlySet<string>;
  readonly focused: number;
  readonly opened: ReadonlySet<string>;
}

function renderLine(line: Line, at: number, context: LineContext): ReactNode {
  const { props, span, measure } = context;
  const { item } = line;
  if (item.type === "children")
    return (
      <tr
        key={line.key}
        ref={measure}
        data-slot="child-rows"
        data-index={at}
        aria-rowindex={at + 2}
      >
        <td colSpan={span} className="border-b border-border-subtle bg-canvas p-0">
          <div className="sticky start-0 w-[min(100%,100cqw)] px-(--cell-px) py-1.5">
            {props.renderChildren?.(item.rows, item.parent)}
          </div>
        </td>
      </tr>
    );
  if (item.type === "cutoff")
    return (
      <tr key={line.key} ref={measure} data-slot="cutoff" data-index={at} aria-hidden>
        <td colSpan={span} className="h-7 border-b-2 border-border-strong p-0">
          <span className="sticky start-0 flex h-7 items-center px-(--cell-px) text-xs font-medium text-text-secondary">
            {item.label}
          </span>
        </td>
      </tr>
    );
  if (item.type === "group")
    return props.group === undefined ? null : (
      <GroupRow
        key={line.key}
        item={item}
        span={span}
        group={props.group}
        def={props.def}
        collapsed={props.collapsedGroups.has(item.key)}
        onToggle={() => props.onToggleGroup(item.key)}
        index={at}
        measure={measure}
      />
    );
  const { row } = item;
  const id = props.rowId(row);
  if (line.details === true)
    return (
      <DetailsLine
        key={line.key}
        row={row}
        name={context.rowName(row)}
        region={`${context.detailsBase}-${id}`}
        span={span}
        fields={context.detailFields}
        index={at}
        measure={measure}
      />
    );
  const { edit } = props;
  const position = line.position ?? 0;
  const editing = edit?.editing?.rowId === id ? edit.editing : undefined;
  return (
    <GridRow
      key={line.key}
      shared={context.shared}
      item={item}
      position={position}
      id={id}
      checked={props.selected.has(id)}
      pickable={context.pickable.has(id)}
      focused={position === context.focused}
      active={props.activeId === id}
      detailsOpen={context.opened.has(id)}
      shown={edit?.shown(row) ?? row}
      editing={editing}
      issue={editing === undefined ? undefined : edit?.issue}
      states={edit === undefined ? undefined : rowStates(edit, id, props.columns)}
      index={at}
      measure={measure}
    />
  );
}

function windowedLines(
  lines: readonly Line[],
  spots: readonly { readonly index: number; readonly start: number; readonly end: number }[],
  total: number,
  context: LineContext,
): ReactNode[] {
  let reached = 0;
  const shown = spots.flatMap((spot) => {
    const line = lines[spot.index];
    if (line === undefined) return [];
    const gap = spot.start - reached;
    reached = spot.end;
    return [
      gap > 0 ? <Gap key={`gap:${line.key}`} height={gap} span={context.span} /> : null,
      renderLine(line, spot.index, context),
    ];
  });
  const tail = total - reached;
  return tail > 0 ? [...shown, <Gap key="tail" height={tail} span={context.span} />] : shown;
}

export function GridBodyRows({
  context,
  lines,
  spots,
}: {
  readonly context: LineContext;
  readonly lines: readonly Line[];
  readonly spots: BodyWindow | undefined;
}): ReactNode {
  const { props, span } = context;
  if (props.loading)
    return (
      <SkeletonRows
        columns={props.columns}
        widths={props.widths}
        count={props.skeletonRows ?? SKELETON_ROWS}
        embedded={props.embedded === true}
      />
    );
  if (props.items.length === 0)
    return (
      <tr>
        <td colSpan={span} className="border-b border-border-subtle p-0">
          <div className="sticky start-0 flex min-h-24 w-[min(100%,100cqw)] items-center justify-center">
            {props.empty}
          </div>
        </td>
      </tr>
    );
  return spots === undefined
    ? lines.map((line, at) => renderLine(line, at, context))
    : windowedLines(lines, spots.items, spots.total, context);
}
