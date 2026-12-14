import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import type { CSSProperties, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Cell, itemFace, useItemFill } from "@/entities/resource";
import { CatalogRowActions } from "@/features/edit-record";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { Badge } from "@/shared/ui/shadcn";
import { cn } from "cn";
import { Section } from "./record-header";

type Row = Readonly<Record<string, unknown>>;

const SURFACE: LabelSurface = "record";
type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

const DEFAULT_COLUMNS = 3;
const NESTED: ReadonlySet<FieldDef["type"]> = new Set(["list", "object", "json", "translatable"]);
const END: ReadonlySet<FieldDef["type"]> = new Set(["money", "number", "integer"]);

function shownColumns(fields: readonly FieldDef[], key: string, named?: readonly string[]) {
  if (named !== undefined)
    return named.flatMap((name) => fields.filter((field) => field.name === name));
  return fields
    .filter((field) => field.name !== key && !NESTED.has(field.type))
    .slice(0, DEFAULT_COLUMNS);
}

export function CatalogSection({
  def,
  resource,
  field,
  record,
  parentId,
}: {
  readonly def: ResourceDef;
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly record: Row;
  readonly parentId: Id;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const { fields: settings } = useSettings();
  const shown = settings?.[def.name]?.[field.name];
  const itemFields = field.items?.fields ?? [];
  const fill = useItemFill(itemFields);
  const key = field.catalog?.key ?? "";
  const keyField = itemFields.find((candidate) => candidate.name === key);
  const values: readonly EnumValue[] = keyField?.enumValues ?? [];
  if (keyField === undefined || values.length === 0) return null;
  const raw: unknown = record[field.name];
  const items = (Array.isArray(raw) ? raw : []).filter(isRecord);
  const columns = shownColumns(itemFields, key, shown?.columns);
  const title = label.field(def, field, SURFACE);
  const head = "text-xs font-medium whitespace-nowrap text-text-secondary";
  const end = (item: FieldDef) => END.has(item.type);
  return (
    <Section title={title} count={items.length}>
      <div className="@container/catalog">
        <div
          data-slot="catalog-table"
          role="table"
          aria-label={title}
          style={
            {
              "--catalog-cols": `minmax(0,auto) repeat(${String(columns.length)},auto) max-content`,
            } as CSSProperties
          }
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-sm @min-[36rem]/catalog:grid-cols-(--catalog-cols) @min-[36rem]/catalog:gap-x-6"
        >
          <div
            role="row"
            className="sticky top-0 z-10 col-span-full grid h-(--table-header-h) grid-cols-subgrid items-center border-b border-border bg-canvas"
          >
            <span role="columnheader" className={cn(head, "text-start")}>
              {keyField.label}
            </span>
            {columns.map((column) => (
              <span
                key={column.name}
                role="columnheader"
                className={cn(
                  head,
                  "hidden @min-[36rem]/catalog:block",
                  end(column) ? "text-end" : "text-start",
                )}
              >
                {label.field(def, column, SURFACE)}
              </span>
            ))}
            <span role="columnheader">
              <span className="sr-only">{t(($) => $.record.catalog.actions)}</span>
            </span>
          </div>
          {values.map((value) => {
            const item = items.find((candidate) => candidate[key] === value);
            const name = label.enumValue(def, keyField, value);
            const description = keyField.enumDescriptions?.[String(value)];
            const summary =
              item === undefined || shown?.item === undefined
                ? undefined
                : itemFace(shown.item, item, 0, fill).secondary;
            return (
              <div
                key={String(value)}
                role="row"
                aria-label={name}
                data-slot="catalog-row"
                data-state={item === undefined ? "off" : "on"}
                className="col-span-full grid grid-cols-subgrid items-center border-b border-border-subtle py-2.5 last:border-b-0"
              >
                <div role="cell" className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-text-strong">{name}</span>
                    {item === undefined ? (
                      <Badge variant="outline">{t(($) => $.record.itemOff)}</Badge>
                    ) : null}
                  </span>
                  {description === undefined ? null : (
                    <span className="max-w-prose text-xs text-pretty text-text-secondary">
                      {description}
                    </span>
                  )}
                  {summary === undefined ? null : (
                    <span className="text-xs text-text-secondary tabular-nums">{summary}</span>
                  )}
                </div>
                {columns.map((column) => (
                  <div
                    key={column.name}
                    role="cell"
                    className={cn(
                      "hidden whitespace-nowrap @min-[36rem]/catalog:block",
                      end(column) && "text-end tabular-nums",
                    )}
                  >
                    {item === undefined ? null : <Cell def={def} field={column} record={item} />}
                  </div>
                ))}
                <div role="cell" className="flex justify-end">
                  <CatalogRowActions
                    resource={resource}
                    field={field}
                    parentId={parentId}
                    value={value}
                    item={item}
                    name={name}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
