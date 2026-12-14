import type { LabelSurface } from "@/shared/i18n";
import { isEmptyValue, isId, isRecord } from "@admigo/core/primitives";
import type { Admin, AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useRef, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Separated } from "@/shared/ui/blocks";
import { JsonView } from "@/shared/ui/rich";
import {
  Cell,
  fieldLink,
  LinkAnchor,
  useLinkTarget,
  DetailValue,
  RecordLine,
  relationResource,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useFormat, useLabel } from "@/shared/i18n";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { embeddedRows, flatObjectField, lineItems } from "../model/layout";
import type { LineItems, RecordLayout } from "../model/layout";
import { Section } from "./record-header";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

const THUMB_PX = 32;

function itemTarget(admin: Admin, field: FieldDef): AdminResource | undefined {
  return admin.findResource(relationResource(field));
}

function ItemCell({
  def,
  field,
  row,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly row: Row;
}): ReactElement {
  const admin = useAdmin();
  const target = itemTarget(admin, field);
  const value = row[field.name];
  if (target !== undefined && (typeof value === "string" || typeof value === "number")) {
    return <RecordLine resource={target} value={value} size={THUMB_PX} />;
  }
  return <Cell def={def} field={field} record={row} />;
}

const ITEM_LINK =
  "rounded-sm outline-none transition-colors duration-instant hover:text-text-strong hover:underline focus-visible:focus-inset";

function LeadCell({
  def,
  list,
  field,
  row,
}: {
  readonly def: ResourceDef;
  readonly list: FieldDef;
  readonly field: FieldDef;
  readonly row: Row;
}): ReactElement {
  const resolve = useLinkTarget();
  const link = fieldLink(list);
  const target = link === undefined ? undefined : resolve(link, row);
  const cell = <ItemCell def={def} field={field} row={row} />;
  if (target === undefined) return cell;
  if (link?.label === undefined)
    return (
      <LinkAnchor target={target} slot="item-link" className={cn(ITEM_LINK, "flex min-w-0")}>
        {cell}
      </LinkAnchor>
    );
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <span className="flex min-w-0 flex-1">{cell}</span>
      <LinkAnchor
        target={target}
        slot="item-link"
        className={cn(
          ITEM_LINK,
          "inline-flex shrink-0 items-center gap-0.5 text-xs text-text-secondary",
        )}
      >
        {link.label}
      </LinkAnchor>
    </span>
  );
}

function ClippedTip({
  className,
  children,
}: {
  readonly className: string;
  readonly children: ReactNode;
}): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState<string>();
  return (
    <Tooltip
      open={text !== undefined}
      onOpenChange={(open) => {
        const clipped = box.current?.querySelector(".truncate");
        setText(
          open &&
            clipped !== null &&
            clipped !== undefined &&
            clipped.scrollWidth > clipped.clientWidth
            ? (clipped.textContent ?? undefined)
            : undefined,
        );
      }}
    >
      <TooltipTrigger
        render={<div ref={box} role="cell" data-slot="item-lead" className={className} />}
      >
        {children}
      </TooltipTrigger>
      {text === undefined ? null : <TooltipContent>{text}</TooltipContent>}
    </Tooltip>
  );
}

