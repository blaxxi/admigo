import { isId, isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, OperationDef } from "@admigo/core";
import { Delete02Icon, Edit02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createContext, use, useState } from "react";
import type { ReactElement } from "react";
import { itemFace, ListItem, useItemFill, useListSummaries } from "@/entities/resource";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { FallbackImage } from "@/shared/ui/media";
import { useLabel } from "@/shared/i18n";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Switch,
} from "@/shared/ui/shadcn";
import { itemTarget, pathParams, placedFor } from "../model/item-target";
import type { ItemKind } from "../model/item-target";
import { opensDialog } from "../model/placement";
import { useActionLauncher } from "./action-launcher";

type Row = Readonly<Record<string, unknown>>;
type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

export type ItemLinker = (operationId: string, item: string) => void;

const ItemLink = createContext<ItemLinker | undefined>(undefined);

export const ItemLinkProvider = ItemLink.Provider;

export interface CatalogWords {
  readonly label: string;
  readonly title: string;
  readonly submit: string;
  readonly success: string;
  readonly body?: string;
}

export function useCatalogWords(
  resource: AdminResource,
  field: FieldDef | undefined,
): (row: Row, present: boolean) => CatalogWords {
  const { t } = useTranslation();
  const label = useLabel();
  const fill = useItemFill(field?.items?.fields);
  const key = field?.itemOperations?.key ?? field?.catalog?.key ?? "id";
  const keyField = field?.items?.fields?.find((candidate) => candidate.name === key);
  return (row, present) => {
    const value = row[key];
    const name =
      keyField !== undefined && (typeof value === "string" || typeof value === "number")
        ? label.enumValue(resource.def, keyField, value)
        : String(value ?? "");
    const description = keyField?.enumDescriptions?.[String(value)];
    const values = { ...row, name, ...(description === undefined ? {} : { description }) };
    const worded = (text: string | undefined) =>
      text === undefined ? undefined : (fill(text, values) ?? text);
    const copy = field?.itemOperations;
    const title = worded(present ? copy?.titles?.update : copy?.titles?.create);
    const body = worded(copy?.description);
    const base = present
      ? {
          label: t(($) => $.record.catalog.edit),
          title: t(($) => $.record.catalog.editTitle, { name }),
          submit: t(($) => $.record.catalog.save),
          success: t(($) => $.record.catalog.saved),
        }
      : {
          label: t(($) => $.record.catalog.enable),
          title: t(($) => $.record.catalog.enableTitle, { name }),
          submit: t(($) => $.record.catalog.enable),
          success: t(($) => $.record.catalog.enabled, { name }),
        };
    return {
      ...base,
      ...(title === undefined ? {} : { title }),
      ...(body === undefined ? {} : { body }),
    };
  };
}

function keyField(field: FieldDef, create: OperationDef | undefined): FieldDef | undefined {
  const key = field.itemOperations?.key ?? "id";
  const own = field.items?.fields?.find((candidate) => candidate.name === key);
  if (own?.enumValues !== undefined) return own;
  const params = create === undefined ? [] : pathParams(create);
  const last = params.length > 1 ? params.at(-1) : undefined;
  const param = create?.params.find(
    (candidate) => candidate.in === "path" && candidate.name === last,
  );
  return param?.field.enumValues === undefined ? undefined : param.field;
}

function keyedBy(create: OperationDef): boolean {
  return pathParams(create).length > 1;
}

function itemWith(items: unknown, key: string, value: EnumValue): Row | undefined {
  const list: readonly unknown[] = Array.isArray(items) ? items : [];
  return list.find(
    (item): item is Row =>
      isRecord(item) && item[key] !== undefined && String(item[key]) === String(value),
  );
}

function useItemOperation(field: FieldDef, kind: ItemKind): OperationDef | undefined {
  const admin = useAdmin();
  const id = field.itemOperations?.[kind];
  return id === undefined ? undefined : admin.config.operations.find((own) => own.id === id);
}

