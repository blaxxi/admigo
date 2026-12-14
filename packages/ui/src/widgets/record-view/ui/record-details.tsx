import type { LabelSurface } from "@/shared/i18n";
import { isEmptyValue } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Cell, DetailValue } from "@/entities/resource";
import { useFormat, useLabel } from "@/shared/i18n";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import type { RecordLayout } from "../model/layout";
import { Section } from "./record-header";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

const QUIET_EMPTY = 2;

function DetailRow({
  def,
  field,
  record,
}: {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Row;
}): ReactElement {
  const label = useLabel();
  return (
    <div
      data-slot="detail-row"
      className="group/cell grid min-h-7 grid-cols-[112px_minmax(0,1fr)] items-center gap-2"
    >
      <dt className="truncate text-xs font-medium text-text-secondary" title={field.description}>
        {label.field(def, field, SURFACE)}
      </dt>
      <dd className="flex min-w-0 items-center">
        <DetailValue value>
          <Cell def={def} field={field} record={record} />
        </DetailValue>
      </dd>
    </div>
  );
}

const SAME_STAMP_MS = 60_000;

function StampRow({
  def,
  layout,
  record,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
}): ReactElement | null {
  const label = useLabel();
  const format = useFormat();
  const { created, updated } = layout;
  const createdAt = created === undefined ? undefined : record[created.name];
  const updatedAt = updated === undefined ? undefined : record[updated.name];
  const changed =
    typeof createdAt === "string" &&
    typeof updatedAt === "string" &&
    Math.abs(Date.parse(updatedAt) - Date.parse(createdAt)) > SAME_STAMP_MS;
  const field = changed ? updated : (created ?? updated);
  if (field === undefined || isEmptyValue(record[field.name])) return null;
  return (
    <div
      data-slot="detail-row"
      className="group/cell grid min-h-7 grid-cols-[112px_minmax(0,1fr)] items-center gap-2"
    >
      <dt className="truncate text-xs font-medium text-text-secondary">
        {label.field(def, field, SURFACE)}
      </dt>
      <dd className="flex min-w-0 items-center text-sm">
        {changed && created !== undefined && typeof createdAt === "string" ? (
          <Tooltip>
            <TooltipTrigger render={<span className="truncate tabular-nums text-text-secondary" />}>
              {format.listDateTime(String(updatedAt))}
            </TooltipTrigger>
            <TooltipContent>
              {label.field(def, created, SURFACE)} {format.fullDateTime(createdAt)}
            </TooltipContent>
          </Tooltip>
        ) : (
          <Cell def={def} field={field} record={record} />
        )}
      </dd>
    </div>
  );
}

export function detailRows(
  layout: RecordLayout,
  record: Row,
): { readonly filled: readonly FieldDef[]; readonly empty: readonly FieldDef[] } {
  const blank = (field: FieldDef) =>
    (field.emptyText === undefined && isEmptyValue(record[field.name])) ||
    (layout.deductions.includes(field) && record[field.name] === 0);
  return {
    filled: layout.details.filter((field) => !blank(field)),
    empty: layout.details.filter(blank),
  };
}

export function Details({
  def,
  layout,
  record,
  fields,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly fields?: readonly FieldDef[];
}): ReactElement | null {
  const { t } = useTranslation();
  const [showEmpty, setShowEmpty] = useState(false);
  const shown = fields === undefined ? layout : { ...layout, details: fields };
  const { filled, empty } = detailRows(shown, record);
  if (fields !== undefined && filled.length === 0) return null;
  return (
    <Section title={t(($) => $.record.details)}>
      <dl data-slot="details" className="flex flex-col">
        {filled.map((field) => (
          <DetailRow key={field.name} def={def} field={field} record={record} />
        ))}
        {showEmpty
          ? empty.map((field) => (
              <DetailRow key={field.name} def={def} field={field} record={record} />
            ))
          : null}
        {fields === undefined ? <StampRow def={def} layout={layout} record={record} /> : null}
      </dl>
      {empty.length <= QUIET_EMPTY ? null : (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showEmpty}
          className="-ms-2 self-start"
          onClick={() => setShowEmpty((open) => !open)}
        >
          {showEmpty
            ? t(($) => $.record.hideEmpty)
            : t(($) => $.record.showEmpty, { count: empty.length })}
        </Button>
      )}
    </Section>
  );
}
