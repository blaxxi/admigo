import { ArrowDown02Icon, ArrowUp02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { PageTurner, ReadTable } from "@/shared/ui/data";
import type { ReadColumn } from "@/shared/ui/data";
import { Button } from "@/shared/ui/shadcn";
import { Quiet, WidgetFrame } from "./frame";
import { Failed } from "./tiles";
import { CellContent, TotalCell } from "./data-table-cells";
import { alignOf, cellStatus, largestOf, useTableView, valueOf } from "../model/data-table";
import type { DataTableColumn, DataTableProps, TableLine, TableSort } from "../model/data-table";

const SKELETON_ROWS = 5;
const END_HEADER = "ms-auto -me-2 flex-row-reverse";
const ALIGN = { start: "text-start", center: "text-center", end: "text-end" } as const;
const HIDE_BELOW = { sm: "max-sm:hidden", md: "max-md:hidden", lg: "max-lg:hidden" } as const;
const HEAD_BUTTON =
  "text-muted-foreground hover:bg-transparent data-[state=open]:bg-secondary hover:text-foreground data-[state=open]:text-foreground px-2 font-medium text-xs h-6 rounded-md gap-1";
const HEAD_LABEL =
  "text-muted-foreground inline-flex h-full items-center gap-1.5 font-medium text-xs [&_svg]:size-3";
const ROW_TONES =
  "[&_tr[data-row-status=accent]>td:first-child]:shadow-[inset_2px_0_0_0_var(--primary)] rtl:[&_tr[data-row-status=accent]>td:first-child]:shadow-[inset_-2px_0_0_0_var(--primary)] [&_tr[data-row-status=highlight]]:bg-fill-subtle [&_tr[data-row-status=highlight]>td]:font-medium [&_tr[data-row-status=highlight]>td]:text-text-strong [&_tr[data-row-status=positive]>td]:text-success-foreground [&_tr[data-row-status=warning]>td]:text-warning-foreground [&_tr[data-row-status=danger]>td]:text-destructive-foreground [&_tr[data-row-status=muted]>td]:text-text-secondary";
const CELL_TONES =
  "[&_td[data-cell-status=warning]]:text-warning-foreground [&_td[data-cell-status=danger]]:text-destructive-foreground [&_tr:has(+tr>td[data-cell-status=continued])>td[data-group]]:border-b-transparent";

type Row = object;

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

function SortHead({
  label,
  dir,
  end,
  disabled,
  onSort,
}: {
  readonly label: string;
  readonly dir: TableSort["dir"] | undefined;
  readonly end: boolean;
  readonly disabled: boolean;
  readonly onSort: () => void;
}): ReactElement {
  return (
    <div className="-ms-2 flex h-full items-center">
      <Button
        variant="ghost"
        className={cn(HEAD_BUTTON, end && END_HEADER)}
        disabled={disabled}
        onClick={onSort}
      >
        {label}
        <HugeiconsIcon
          icon={dir === "desc" ? ArrowDown02Icon : dir === "asc" ? ArrowUp02Icon : UnfoldMoreIcon}
          strokeWidth={2}
          className={
            dir === undefined
              ? "transition duration-fast size-3 text-foreground-faint opacity-0 group-hover/head:opacity-100 group-focus-within/head:opacity-100"
              : "size-3 text-foreground-strong"
          }
          aria-hidden="true"
        />
      </Button>
    </div>
  );
}

function hidden<T extends Row>(column: DataTableColumn<T>): string | undefined {
  return column.hideBelow === undefined ? undefined : HIDE_BELOW[column.hideBelow];
}

function useColumns<T extends Row>({
  columns,
  lines,
  rows,
  sort,
  onSort,
  loading,
  totals,
}: {
  readonly columns: readonly DataTableColumn<T>[];
  readonly lines: readonly TableLine<T>[];
  readonly rows: readonly T[];
  readonly sort: TableSort | undefined;
  readonly onSort: (key: string) => void;
  readonly loading: boolean;
  readonly totals: boolean | string;
}): readonly ReadColumn<TableLine<T>>[] {
  const { t } = useTranslation();
  const footed = totals !== false && rows.length >= 2;
  return columns.map((column, index): ReadColumn<TableLine<T>> => {
    const align = alignOf(column);
    const sortable = column.sortable ?? true;
    const dir = sort?.key === column.key ? sort.dir : undefined;
    const largest = column.bar === true ? largestOf(rows, column.key) : undefined;
    const label = typeof totals === "string" ? totals : t(($) => $.widgets.total);
    return {
      key: column.key,
      head: sortable ? (
        <SortHead
          label={column.label}
          dir={dir}
          end={align === "end"}
          disabled={loading}
          onSort={() => onSort(column.key)}
        />
      ) : (
        <div className={cn(HEAD_LABEL, align === "end" && END_HEADER)}>{column.label}</div>
      ),
      ...(sortable ? { sort: dir === undefined ? "none" : ARIA_SORT[dir] } : {}),
      cell: (line, at) =>
        column.group === true && cellStatus(column, lines, at) !== undefined ? null : (
          <CellContent
            column={column}
            row={line.row}
            value={valueOf(line.row, column.key)}
            previous={
              column.previous === undefined ? undefined : valueOf(line.row, column.previous)
            }
            {...(largest === undefined ? {} : { largest })}
          />
        ),
      status: (_, at) => cellStatus(column, lines, at),
      group: column.group === true,
      ...(footed ? { foot: index === 0 ? label : <TotalCell column={column} rows={rows} /> } : {}),
      headClassName: cn(ALIGN[align], "whitespace-nowrap", hidden(column)),
      cellClassName: cn(
        ALIGN[align],
        hidden(column),
        (align === "end" ||
          column.format === "date" ||
          column.format === "datetime" ||
          column.format === "relative") &&
          "tabular-nums whitespace-nowrap",
      ),
      footClassName: cn(ALIGN[align], "font-medium text-text-strong tabular-nums", hidden(column)),
    };
  });
}

export function DataTable<T extends Row = Readonly<Record<string, unknown>>>({
  label,
  rows,
  columns,
  heading = true,
  columnHeaders = true,
  totals = false,
  sort,
  pageSize,
  page,
  pageCount,
  total,
  onPageChange,
  pager: words,
  rowKey,
  rowTone,
  density = "regular",
  borders = "rows",
  status = "ready",
  onRetry,
  empty,
  error,
  actions,
  className,
}: DataTableProps<T>): ReactElement {
  const { t } = useTranslation();
  const data = rows ?? [];
  const loading = status === "loading" || (status === "ready" && rows === undefined);
  const view = useTableView({
    rows: data,
    sort,
    pageSize,
    page,
    pageCount,
    total,
    onPageChange,
    pager: words,
  });
  const shown = loading ? [] : view.lines;
  const table = useColumns({
    columns,
    lines: shown,
    rows: data,
    sort: view.sort,
    onSort: view.onSort,
    loading,
    totals,
  });
  const body =
    status === "error" ? (
      (error ?? <Failed {...(onRetry === undefined ? {} : { retry: onRetry })} />)
    ) : !loading && data.length === 0 ? (
      <Quiet>{empty ?? t(($) => $.widgets.empty)}</Quiet>
    ) : (
      <div aria-busy={loading ? true : undefined} className="flex min-w-0 flex-col gap-2">
        {loading ? (
          <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
        ) : null}
        <div className="relative -mx-2 overflow-hidden overflow-x-auto">
          <ReadTable
            look="data"
            label={label}
            columns={table}
            rows={shown}
            rowKey={(line) => rowKey?.(line.row, line.index) ?? String(line.index)}
            rowStatus={(line) => rowTone?.(line.row)}
            headless={!columnHeaders}
            borders={borders}
            placeholders={loading ? (pageSize ?? SKELETON_ROWS) : 0}
          />
        </div>
        {view.pager === undefined ? null : <PageTurner {...view.pager} slot="data-table-pager" />}
      </div>
    );
  return (
    <div
      data-slot="data-table"
      data-density={density}
      className={cn(
        "min-w-0",
        ROW_TONES,
        CELL_TONES,
        density === "compact" && "pointer-fine:[--row-h:var(--detail-row-h)]",
        className,
      )}
    >
      {heading ? (
        <WidgetFrame
          title={label}
          slot="data-table-frame"
          {...(actions === undefined ? {} : { aside: actions })}
        >
          {body}
        </WidgetFrame>
      ) : (
        body
      )}
    </div>
  );
}
