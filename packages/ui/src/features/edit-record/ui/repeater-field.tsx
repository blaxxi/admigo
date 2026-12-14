import type { FieldDef } from "@admigo/core";
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
  Delete02Icon,
  DragDropVerticalIcon,
  Link01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { lowerFirst } from "es-toolkit/string";
import { get } from "es-toolkit/compat";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { Controller, useFieldArray, useFormContext, useFormState, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { BrandMarkIcon, holds, shows } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import { inlineLabel, schemaLabel } from "@/shared/i18n";
import { Sortable, SortableItem, SortableItemHandle } from "@/shared/ui/reui";
import { Button, Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/shadcn";
import { fieldSize, isMultiline } from "../model/form-sections";
import { FieldInput } from "./field-input";
import { useFormScope } from "../model/form-scope";
import { evaluateRule } from "@admigo/core";
import {
  editablePart,
  itemOf,
  ItemParts,
  NestedField,
  partLabel,
  readsScope,
  startsItem,
} from "./nested-field";

type Values = Record<string, unknown>;
type Rows = Record<string, Values[]>;

export interface RepeaterFieldProps {
  readonly id: string;
  readonly name?: string;
  readonly field: FieldDef;
  readonly label: string;
  readonly resource?: string;
  readonly compact: boolean;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly onChange: () => void;
}

const NARROW: ReadonlySet<FieldDef["type"]> = new Set([
  "enum",
  "boolean",
  "number",
  "integer",
  "money",
]);
const DATED: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);
const ROW_PARTS: ReadonlySet<FieldDef["type"]> = new Set([
  "string",
  "text",
  "number",
  "integer",
  "money",
  "boolean",
  "date",
  "datetime",
  "email",
  "url",
  "enum",
]);

const TEXT_PARTS: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "email", "url"]);

function fitsRow(parts: readonly FieldDef[]): boolean {
  return parts.every(
    (part) =>
      ROW_PARTS.has(part.type) &&
      !((part.type === "string" || part.type === "text") && isMultiline(part)),
  );
}

function partWidth(part: FieldDef): string {
  if (NARROW.has(part.type)) return "w-32 shrink-0";
  if (DATED.has(part.type)) return part.type === "date" ? "w-44 shrink-0" : "w-60 shrink-0";
  return "min-w-40 flex-1 basis-40";
}

function emptyValue(part: FieldDef): unknown {
  if (part.default !== undefined) return structuredClone(part.default);
  if (part.type === "list") return [];
  if (part.type === "object") return emptyItem(part);
  if (part.type === "enum" && part.required) return part.enumValues?.[0] ?? null;
  return TEXT_PARTS.has(part.type) && !part.nullable ? "" : null;
}

function emptyItem(item: FieldDef): Values {
  return Object.fromEntries(
    (item.fields ?? []).filter(startsItem).map((part) => [part.name, emptyValue(part)]),
  );
}

function useMarks(
  resource: string | undefined,
  field: FieldDef,
): (part: FieldDef) => ((value: string) => ReactNode) | undefined {
  const { marks } = useSettings();
  return (part) => {
    const owned =
      resource === undefined ? undefined : marks[`${resource}.${field.name}.${part.name}`];
    if (owned === undefined) return undefined;
    return (value) => <BrandMarkIcon mark={owned[value]} fallback={Link01Icon} />;
  };
}

function useAnnouncements(rows: readonly { readonly id: string }[]) {
  const { t } = useTranslation();
  const at = (index: number | undefined) => (index === undefined ? 0 : index + 1);
  const positionOf = (key: unknown) => rows.findIndex((row) => row.id === key);
  return {
    screenReaderInstructions: { draggable: t(($) => $.lists.instructions) },
    announcements: {
      onDragStart: ({ active }: { readonly active: { readonly id: unknown } }) =>
        t(($) => $.lists.picked, { index: at(positionOf(active.id)) }),
      onDragOver: ({ over }: { readonly over: { readonly id: unknown } | null }) =>
        over === null ? undefined : t(($) => $.lists.moved, { index: at(positionOf(over.id)) }),
      onDragEnd: ({ over }: { readonly over: { readonly id: unknown } | null }) =>
        over === null ? undefined : t(($) => $.lists.dropped, { index: at(positionOf(over.id)) }),
      onDragCancel: () => t(($) => $.lists.canceled),
    },
  };
}

