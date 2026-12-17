import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";

export interface ReadColumn<Row> {
  readonly key: string;
  readonly head: ReactNode;
  readonly cell: (row: Row, index: number) => ReactNode;
  readonly status?: (row: Row, index: number) => string | undefined;
  readonly sort?: "ascending" | "descending" | "none";
  readonly group?: boolean;
  readonly foot?: ReactNode;
  readonly headClassName?: string;
  readonly cellClassName?: string;
  readonly footClassName?: string;
}

export interface ReadTableProps<Row> {
  readonly columns: readonly ReadColumn<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row, index: number) => string;
  readonly look?: "widget" | "sheet" | "data";
  readonly label?: string;
  readonly tall?: boolean;
  readonly headless?: boolean;
  readonly borders?: "rows" | "cells";
  readonly placeholders?: number;
  readonly activeKey?: string;
  readonly rowStatus?: (row: Row) => string | undefined;
  readonly onRowClick?: (row: Row) => void;
}

const LOOKS = {
  widget: {
    table: "w-full table-auto border-separate border-spacing-0 text-sm",
    headRow: undefined,
    th: "h-(--table-header-h) border-b border-border px-(--cell-px) text-xs font-medium text-text-secondary first:ps-0 last:pe-0",
    row: undefined,
    td: "border-b border-border-subtle px-(--cell-px) first:ps-0 last:pe-0",
    foot: undefined,
  },
  sheet: {
    table: "w-full border-collapse text-sm",
    headRow: "border-b border-border-subtle text-xs text-text-secondary",
    th: "h-8 px-(--gutter) font-medium",
    row: "h-9 cursor-pointer border-b border-border-subtle transition-colors duration-fast hover:bg-fill-subtle data-active:bg-fill-subtle",
    td: "px-(--gutter) tabular-nums",
    foot: undefined,
  },
  data: {
    table:
      "w-full table-auto border-separate border-spacing-0 text-start text-sm font-normal text-foreground rtl:text-end",
    headRow: undefined,
    th: "group/head relative h-(--row-h) border-b px-2 align-middle text-xs font-medium text-muted-foreground rtl:text-end",
    row: "transition duration-fast hover:bg-muted/40 [&:not(:last-child)>td]:border-b",
    td: "h-(--row-h) px-2 py-0 align-middle",
    foot: "px-2 py-1.5 align-middle",
  },
} as const;

const SHEET_HEAD = "sticky top-0 z-10 bg-background";
const OPENABLE = "outline-none focus-visible:focus-inset";
const CELL_BORDER = "border-e last:border-e-0";

export function ReadTable<Row>({
  columns,
  rows,
  rowKey,
  look = "widget",
  label,
  tall = false,
  headless = false,
  borders = "rows",
  placeholders = 0,
  activeKey,
  rowStatus,
  onRowClick,
}: ReadTableProps<Row>): ReactElement {
  const style = LOOKS[look];
  const height = look === "widget" ? (tall ? "h-11" : "h-(--row-h)") : undefined;
  const edge = borders === "cells" ? CELL_BORDER : undefined;
  const footed = columns.some((column) => column.foot !== undefined);
  return (
    <table
      data-slot={look === "widget" ? "widget-table" : undefined}
      aria-label={label}
      className={style.table}
    >
      <thead className={cn(look === "sheet" && SHEET_HEAD, headless && "sr-only")}>
        <tr className={style.headRow}>
          {columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              aria-sort={column.sort}
              className={cn(style.th, edge, column.headClassName)}
            >
              {column.head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const key = rowKey(row, index);
          return (
            <tr
              key={key}
              data-active={activeKey !== undefined && activeKey === key ? "" : undefined}
              data-row-status={rowStatus?.(row)}
              tabIndex={onRowClick === undefined ? undefined : 0}
              onClick={onRowClick === undefined ? undefined : () => onRowClick(row)}
              onKeyDown={
                onRowClick === undefined
                  ? undefined
                  : (event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      onRowClick(row);
                    }
              }
              className={cn(style.row, onRowClick !== undefined && OPENABLE)}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-cell-status={column.status?.(row, index)}
                  data-group={column.group === true ? "" : undefined}
                  className={cn(height, style.td, edge, column.cellClassName)}
                >
                  {column.cell(row, index)}
                </td>
              ))}
            </tr>
          );
        })}
        {Array.from({ length: rows.length === 0 ? placeholders : 0 }, (_, index) => (
          <tr key={index} className={style.row}>
            {columns.map((column) => (
              <td key={column.key} className={cn(height, style.td, edge, column.cellClassName)} />
            ))}
          </tr>
        ))}
      </tbody>
      {footed ? (
        <tfoot>
          <tr>
            {columns.map((column) => (
              <td
                key={column.key}
                className={cn(style.foot, "border-t", edge, column.footClassName)}
              >
                {column.foot}
              </td>
            ))}
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}