function Receipt({
  def,
  layout,
  record,
  subtotal,
  start,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly subtotal: number;
  readonly start: number;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const deductions = layout.deductions.flatMap((field) => {
    const value = record[field.name];
    return typeof value === "number" && value > 0 ? [{ field, value }] : [];
  });
  const net = subtotal - deductions.reduce((sum, item) => sum + item.value, 0);
  const line = "flex items-center justify-between gap-6 tabular-nums";
  const quiet = cn(line, "h-6 text-sm text-text-secondary");
  return (
    <dl
      data-slot="receipt"
      style={{ "--receipt-start": start } as CSSProperties}
      className="col-span-full flex flex-col pt-2 @min-[30rem]/items:col-start-(--receipt-start) @min-[30rem]/items:col-end-[-1]"
    >
      <div className={quiet}>
        <dt>{t(($) => $.record.subtotal)}</dt>
        <dd>{format.money(subtotal)}</dd>
      </div>
      {deductions.map(({ field, value }) => (
        <div key={field.name} className={quiet}>
          <dt>{label.field(def, field, SURFACE)}</dt>
          <dd>{format.money(-value)}</dd>
        </div>
      ))}
      <div
        className={cn(
          line,
          "mt-1 h-8 border-t border-border text-base font-semibold text-text-strong",
        )}
      >
        <dt>{deductions.length === 0 ? t(($) => $.record.total) : t(($) => $.record.net)}</dt>
        <dd>{format.money(net)}</dd>
      </div>
    </dl>
  );
}

interface ItemColumns {
  readonly items: LineItems;
  readonly lead: FieldDef | undefined;
  readonly extras: readonly FieldDef[];
  readonly middle: readonly FieldDef[];
  readonly trailing: FieldDef | undefined;
  readonly totalled: boolean;
  readonly pictured: boolean;
}

function isEnd(item: FieldDef): boolean {
  return item.type === "money" || item.type === "number";
}

function ItemRow({
  def,
  list,
  row,
  columns: { items, lead, extras, middle, trailing, totalled, pictured },
}: {
  readonly def: ResourceDef;
  readonly list: FieldDef;
  readonly row: Row;
  readonly columns: ItemColumns;
}): ReactElement {
  const format = useFormat();
  const total = items.total(row);
  const slot = (item: FieldDef) =>
    item === items.quantity ? "item-quantity" : item === items.price ? "item-price" : "item-cell";
  const count = items.quantity === undefined ? undefined : row[items.quantity.name];
  const each = items.price === undefined ? undefined : row[items.price.name];
  const priced = typeof count === "number" && typeof each === "number";
  const parts: ReactNode[] = [
    ...(priced ? extras : middle.filter((item) => item !== trailing))
      .filter((item) => !isEmptyValue(row[item.name]))
      .map((item) => <ItemCell key={item.name} def={def} field={item} row={row} />),
    ...(priced ? [`${format.number(count)} × ${format.money(each)}`] : []),
  ];
  return (
    <div
      role="row"
      data-slot="item-row"
      className={cn(
        "col-span-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-border-subtle py-2.5",
        "@min-[30rem]/items:grid-cols-subgrid @min-[30rem]/items:gap-x-6 @min-[30rem]/items:gap-y-0",
      )}
    >
      {lead === undefined ? null : (
        <ClippedTip className="group/cell flex min-w-0 items-center">
          <LeadCell def={def} list={list} field={lead} row={row} />
        </ClippedTip>
      )}
      {middle.map((item) => (
        <div
          key={item.name}
          role="cell"
          data-slot={slot(item)}
          className={cn(
            "group/cell whitespace-nowrap",
            item !== trailing && "hidden @min-[30rem]/items:block",
            isEnd(item) && "text-end text-text tabular-nums",
          )}
        >
          <ItemCell def={def} field={item} row={row} />
        </div>
      ))}
      {totalled ? (
        <div
          role="cell"
          data-slot="item-total"
          className="text-end text-sm font-semibold whitespace-nowrap text-text-strong tabular-nums"
        >
          {total === undefined ? null : format.money(total)}
        </div>
      ) : null}
      {parts.length === 0 ? null : (
        <div
          role="cell"
          data-slot="item-meta"
          className={cn(
            "col-span-full flex min-w-0 items-center gap-1.5 text-start text-xs text-text-secondary tabular-nums",
            pictured && "ps-10",
            "@min-[30rem]/items:hidden",
          )}
        >
          <Separated>
            {parts.map((part, place) => (
              <span key={place} className="min-w-0 truncate">
                {part}
              </span>
            ))}
          </Separated>
        </div>
      )}
    </div>
  );
}

export function ItemsTable({
  def,
  layout,
  field,
  record,
  value,
  limit,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly field: FieldDef;
  readonly record: Row;
  readonly value: unknown;
  readonly limit: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const has = (name: string) => admin.findResource(name) !== undefined;
  const table = embeddedRows(value, has, field.items?.fields);
  if (table === undefined) {
    if (isEmptyValue(value)) return null;
    const flat = flatObjectField(field, value, has);
    return (
      <Section title={label.field(def, field, SURFACE)}>
        {flat === undefined ? (
          <JsonView value={value} label={label.field(def, field, SURFACE)} />
        ) : (
          <ObjectFacts def={def} field={flat} value={value} />
        )}
      </Section>
    );
  }
  const items = lineItems(table);
  const rows = table.rows.slice(0, limit);
  const [lead, ...extras] = table.fields.filter((item) => !isEnd(item));
  const ends = table.fields.filter(isEnd);
  const totalled = items.subtotal !== undefined;
  const pictured = lead !== undefined && itemTarget(admin, lead) !== undefined;
  const middle = [...extras, ...ends];
  const trailing = totalled ? undefined : ends.at(-1);
  const tracks = middle.length + (totalled ? 1 : 0);
  const headCell = "text-xs font-medium whitespace-nowrap text-text-secondary";
  return (
    <Section title={label.field(def, field, SURFACE)} count={table.rows.length}>
      <div className="@container/items">
        <div
          style={
            {
              "--items-cols": `minmax(0,1fr) repeat(${String(tracks)},auto)`,
            } as CSSProperties
          }
          className="grid grid-cols-1 @min-[30rem]/items:grid-cols-(--items-cols) @min-[30rem]/items:gap-x-6"
        >
          <div
            data-slot="items-table"
            role="table"
            aria-label={label.field(def, field, SURFACE)}
            className="col-span-full grid grid-cols-subgrid text-sm"
          >
            <div
              role="row"
              className={cn(
                "col-span-full grid h-(--table-header-h) grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border",
                "@min-[30rem]/items:grid-cols-subgrid @min-[30rem]/items:gap-x-6",
              )}
            >
              {lead === undefined ? null : (
                <span role="columnheader" className={cn(headCell, "text-start")}>
                  {lead.label}
                </span>
              )}
              {middle.map((item) => (
                <span
                  key={item.name}
                  role="columnheader"
                  className={cn(
                    headCell,
                    item !== trailing && "hidden @min-[30rem]/items:block",
                    isEnd(item) ? "text-end" : "text-start",
                  )}
                >
                  {item.label}
                </span>
              ))}
              {totalled ? (
                <span role="columnheader" className={cn(headCell, "text-end")}>
                  {t(($) => $.record.lineTotal)}
                </span>
              ) : null}
            </div>
            {rows.map((row, index) => (
              <ItemRow
                key={isId(row["id"]) ? `id:${String(row["id"])}` : `at:${String(index)}`}
                def={def}
                list={field}
                row={row}
                columns={{ items, lead, extras, middle, trailing, totalled, pictured }}
              />
            ))}
          </div>
          {totalled && layout.lead.kind === "money" ? (
            <Receipt
              def={def}
              layout={layout}
              record={record}
              subtotal={items.subtotal ?? 0}
              start={2 + extras.length}
            />
          ) : null}
        </div>
      </div>
    </Section>
  );
}

export function ObjectFacts({
  def,
  field,
  value,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement | null {
  const label = useLabel();
  if (!isRecord(value)) return null;
  const parts = (field.fields ?? []).filter((part) => !isEmptyValue(value[part.name]));
  return (
    <dl data-slot="object-facts" className="flex flex-col">
      {parts.map((part) =>
        part.type === "object" && part.fields !== undefined ? (
          <div key={part.name} className="flex flex-col gap-1 pt-1.5">
            <dt className="text-xs font-medium text-text-secondary">
              {label.field(def, part, SURFACE)}
            </dt>
            <dd className="border-s border-border ps-3">
              <ObjectFacts def={def} field={part} value={value[part.name]} />
            </dd>
          </div>
        ) : (
          <div
            key={part.name}
            data-slot="detail-row"
            className="group/cell grid min-h-7 grid-cols-[112px_minmax(0,1fr)] items-center gap-2"
          >
            <dt className="truncate text-xs font-medium text-text-secondary">
              {label.field(def, part, SURFACE)}
            </dt>
            <dd className="flex min-w-0 items-center text-sm">
              <DetailValue value>
                <Cell def={def} field={part} record={value} />
              </DetailValue>
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function flat(text: string): string {
  return text.replaceAll(/\s+/g, " ").trim();
}