function summaryOf(item: unknown, parts: readonly FieldDef[]): string | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  return parts
    .filter((part) => part.type === "string" || part.type === "text")
    .map((part): unknown => Reflect.get(item, part.name))
    .find((value): value is string => typeof value === "string" && value.trim() !== "");
}

interface CardProps {
  readonly id: string;
  readonly name: string;
  readonly index: number;
  readonly count: number;
  readonly rowId: string;
  readonly item: FieldDef;
  readonly parts: readonly FieldDef[];
  readonly resource?: string;
  readonly compact: boolean;
  readonly removable: boolean;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly onMove: (from: number, to: number) => void;
  readonly onRemove: (index: number) => void;
  readonly onChange: () => void;
}

function ItemCard({
  id,
  name,
  index,
  count,
  rowId,
  item,
  parts,
  resource,
  compact,
  removable,
  enumLabel,
  onMove,
  onRemove,
  onChange,
}: CardProps): ReactElement {
  const { t } = useTranslation();
  const path = `${name}.${String(index)}`;
  const value: unknown = useWatch({ name: path });
  const { errors } = useFormState({ name: path });
  const failing = get(errors, path) !== undefined;
  const [open, setOpen] = useState(true);
  const [flagged, setFlagged] = useState(failing);
  if (flagged !== failing) {
    setFlagged(failing);
    if (failing) setOpen(true);
  }
  const noun = lowerFirst(item.label);
  const title = `${item.label} ${String(index + 1)}`;
  const summary = summaryOf(value, parts);
  const control = cn("shrink-0 text-icon", compact ? "size-(--control-h)" : "size-(--field-h)");
  return (
    <SortableItem
      value={rowId}
      role="listitem"
      tabIndex={-1}
      data-slot="repeater-item"
      data-invalid={failing || undefined}
      render={<li />}
      className="min-w-0 rounded-lg border border-border bg-background data-invalid:border-destructive-border"
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <div
          data-slot="repeater-item-head"
          className="flex min-w-0 items-center gap-1 ps-2.5 pe-1.5 py-1"
        >
          <SortableItemHandle
            render={
              <button
                type="button"
                aria-label={t(($) => $.lists.move, { field: noun, index: index + 1 })}
              />
            }
            className="flex h-7 w-5 shrink-0 items-center justify-center rounded-sm text-icon outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
          >
            <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={1.5} className="size-4" />
          </SortableItemHandle>
          <CollapsibleTrigger className="group/item flex h-7 min-w-0 flex-1 items-center gap-2 rounded-sm px-1 text-start outline-none focus-visible:focus-ring">
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={1.5}
              className="size-3.5 shrink-0 text-icon transition-transform duration-fast group-data-panel-open/item:rotate-90 motion-reduce:transition-none"
            />
            <span className="shrink-0 text-xs font-medium text-text-strong">{title}</span>
            {summary === undefined ? null : (
              <>
                {" "}
                <span className="min-w-0 truncate text-xs text-text-secondary">{summary}</span>
              </>
            )}
          </CollapsibleTrigger>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === 0}
            aria-label={t(($) => $.lists.moveUp, { item: noun, index: index + 1 })}
            className={control}
            onClick={() => onMove(index, index - 1)}
          >
            <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === count - 1}
            aria-label={t(($) => $.lists.moveDown, { item: noun, index: index + 1 })}
            className={control}
            onClick={() => onMove(index, index + 1)}
          >
            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={!removable}
            aria-label={t(($) => $.lists.remove, { field: noun, index: index + 1 })}
            className={cn(
              control,
              "transition-colors duration-instant hover:text-destructive-foreground",
            )}
            onClick={() => onRemove(index)}
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
          </Button>
        </div>
        <CollapsibleContent
          data-slot="repeater-item-body"
          className="flex min-w-0 flex-col gap-4 border-t border-border px-3 pt-3 pb-4"
        >
          <ItemParts
            path={path}
            parts={parts}
            render={(part) => (
              <NestedField
                key={part.name}
                id={`${id}-${String(index)}-${part.name}`}
                name={`${path}.${part.name}`}
                field={part}
                label={partLabel(part)}
                resource={resource}
                compact={compact}
                className={!compact && fieldSize(part) === "short" ? "max-w-60" : undefined}
                enumLabel={enumLabel}
                onChange={onChange}
              />
            )}
          />
        </CollapsibleContent>
      </Collapsible>
    </SortableItem>
  );
}

