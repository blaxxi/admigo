import { compareRows } from "@admigo/core";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { MetricPolarity, RowTone } from "@/shared/config";
import type { DeltaMode, MoneyScale, StatusTone } from "@/shared/ui/blocks";
import type { PageTurnerProps } from "@/shared/ui/data";
import { addAmounts, amountText, exactAmount, toNumber } from "@/shared/lib";
import type { Amount } from "@/shared/lib";

export type CellFormat =
  | "text"
  | "number"
  | "money"
  | "percent"
  | "share"
  | "duration"
  | "date"
  | "datetime"
  | "delta"
  | "link"
  | "status"
  | "relative"
  | "record";

export interface CellTones {
  readonly warning?: number;
  readonly danger?: number;
  readonly below?: boolean;
}

type Row = object;

export interface CellStatus {
  readonly label?: string;
  readonly tone?: StatusTone;
}

export interface DataTableColumn<T extends Row = Readonly<Record<string, unknown>>> {
  readonly key: string;
  readonly label: string;
  readonly format?: CellFormat | ((value: unknown, row: T) => ReactNode);
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly previous?: string;
  readonly delta?: DeltaMode;
  readonly polarity?: MetricPolarity;
  readonly metric?: (row: T) => string | undefined;
  readonly href?: (row: T) => string | undefined;
  readonly align?: "start" | "center" | "end";
  readonly total?: boolean | ((rows: readonly T[]) => ReactNode);
  readonly sortable?: boolean;
  readonly onOpen?: (row: T) => void;
  readonly tones?: CellTones;
  readonly secondary?: (row: T) => ReactNode;
  readonly bar?: boolean;
  readonly group?: boolean;
  readonly emptyText?: string;
  readonly relativeStyle?: "strict";
  readonly relativeSuffix?: boolean;
  readonly hideBelow?: "sm" | "md" | "lg";
  readonly formatFor?: (row: T) => CellFormat;
  readonly statuses?: Readonly<Record<string, CellStatus>>;
  readonly resource?: string;
  readonly field?: string;
}

export interface DataTableProps<T extends Row = Readonly<Record<string, unknown>>> {
  readonly label: string;
  readonly rows: readonly T[] | undefined;
  readonly columns: readonly DataTableColumn<T>[];
  readonly heading?: boolean;
  readonly columnHeaders?: boolean;
  readonly totals?: boolean | string;
  readonly sort?: { readonly key: string; readonly dir: "asc" | "desc" };
  readonly pageSize?: number;
  readonly page?: number;
  readonly pageCount?: number;
  readonly total?: number;
  readonly onPageChange?: (page: number) => void;
  readonly pager?: {
    readonly label?: "range" | "pages";
    readonly previous?: string;
    readonly next?: string;
  };
  readonly rowKey?: (row: T, index: number) => string;
  readonly rowTone?: (row: T) => RowTone | undefined;
  readonly density?: "regular" | "compact";
  readonly borders?: "rows" | "cells";
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly empty?: ReactNode;
  readonly error?: ReactNode;
  readonly actions?: ReactNode;
  readonly className?: string;
}

export interface TableSort {
  readonly key: string;
  readonly dir: "asc" | "desc";
}

export interface TableLine<T extends Row> {
  readonly row: T;
  readonly index: number;
}

const NUMERIC: ReadonlySet<CellFormat> = new Set([
  "number",
  "money",
  "percent",
  "share",
  "duration",
  "delta",
]);
const SUMMED: ReadonlySet<CellFormat> = new Set(["number", "money", "duration"]);
const NOTHING: Amount = { units: 0n, scale: 0 };
export const CONTINUED = "continued";

function past(value: number, limit: number | undefined, below: boolean): boolean {
  if (limit === undefined) return false;
  return below ? value <= limit : Math.abs(value) >= limit;
}

export function cellTone(
  value: unknown,
  tones: CellTones | undefined,
): "warning" | "danger" | undefined {
  const amount = toNumber(value);
  if (tones === undefined || amount === undefined) return undefined;
  const below = tones.below === true;
  if (past(amount, tones.danger, below)) return "danger";
  if (past(amount, tones.warning, below)) return "warning";
  return undefined;
}

export function valueOf(row: Row, key: string): unknown {
  const value: unknown = Reflect.get(row, key);
  return value;
}

export function exactText(value: unknown): Intl.StringNumericLiteral {
  const amount = exactAmount(typeof value === "string" ? value.trim() : value);
  return amount === undefined ? "0" : amountText(amount);
}

export function sumOf(rows: readonly Row[], key: string): Intl.StringNumericLiteral {
  const total = rows.reduce<Amount>(
    (sum, row) => addAmounts(sum, exactAmount(valueOf(row, key)) ?? NOTHING),
    NOTHING,
  );
  return amountText(total);
}

