import type { FieldDef, ResourceDef } from "@admigo/core";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useState } from "react";
import type { FormEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useCreateFailure, useCreateRecord, useDeleteLauncher } from "@/features/edit-record";
import { Cell, useRecordFace } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import {
  Button,
  FieldError,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  Skeleton,
} from "@/shared/ui/shadcn";
import { useQuickEdit } from "../model/use-quick-edit";
import type { QuickEdit } from "../model/use-quick-edit";
import { useViewContext, useViewRows } from "../model/use-view";
import type { ResourceViewProps, Row, ViewContext } from "../model/use-view";
import { QuickField } from "./quick-field";
import { MoreRows, ViewFrame } from "./view-frame";

export type LookupViewProps = ResourceViewProps;

const SKELETON_ROWS = 12;
const GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] content-start gap-x-3 gap-y-1 pb-(--gutter)";

function LookupSkeleton(): ReactElement {
  return (
    <div className={`${GRID} px-(--gutter) pt-3`}>
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <Skeleton key={index} className="h-9 rounded-md" />
      ))}
    </div>
  );
}

function starter(def: ResourceDef, title: FieldDef, text: string): Row {
  const required = def.fields.filter(
    (field) => field.required && !field.readOnly && field !== title && field.name !== def.idField,
  );
  return Object.fromEntries([
    [title.name, title.type === "translatable" ? { [title.locales?.[0] ?? "en"]: text } : text],
    ...required.flatMap((field) => {
      const value = field.default ?? field.enumValues?.[0];
      return value === undefined ? [] : [[field.name, value]];
    }),
  ]);
}

function AddRow({ view }: { readonly view: ViewContext }): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const create = useCreateRecord(view.resource);
  const refused = useCreateFailure(view.def);
  const errorId = useId();
  const [text, setText] = useState("");
  const { def, shape } = view;
  const title = shape.title;
  if (!def.operations.create || title === undefined) return null;
  const item = label.resourceOneInline(def);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (value === "") return;
    const data = starter(def, title, value);
    refused.clear();
    create.mutate(
      { data },
      { onSuccess: () => setText(""), onError: (error) => refused.report(error, data) },
    );
  };
  return (
    <>
      <form
        onSubmit={submit}
        data-slot="lookup-add"
        className="flex h-(--filter-row-h) shrink-0 items-center gap-2 px-(--gutter) pt-3"
      >
        <Input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            refused.clear();
          }}
          aria-invalid={refused.invalid(title.name) || undefined}
          aria-describedby={refused.failure === undefined ? undefined : errorId}
          placeholder={
            item === undefined
              ? t(($) => $.views.lookup.placeholderPlain)
              : t(($) => $.views.lookup.placeholder, { item })
          }
          aria-label={
            item === undefined
              ? t(($) => $.views.lookup.placeholderPlain)
              : t(($) => $.views.lookup.placeholder, { item })
          }
          disabled={create.isPending}
          className="max-w-xs"
        />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={text.trim() === "" || create.isPending}
        >
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />
          {item === undefined
            ? t(($) => $.views.lookup.addPlain)
            : t(($) => $.views.lookup.add, { item })}
        </Button>
      </form>
      {refused.failure === undefined ? null : (
        <FieldError id={errorId} className="px-(--gutter) pt-1 text-xs">
          {refused.failure.message}
        </FieldError>
      )}
    </>
  );
}

function LookupRow({
  view,
  row,
  extra,
  edit,
  onDelete,
}: {
  readonly view: ViewContext;
  readonly row: Row;
  readonly extra: readonly FieldDef[];
  readonly edit: QuickEdit;
  readonly onDelete: ((title: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const face = useRecordFace();
  const { def, shape } = view;
  const title = face(def, row).title ?? t(($) => $.views.untitled);
  return (
    <Item
      variant="outline"
      size="xs"
      role="listitem"
      data-slot="lookup-row"
      aria-busy={edit.busy(row)}
      className="group/row h-9 min-w-0 flex-nowrap rounded-md border-border-subtle bg-background py-0 ps-2 pe-1 transition-colors duration-fast hover:border-border"
    >
      {extra.length === 0 ? null : (
        <ItemMedia className="gap-1">
          {extra.map((field) => (
            <QuickField
              key={field.name}
              def={def}
              field={field}
              row={row}
              edit={edit}
              className="shrink-0"
            >
              <Cell def={def} field={field} record={row} />
            </QuickField>
          ))}
        </ItemMedia>
      )}
      <ItemContent className="min-w-0">
        {shape.title === undefined ? (
          <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
        ) : (
          <QuickField def={def} field={shape.title} row={row} edit={edit} className="flex-1">
            <span className="truncate text-sm text-text-strong">{title}</span>
          </QuickField>
        )}
      </ItemContent>
      {onDelete === undefined ? null : (
        <ItemActions>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t(($) => $.views.lookup.delete, { title })}
            onClick={() => onDelete(title)}
            className="shrink-0 opacity-0 transition-opacity duration-fast group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100"
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
          </Button>
        </ItemActions>
      )}
    </Item>
  );
}

function LookupBody({ view }: { readonly view: ViewContext }): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const rows = useViewRows(view.resource, view.query);
  const edit = useQuickEdit(view.resource);
  const deleting = useDeleteLauncher(view.resource);
  const { def, shape } = view;
  const extra = shape.content.filter(
    (field) => field !== shape.title && field.type !== "relation" && field.name !== def.idField,
  );
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={t(($) => $.views.lookup.label, { resource: label.resource(def) })}
      slot="lookup-view"
      skeleton={<LookupSkeleton />}
      allowEmpty
    >
      <AddRow view={view} />
      <div className="mx-(--gutter) min-h-0 flex-1 overflow-y-auto pt-3 [scrollbar-width:thin]">
        <div role="list" className={GRID}>
          {rows.rows.map((raw) => {
            const row = edit.shown(raw);
            const id = view.idOf(row);
            return (
              <LookupRow
                key={id}
                view={view}
                row={row}
                extra={extra}
                edit={edit}
                onDelete={
                  def.operations.delete
                    ? (title) => deleting.askRecord(id, title, () => undefined)
                    : undefined
                }
              />
            );
          })}
        </div>
        <MoreRows rows={rows} />
      </div>
      {deleting.dialog}
    </ViewFrame>
  );
}

export function LookupView(props: LookupViewProps): ReactElement | null {
  const view = useViewContext(props);
  if (view === undefined) return null;
  return <LookupBody key={view.def.name} view={view} />;
}