export function useToggleChoices(field: FieldDef | undefined): readonly EnumValue[] | undefined {
  const admin = useAdmin();
  const operations = field?.itemOperations;
  if (operations?.toggle !== true || field === undefined) return undefined;
  const create = admin.config.operations.find((own) => own.id === operations.create);
  return keyField(field, create)?.enumValues;
}

export function EmbeddedItemActions({
  resource,
  field,
  parentId,
  item,
  labeled = false,
  onRemoved,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly parentId: Id;
  readonly item: Row;
  readonly labeled?: boolean;
  readonly onRemoved?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const launcher = useActionLauncher(resource);
  const link = use(ItemLink);
  const update = useItemOperation(field, "update");
  const remove = useItemOperation(field, "delete");
  const key = field.itemOperations?.key ?? "id";
  if (update === undefined && remove === undefined) return null;
  const own = item[key];
  const edit = t(($) => $.record.edit);
  const drop = t(($) => $.record.delete);
  return (
    <span data-slot="item-actions" className="ms-auto flex shrink-0 items-center gap-0.5">
      {update === undefined ? null : (
        <Button
          variant="ghost"
          size={labeled ? "sm" : "icon-sm"}
          aria-label={labeled ? undefined : edit}
          aria-haspopup={
            (link !== undefined && isId(own)) || opensDialog(placedFor(update, "update", edit))
              ? "dialog"
              : undefined
          }
          onClick={() =>
            link !== undefined && isId(own)
              ? link(update.id, String(own))
              : launcher.launch(
                  placedFor(update, "update", edit),
                  itemTarget(update, parentId, item, key),
                )
          }
        >
          <HugeiconsIcon icon={Edit02Icon} strokeWidth={1.5} />
          {labeled ? edit : null}
        </Button>
      )}
      {remove === undefined ? null : (
        <Button
          variant="ghost"
          size={labeled ? "sm" : "icon-sm"}
          aria-label={labeled ? undefined : drop}
          aria-haspopup={
            opensDialog(
              placedFor(remove, "delete", drop, field.itemOperations?.confirmDelete !== false),
            )
              ? "dialog"
              : undefined
          }
          onClick={() =>
            launcher.launch(
              placedFor(remove, "delete", drop, field.itemOperations?.confirmDelete !== false),
              itemTarget(remove, parentId, item, key),
              onRemoved,
            )
          }
        >
          <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
          {labeled ? drop : null}
        </Button>
      )}
      {launcher.dialog}
    </span>
  );
}

const NOT_FOUND = "404";

function goneAsDone(operation: OperationDef, message: string): OperationDef {
  return {
    ...operation,
    errors: { [NOT_FOUND]: { message, success: true }, ...operation.errors },
  };
}

export function CatalogRowActions({
  resource,
  field,
  parentId,
  value,
  item,
  name,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly parentId: Id;
  readonly value: EnumValue;
  readonly item: Row | undefined;
  readonly name: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const launcher = useActionLauncher(resource);
  const link = use(ItemLink);
  const words = useCatalogWords(resource, field);
  const update = useItemOperation(field, "update");
  const remove = useItemOperation(field, "delete");
  const key = field.itemOperations?.key ?? field.catalog?.key ?? "id";
  const row = item ?? { [key]: value };
  const fill = useItemFill(field.items?.fields);
  const worded = (text: string | undefined): string | undefined =>
    text === undefined ? undefined : (fill(text, { ...row, name }) ?? text);
  const asked = remove?.confirm;
  const edit = update === undefined ? undefined : words(row, item !== undefined);
  const disable = t(($) => $.record.catalog.disable);
  return (
    <span data-slot="catalog-actions" className="flex shrink-0 items-center justify-end gap-1.5">
      {update === undefined || edit === undefined ? null : (
        <Button
          variant="outline"
          size="sm"
          aria-label={`${edit.label} ${name}`}
          aria-haspopup={
            link !== undefined || opensDialog(placedFor(update, "update", edit.label, false, edit))
              ? "dialog"
              : undefined
          }
          onClick={() =>
            link === undefined
              ? launcher.launch(
                  placedFor(update, "update", edit.label, false, edit),
                  itemTarget(update, parentId, row, key),
                )
              : link(update.id, String(value))
          }
        >
          {edit.label}
        </Button>
      )}
      {remove === undefined || item === undefined ? null : (
        <Button
          variant="destructive"
          size="sm"
          aria-label={`${disable} ${name}`}
          aria-haspopup="dialog"
          onClick={() =>
            launcher.launch(
              placedFor(
                goneAsDone(
                  remove,
                  t(($) => $.record.catalog.alreadyOff),
                ),
                "delete",
                disable,
                true,
                {
                  title: worded(asked?.title) ?? t(($) => $.record.catalog.disableTitle, { name }),
                  submit: worded(asked?.submit) ?? disable,
                  success: t(($) => $.record.catalog.disabled, { name }),
                  ...(asked?.body === undefined ? {} : { body: worded(asked.body) ?? asked.body }),
                },
              ),
              itemTarget(remove, parentId, row, key),
            )
          }
        >
          {disable}
        </Button>
      )}
      {launcher.dialog}
    </span>
  );
}

export function useAddItemText(): (field: FieldDef) => string {
  const { t } = useTranslation();
  const label = useLabel();
  return (field) => {
    const item = label.item(field);
    return item === undefined
      ? t(($) => $.record.addItemPlain)
      : t(($) => $.record.addItem, { item });
  };
}

export function EmbeddedItemAdd({
  resource,
  field,
  parentId,
  items,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly parentId: Id;
  readonly items?: unknown;
}): ReactElement | null {
  const label = useLabel();
  const addText = useAddItemText();
  const launcher = useActionLauncher(resource);
  const create = useItemOperation(field, "create");
  if (create === undefined) return null;
  const text = addText(field);
  const icon = <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />;
  if (keyedBy(create)) {
    const own = keyField(field, create);
    const key = field.itemOperations?.key ?? "id";
    const missing = (own?.enumValues ?? []).filter(
      (value) => itemWith(items, key, value) === undefined,
    );
    if (own === undefined || missing.length === 0) return null;
    return (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
            {icon}
            {text}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {missing.map((value) => (
              <DropdownMenuItem
                key={String(value)}
                onClick={() =>
                  launcher.launch(
                    placedFor(create, "create", text),
                    itemTarget(create, parentId, { [key]: value }, key),
                  )
                }
              >
                {label.enumValue(resource.def, own, value)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {launcher.dialog}
      </>
    );
  }
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        aria-haspopup={opensDialog(placedFor(create, "create", text)) ? "dialog" : undefined}
        onClick={() =>
          launcher.launch(placedFor(create, "create", text), {
            kind: "record",
            id: parentId,
          })
        }
      >
        {icon}
        {text}
      </Button>
      {launcher.dialog}
    </>
  );
}

export function EmbeddedItemToggles({
  resource,
  field,
  parentId,
  items: value,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly parentId: Id;
  readonly items: unknown;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const { fields } = useSettings();
  const launcher = useActionLauncher(resource);
  const create = useItemOperation(field, "create");
  const remove = useItemOperation(field, "delete");
  const key = field.itemOperations?.key ?? "id";
  const face = fields?.[resource.def.name]?.[field.name]?.item;
  const fill = useItemFill(field.items?.fields);
  const rest =
    field.items?.fields === undefined
      ? field
      : {
          ...field,
          items: {
            ...field.items,
            fields: field.items.fields.filter((candidate) => candidate.name !== key),
          },
        };
  const summaries = useListSummaries(rest, value);
  const own = keyField(field, create);
  if (own?.enumValues === undefined) return null;
  const raw: readonly unknown[] = Array.isArray(value) ? value : [];
  const title = label.field(resource.def, field);
  const off = t(($) => $.record.itemOff);
  const turn = (choice: EnumValue, on: boolean) => {
    const target = itemWith(raw, key, choice) ?? { [key]: choice };
    const operation = on ? create : remove;
    if (operation === undefined) return;
    const item = { item: label.enumValue(resource.def, own, choice) };
    launcher.launch(
      placedFor(
        operation,
        on ? "create" : "delete",
        on ? t(($) => $.record.turnOn, item) : t(($) => $.record.turnOff, item),
        field.itemOperations?.confirmDelete !== false,
        { success: on ? t(($) => $.record.turnedOn, item) : t(($) => $.record.turnedOff, item) },
      ),
      itemTarget(operation, parentId, target, key),
    );
  };
  return (
    <>
      <ul aria-label={title} data-slot="item-toggles" className="flex flex-col">
        {own.enumValues.map((choice) => {
          const item = itemWith(raw, key, choice);
          const index = item === undefined ? -1 : raw.indexOf(item);
          const summary = summaries.find((entry) => entry.key === index)?.summary;
          const name = label.enumValue(resource.def, own, choice);
          const writable = item === undefined ? create !== undefined : remove !== undefined;
          return (
            <li
              key={String(choice)}
              data-on={item === undefined ? undefined : ""}
              className="flex min-h-9 items-center gap-3 border-b border-border-subtle py-1 text-sm last:border-b-0"
            >
              <Switch
                size="sm"
                aria-label={name}
                checked={item !== undefined}
                disabled={launcher.running || !writable}
                onCheckedChange={(on) => turn(choice, on)}
              />
              <span className="w-36 shrink-0 truncate font-medium text-text-strong">{name}</span>
              {item === undefined ? (
                <span className="text-text-tertiary">{off}</span>
              ) : face !== undefined ? (
                <ItemFace face={itemFace(face, item, index, fill)} />
              ) : summary === undefined ? null : (
                <ListItem def={resource.def} field={rest} summary={summary} detailed />
              )}
            </li>
          );
        })}
      </ul>
      {launcher.dialog}
    </>
  );
}

function ItemFace({ face }: { readonly face: ReturnType<typeof itemFace> }): ReactElement {
  return (
    <span data-slot="item-face" className="flex min-w-0 items-center gap-2.5 py-0.5">
      {face.image === undefined ? null : (
        <FallbackImage
          src={face.image}
          alt=""
          loading="lazy"
          className="size-8 shrink-0 rounded-sm bg-fill-subtle object-contain"
        />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-text-strong tabular-nums">
          {face.title ?? face.marker}
        </span>
        {face.secondary === undefined ? null : (
          <span className="truncate text-xs text-text-secondary">{face.secondary}</span>
        )}
      </span>
    </span>
  );
}

export function EmbeddedItemList({
  resource,
  field,
  record,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly record: Row;
}): ReactElement | null {
  const label = useLabel();
  const { fields } = useSettings();
  const face = fields?.[resource.def.name]?.[field.name]?.item;
  const fill = useItemFill(field.items?.fields);
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const value = record[field.name];
  const items = useListSummaries(field, value);
  const raw: readonly unknown[] = Array.isArray(value) ? value : [];
  const parentId = record[resource.def.idField];
  const shown = items.filter(({ key }) => !removed.has(key));
  if (shown.length === 0 || !isId(parentId)) return null;
  const title = label.field(resource.def, field);
  return (
    <section data-slot="action-items" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-text-secondary">{title}</h3>
      <ul aria-label={title} className="flex flex-col rounded-md border border-border">
        {shown.map(({ key, summary }) => {
          const item = raw[key];
          return (
            <li
              key={key}
              className="flex min-h-9 items-center gap-2 border-b border-border-subtle px-2.5 py-1 text-sm last:border-b-0"
            >
              {face !== undefined && isRecord(item) ? (
                <ItemFace face={itemFace(face, item, key, fill)} />
              ) : (
                <ListItem def={resource.def} field={field} summary={summary} detailed />
              )}
              {isRecord(item) ? (
                <EmbeddedItemActions
                  resource={resource}
                  field={field}
                  parentId={parentId}
                  item={item}
                  labeled
                  onRemoved={() => setRemoved((before) => new Set([...before, key]))}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
