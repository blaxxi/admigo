import { isRecord } from "@admigo/core/primitives";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FieldValue, RelationCell } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { humanize, useFormat } from "@/shared/i18n";
import { BlockLink, Delta, Hint, Status, useValueFormat } from "@/shared/ui/blocks";
import { Meter, Progress } from "@/shared/ui/data";
import type { MeterTone } from "@/shared/ui/data";
import { exactAmount, toNumber } from "@/shared/lib";
import { usePolarity } from "../model/polarity";
import { cellTone, exactText, kindOf, sumOf, summed } from "../model/data-table";
import type { CellFormat, DataTableColumn } from "../model/data-table";

type Row = object;

function meterTone(tone: "warning" | "danger" | undefined): MeterTone | undefined {
  return tone === "danger" ? "negative" : tone;
}

function measureOf(kind: CellFormat): "money" | "percent" | "duration" | "number" {
  if (kind === "share") return "percent";
  return kind === "money" || kind === "percent" || kind === "duration" ? kind : "number";
}

function useCell<T extends Row>(
  column: DataTableColumn<T>,
  largest: number | undefined,
): (value: unknown, row: T | undefined) => ReactNode {
  const formats = useFormat();
  const { t } = useTranslation();
  const money = useValueFormat("money", column.currency, column.scale, column.exponent);
  const number = useValueFormat("number");
  const percent = useValueFormat("percent");
  const duration = useValueFormat("duration");
  const custom = typeof column.format === "function" ? column.format : undefined;
  return (value, row) => {
    if (custom !== undefined && row !== undefined) return custom(value, row);
    if (value === null || value === undefined || value === "") {
      return column.emptyText ?? t(($) => $.blocks.none);
    }
    const kind = kindOf(column, row);
    const amount = toNumber(value);
    switch (kind) {
      case "money":
        return exactAmount(value) === undefined ? String(value) : money(exactText(value));
      case "share":
        return amount === undefined ? (
          String(value)
        ) : (
          <Meter
            value={amount}
            label={column.label}
            tone={meterTone(cellTone(amount, column.tones))}
          />
        );
      case "number":
        if (amount === undefined) return String(value);
        return column.bar === true && largest !== undefined ? (
          <Progress
            value={amount}
            max={largest}
            text={number(amount)}
            label={column.label}
            tone={meterTone(cellTone(amount, column.tones)) ?? "neutral"}
          />
        ) : (
          number(amount)
        );
      case "percent":
        return amount === undefined ? String(value) : percent(amount);
      case "duration":
        return amount === undefined ? String(value) : duration(amount);
      case "date":
        return typeof value === "string" || value instanceof Date ? formats.date(value) : null;
      case "datetime":
        return typeof value === "string" || value instanceof Date ? formats.dateTime(value) : null;
      case "relative":
        return typeof value === "string" || value instanceof Date ? (
          <Hint content={formats.dateTime(value)}>
            <span>
              {formats.relative(value, undefined, {
                ...(column.relativeStyle === undefined ? {} : { style: column.relativeStyle }),
                ...(column.relativeSuffix === undefined ? {} : { suffix: column.relativeSuffix }),
              })}
            </span>
          </Hint>
        ) : null;
      case "status": {
        const style = column.statuses?.[String(value)];
        return (
          <Status label={style?.label ?? humanize(String(value))} tone={style?.tone ?? "neutral"} />
        );
      }
      default:
        return String(value);
    }
  };
}

function ResourceCell({
  resource,
  field,
  value,
  row,
}: {
  readonly resource: string;
  readonly field: string | undefined;
  readonly value: unknown;
  readonly row: Row | undefined;
}): ReactNode {
  const target = useAdmin().resource(resource);
  if (field !== undefined) {
    return (
      <FieldValue
        resource={resource}
        field={field}
        value={value}
        {...(row === undefined ? {} : { record: { ...row } })}
      />
    );
  }
  return typeof value === "string" || typeof value === "number" || isRecord(value) ? (
    <RelationCell resource={target} value={value} />
  ) : null;
}

export function CellContent<T extends Row>({
  column,
  row,
  value,
  previous,
  largest,
}: {
  readonly column: DataTableColumn<T>;
  readonly row: T | undefined;
  readonly value: unknown;
  readonly previous: unknown;
  readonly largest?: number;
}): ReactNode {
  const { t } = useTranslation();
  const cell = useCell(column, largest);
  const polarity = usePolarity()(
    row === undefined ? undefined : column.metric?.(row),
    column.polarity,
  );
  const kind = kindOf(column, row);
  const text = useValueFormat(measureOf(kind), column.currency, column.scale, column.exponent);
  if (kind === "delta") {
    const amount = toNumber(value);
    return amount === undefined ? null : (
      <Delta value={1 + amount} previous={1} polarity={polarity} />
    );
  }
  const shown =
    column.resource !== undefined && (column.field !== undefined || kind === "record") ? (
      <ResourceCell resource={column.resource} field={column.field} value={value} row={row} />
    ) : (
      cell(value, row)
    );
  const href = row === undefined ? undefined : column.href?.(row);
  const open = column.onOpen;
  const content =
    open !== undefined && row !== undefined && shown !== null ? (
      <button
        type="button"
        data-slot="open-cell"
        onClick={() => open(row)}
        className="rounded-sm text-start font-medium text-text-strong outline-none hover:underline focus-visible:focus-ring"
      >
        {shown}
      </button>
    ) : href === undefined || shown === null ? (
      shown
    ) : (
      <BlockLink
        href={href}
        className="rounded-sm font-medium text-text-strong outline-none hover:underline focus-visible:focus-ring"
      >
        {shown}
      </BlockLink>
    );
  const before = exactAmount(previous) === undefined ? undefined : exactText(previous);
  const amount = exactAmount(value) === undefined ? undefined : exactText(value);
  const second = row === undefined ? undefined : column.secondary?.(row);
  const line =
    column.previous === undefined || before === undefined || amount === undefined ? (
      content
    ) : (
      <span data-slot="previous-cell" className="inline-flex items-baseline justify-end gap-1.5">
        <span>{content}</span>
        <Delta
          value={amount}
          previous={before}
          mode={column.delta ?? "percent"}
          polarity={polarity}
          format={text}
          className="text-xs"
        />
        <span className="text-xs text-text-secondary tabular-nums">
          {t(($) => $.blocks.versus, { value: text(before) })}
        </span>
      </span>
    );
  return second === undefined || second === null ? (
    line
  ) : (
    <span data-slot="cell-secondary" className="inline-flex flex-col gap-0.5">
      <span>{line}</span>
      <span className="text-xs text-text-secondary tabular-nums">{second}</span>
    </span>
  );
}

export function TotalCell<T extends Row>({
  column,
  rows,
}: {
  readonly column: DataTableColumn<T>;
  readonly rows: readonly T[];
}): ReactNode {
  if (typeof column.total === "function") return column.total(rows);
  if (!summed(column)) return null;
  return (
    <CellContent
      column={column}
      row={undefined}
      value={sumOf(rows, column.key)}
      previous={column.previous === undefined ? undefined : sumOf(rows, column.previous)}
    />
  );
}