export function alignOf<T extends Row>(column: DataTableColumn<T>): "start" | "center" | "end" {
  if (column.align !== undefined) return column.align;
  return typeof column.format === "string" && NUMERIC.has(column.format) ? "end" : "start";
}

export function kindOf<T extends Row>(column: DataTableColumn<T>, row: T | undefined): CellFormat {
  if (row !== undefined && column.formatFor !== undefined) return column.formatFor(row);
  return typeof column.format === "string" ? column.format : "text";
}

export function summed<T extends Row>(column: DataTableColumn<T>): boolean {
  return (
    column.total === true ||
    (column.total === undefined && typeof column.format === "string" && SUMMED.has(column.format))
  );
}

export function largestOf(rows: readonly Row[], key: string): number {
  return Math.max(0, ...rows.map((row) => toNumber(valueOf(row, key)) ?? 0));
}

export function cellStatus<T extends Row>(
  column: DataTableColumn<T>,
  lines: readonly TableLine<T>[],
  at: number,
): string | undefined {
  const line = lines[at];
  if (line === undefined) return undefined;
  if (column.group === true) {
    const before = lines[at - 1];
    return before !== undefined && valueOf(before.row, column.key) === valueOf(line.row, column.key)
      ? CONTINUED
      : undefined;
  }
  const kind = kindOf(column, line.row);
  return kind === "share" || NUMERIC.has(kind)
    ? cellTone(valueOf(line.row, column.key), column.tones)
    : undefined;
}

function sorted<T extends Row>(rows: readonly T[], sort: TableSort | undefined): TableLine<T>[] {
  const lines = rows.map((row, index) => ({ row, index }));
  if (sort === undefined) return lines;
  const order = compareRows([{ field: "value", dir: sort.dir }]);
  return lines.toSorted((left, right) =>
    order({ value: valueOf(left.row, sort.key) }, { value: valueOf(right.row, sort.key) }),
  );
}

function nextSort(sort: TableSort | undefined, key: string): TableSort | undefined {
  if (sort?.key !== key) return { key, dir: "asc" };
  return sort.dir === "asc" ? { key, dir: "desc" } : undefined;
}

type PagerState = Omit<PageTurnerProps, "slot" | "className">;

export interface TableView<T extends Row> {
  readonly lines: readonly TableLine<T>[];
  readonly sort: TableSort | undefined;
  readonly onSort: (key: string) => void;
  readonly pager: PagerState | undefined;
}

export function useTableView<T extends Row>({
  rows,
  sort: initial,
  pageSize,
  page = 1,
  pageCount,
  total,
  onPageChange,
  pager: words,
}: Pick<
  DataTableProps<T>,
  "sort" | "pageSize" | "page" | "pageCount" | "total" | "onPageChange" | "pager"
> & { readonly rows: readonly T[] }): TableView<T> {
  const { t } = useTranslation();
  const [sort, setSort] = useState(initial);
  const [pageIndex, setPageIndex] = useState(0);
  const all = sorted(rows, sort);
  const count = rows.length;
  const buttons = {
    ...(words?.previous === undefined ? {} : { previousLabel: words.previous }),
    ...(words?.next === undefined ? {} : { nextLabel: words.next }),
  };
  const slash = words?.label === "pages";
  const view = { sort, onSort: (key: string) => setSort(nextSort(sort, key)) };
  if (onPageChange === undefined) {
    const size = pageSize ?? Math.max(1, count);
    const from = pageIndex * size;
    const lines = all.slice(from, from + size);
    if (count <= size) return { ...view, lines, pager: undefined };
    const to = Math.min(count, from + size);
    return {
      ...view,
      lines,
      pager: {
        ...buttons,
        label: slash
          ? t(($) => $.list.pageSlash, { page: pageIndex + 1, pages: Math.ceil(count / size) })
          : t(($) => $.list.range, { from: from + 1, to, total: count }),
        back: pageIndex > 0,
        next: to < count,
        onTurn: (step) => setPageIndex(pageIndex + step),
      },
    };
  }
  const pages =
    pageCount ??
    (total === undefined || pageSize === undefined
      ? undefined
      : Math.max(1, Math.ceil(total / pageSize)));
  if (pages !== undefined && pages <= 1 && page <= 1)
    return { ...view, lines: all, pager: undefined };
  const from = pageSize === undefined ? undefined : (page - 1) * pageSize + 1;
  return {
    ...view,
    lines: all,
    pager: {
      ...buttons,
      label:
        slash && pages !== undefined
          ? t(($) => $.list.pageSlash, { page, pages })
          : !slash && total !== undefined && from !== undefined
            ? t(($) => $.list.range, { from, to: from + Math.max(count, 1) - 1, total })
            : pages === undefined
              ? t(($) => $.list.pageAt, { page })
              : t(($) => $.list.pageOf, { page, pages }),
      back: page > 1,
      next: pages === undefined ? count > 0 : page < pages,
      onTurn: (step) => onPageChange(page + step),
    },
  };
}