function RepeaterHead({
  parts,
  compact,
}: {
  readonly parts: readonly FieldDef[];
  readonly compact: boolean;
}): ReactElement {
  return (
    <div
      aria-hidden
      data-slot="repeater-head"
      className="flex min-w-0 items-end gap-1.5 @max-xl/repeater:hidden"
    >
      <span className="w-5 shrink-0" />
      <div className="flex min-w-0 flex-1 gap-1.5">
        {parts.map((part) => (
          <span
            key={part.name}
            className={cn("truncate text-xs text-text-secondary", partWidth(part))}
          >
            {schemaLabel(part.label)}
          </span>
        ))}
      </div>
      <span className={cn("shrink-0", compact ? "w-(--control-h)" : "w-(--field-h)")} />
    </div>
  );
}

interface PartCellProps {
  readonly id: string;
  readonly name: string;
  readonly index: number;
  readonly part: FieldDef;
  readonly labeled: boolean;
  readonly label: string;
  readonly compact: boolean;
  readonly mark: ((value: string) => ReactNode) | undefined;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly onChange: () => void;
}

function PartCell({
  id,
  name,
  index,
  part,
  labeled,
  label,
  compact,
  mark,
  enumLabel,
  onChange,
}: PartCellProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { control } = useFormContext<Rows>();
  const scope = useFormScope();
  return (
    <Controller
      control={control}
      name={`${name}.${String(index)}.${part.name}`}
      render={({ field: input, fieldState }) => {
        const partId = `${id}-${String(index)}-${part.name}`;
        const error = fieldState.error?.message;
        return (
          <div className={cn("flex min-w-0 flex-col gap-1", partWidth(part))}>
            {labeled ? (
              <span
                aria-hidden
                className="hidden truncate text-xs text-text-secondary @max-xl/repeater:block"
              >
                {schemaLabel(part.label)}
              </span>
            ) : null}
            <label htmlFor={partId} className="sr-only">
              {t(($) => $.lists.part, {
                field: label,
                index: index + 1,
                part: inlineLabel(schemaLabel(part.label), i18n.language),
              })}
            </label>
            <FieldInput
              id={partId}
              field={part}
              value={input.value}
              compact={compact}
              invalid={fieldState.invalid}
              describedBy={error === undefined ? undefined : `${partId}-error`}
              choice="select"
              markOf={mark}
              values={readsScope(part) ? scope : undefined}
              enumLabel={(option) => enumLabel(part, option)}
              onChange={(next) => {
                input.onChange(next);
                onChange();
              }}
              onBlur={input.onBlur}
            />
            {error === undefined ? null : (
              <p id={`${partId}-error`} className="text-xs text-destructive-foreground">
                {error}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}

interface ItemRowProps {
  readonly id: string;
  readonly name: string;
  readonly index: number;
  readonly rowId: string;
  readonly parts: readonly FieldDef[];
  readonly row: ReturnType<typeof itemOf>;
  readonly label: string;
  readonly compact: boolean;
  readonly removable: boolean;
  readonly markOf: (part: FieldDef) => ((value: string) => ReactNode) | undefined;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly onRemove: (index: number) => void;
  readonly onChange: () => void;
}

function ItemRow({
  id,
  name,
  index,
  rowId,
  parts,
  row,
  label,
  compact,
  removable,
  markOf,
  enumLabel,
  onRemove,
  onChange,
}: ItemRowProps): ReactElement {
  const { t } = useTranslation();
  const inline = lowerFirst(label);
  return (
    <SortableItem
      value={rowId}
      role="listitem"
      tabIndex={-1}
      data-slot="repeater-item"
      render={<li />}
      className="flex min-w-0 items-start gap-1.5 rounded-md bg-background"
    >
      <SortableItemHandle
        render={
          <button
            type="button"
            aria-label={t(($) => $.lists.move, { field: inline, index: index + 1 })}
          />
        }
        className={cn(
          "flex shrink-0 items-center justify-center rounded-sm text-icon outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring",
          compact ? "h-(--control-h) w-5" : "h-(--field-h) w-5",
        )}
      >
        <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={1.5} className="size-4" />
      </SortableItemHandle>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {parts.map((part) => {
          if (!shows(part, row))
            return <span key={part.name} aria-hidden className={partWidth(part)} />;
          const input = (
            <PartCell
              key={part.name}
              id={id}
              name={name}
              index={index}
              part={part}
              labeled={parts.length >= 2}
              label={label}
              compact={compact}
              mark={markOf(part)}
              enumLabel={enumLabel}
              onChange={onChange}
            />
          );
          return holds(part.disabledWhen, row) ? (
            <fieldset key={part.name} disabled data-slot="field-disabled" className="contents">
              {input}
            </fieldset>
          ) : (
            input
          );
        })}
      </div>
      <Button
        type="button"
        variant="ghost"
        size={compact ? "icon-sm" : "icon"}
        disabled={!removable}
        aria-label={t(($) => $.lists.remove, { field: inline, index: index + 1 })}
        onClick={() => onRemove(index)}
        className="shrink-0 text-icon transition-colors duration-instant hover:text-destructive-foreground"
      >
        <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
      </Button>
    </SortableItem>
  );
}

export function RepeaterField({
  id,
  name: path,
  field,
  label,
  resource,
  compact,
  enumLabel,
  onChange,
}: RepeaterFieldProps): ReactElement {
  const { t } = useTranslation();
  const name = path ?? field.name;
  const { control } = useFormContext<Rows>();
  const { fields: rows, append, remove, move } = useFieldArray({ control, name });
  const accessibility = useAnnouncements(rows);
  const markOf = useMarks(resource, field);
  const item = field.items;
  const parts = (item?.fields ?? []).filter(editablePart);
  const cards = !fitsRow(parts);
  const max = field.constraints?.maxItems;
  const min = field.constraints?.minItems ?? 0;
  const current: unknown = useWatch({ control, name });
  const removable = (index: number) => {
    const rule = field.removableWhen;
    const row: unknown = Array.isArray(current) ? current[index] : undefined;
    return (
      rows.length > min &&
      (rule === undefined ||
        (typeof row === "object" && row !== null && evaluateRule(rule, { ...row })))
    );
  };
  const canAdd = item !== undefined && (max === undefined || rows.length < max);
  const moved = (from: number, to: number) => {
    move(from, to);
    onChange();
  };
  const removed = (index: number) => {
    remove(index);
    onChange();
  };
  return (
    <div
      data-repeater={name}
      data-layout={cards ? "cards" : "rows"}
      className="@container/repeater flex min-w-0 flex-col gap-1.5"
    >
      {cards || rows.length === 0 || parts.length < 2 ? null : (
        <RepeaterHead parts={parts} compact={compact} />
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-text-secondary">{t(($) => $.lists.none)}</p>
      ) : (
        <Sortable
          value={rows}
          getItemValue={(row) => row.id}
          strategy="vertical"
          onValueChange={() => undefined}
          onMove={({ activeIndex, overIndex }) => moved(activeIndex, overIndex)}
          accessibility={accessibility}
          render={<ol aria-labelledby={id} className="flex flex-col gap-1.5" />}
        >
          {rows.map((row, index) =>
            cards && item !== undefined ? (
              <ItemCard
                key={row.id}
                id={id}
                name={name}
                index={index}
                count={rows.length}
                rowId={row.id}
                item={item}
                parts={parts}
                resource={resource}
                compact={compact}
                removable={removable(index)}
                enumLabel={enumLabel}
                onMove={moved}
                onRemove={removed}
                onChange={onChange}
              />
            ) : (
              <ItemRow
                key={row.id}
                id={id}
                name={name}
                index={index}
                rowId={row.id}
                parts={parts}
                row={itemOf(Array.isArray(current) ? current[index] : undefined)}
                label={label}
                compact={compact}
                removable={removable(index)}
                markOf={markOf}
                enumLabel={enumLabel}
                onRemove={removed}
                onChange={onChange}
              />
            ),
          )}
        </Sortable>
      )}
      {canAdd ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ms-2 self-start text-text-secondary"
          onClick={() => {
            append(emptyItem(item));
            onChange();
          }}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={1.5} />
          {t(($) => $.lists.add, { item: lowerFirst(item.label) })}
        </Button>
      ) : null}
    </div>
  );
}
