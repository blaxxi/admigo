import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "@/shared/ui/shadcn";
import type { ColumnSpec } from "../model/columns";
import type { GridGeometry, GridProps, GridSelection } from "../model/grid";
import { HeaderCell } from "./header-cell";
import { QUIET_CHECKBOX } from "./grid-row";

const HEAD_FILL =
  "h-(--table-header-h) border-e border-b last:border-e-0 border-e-border-subtle border-b-border bg-canvas p-0";

export function ColumnHover({
  scope,
  columns,
}: {
  readonly scope: string;
  readonly columns: readonly ColumnSpec[];
}): ReactElement {
  const rules = columns
    .map((column) => {
      const id = CSS.escape(column.id);
      return `[data-grid-scope="${scope}"]:has(th[data-col="${id}"]:hover) td[data-col="${id}"]{--row-tint:var(--fill-subtle)}`;
    })
    .join("");
  return <style>{rules}</style>;
}

function SelectAll({
  props,
  selection,
}: {
  readonly props: GridProps;
  readonly selection: GridSelection;
}): ReactElement {
  const { t } = useTranslation();
  const { selected, onSelect } = props;
  return (
    <span className="flex items-center justify-center">
      <Checkbox
        checked={selection.all}
        className={QUIET_CHECKBOX}
        indeterminate={selection.some}
        aria-label={t(($) => $.list.selectAll)}
        onCheckedChange={(on) =>
          onSelect(
            on
              ? new Set([...selected, ...selection.ids])
              : new Set([...selected].filter((id) => !selection.pickable.has(id))),
          )
        }
      />
    </span>
  );
}

export function GridHead({
  props,
  geometry,
  selection,
}: {
  readonly props: GridProps;
  readonly geometry: GridGeometry;
  readonly selection: GridSelection;
}): ReactElement {
  const { columns, widths } = props;
  const embedded = props.embedded === true;
  const selectable = props.selectable ?? true;
  const { lastColumn, reserve } = geometry;
  return (
    <thead className="sticky top-0 z-30">
      <tr>
        {embedded ? null : (
          <th className={cn(HEAD_FILL, "sticky start-0 z-20", !selectable && "border-e-0")}>
            {selectable ? <SelectAll props={props} selection={selection} /> : null}
          </th>
        )}
        {columns.map((column, position) => {
          const active = props.sort.find((item) => item.field === column.id);
          return (
            <HeaderCell
              key={column.id}
              column={column}
              resource={props.def.name}
              label={props.label(column)}
              sort={active?.dir}
              width={widths[column.id] ?? 0}
              grows={props.grows?.includes(column.id) === true}
              sticky={position === 0 && !embedded}
              embedded={embedded}
              {...(column.id === lastColumn && reserve > 0 ? { trail: reserve } : {})}
              onSort={(dir) => props.onSort({ field: column.id, dir })}
              onHide={
                props.onHide === undefined || position === 0
                  ? undefined
                  : () => props.onHide?.(column.id)
              }
              onResize={(width) => props.onResize(column.id, width)}
            />
          );
        })}
      </tr>
      {props.refreshing ? (
        <tr aria-hidden>
          <th colSpan={geometry.span} className="relative h-0 p-0">
            <span
              data-slot="refresh-bar"
              className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-border-strong"
            />
          </th>
        </tr>
      ) : null}
    </thead>
  );
}
