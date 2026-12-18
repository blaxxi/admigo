import type { FieldDef, Query } from "@admigo/core";
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useCallback, useMemo, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { editableFields, fieldSize, ResourceForm, useDeleteLauncher } from "@/features/edit-record";
import { optionsQuery, recordId, useRecordFace, usePermissions } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import type { ScopeSetting } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useElementWidth, useStoredJson, writeStoredJson } from "@/shared/lib";
import { Tabs } from "@/shared/ui/blocks";
import { Button, Skeleton } from "@/shared/ui/shadcn";
import { useViewContext, useViewRows } from "../model/use-view";
import type { ResourceViewProps, Row, ViewContext } from "../model/use-view";
import { MoreRows, ViewFrame } from "./view-frame";

type ScopeValue = string | number | boolean;

export interface SettingsViewProps extends ResourceViewProps {
  readonly scope?: ScopeSetting;
  readonly fields?: readonly string[];
  readonly scopeValue?: ScopeValue;
  readonly onScopeChange?: (value: ScopeValue) => void;
  readonly tabs?: boolean;
}

interface Control {
  readonly value?: ScopeValue;
  readonly onChange?: (value: ScopeValue) => void;
  readonly tabs: boolean;
}

interface ScopeOption {
  readonly key: string;
  readonly value: ScopeValue;
  readonly label: string;
}

const ROWS_PER_PAGE = 100;
const SKELETON_ROWS = 3;
const SCOPE_KEY = "admigo:scope:";
const CARD = "rounded-lg border border-border bg-background p-3";
const ROW = "grid items-end gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]";
const CELLS = "col-span-full grid grid-cols-subgrid items-center";
const AFTER_HEADING = "col-[2/-1]";
const REM = 16;
const GAP_REM = 1;
const CARD_INSET_REM = 1.6;
const HEADING = { min: 8, track: "minmax(8rem,14rem)" } as const;
const ACTIONS = { min: 9, track: "max-content" } as const;
const SWITCH = { min: 3, track: "max-content" } as const;
const TRACKS: Readonly<Record<ReturnType<typeof fieldSize>, { min: number; share: number }>> = {
  short: { min: 6, share: 1 },
  medium: { min: 9, share: 2 },
  wide: { min: 10, share: 3 },
  full: { min: 10, share: 3 },
  entries: { min: 12, share: 4 },
};

interface Columns {
  readonly template: string;
  readonly minWidth: number;
}

function trackOf(field: FieldDef): { readonly min: number; readonly track: string } {
  if (field.type === "boolean") return SWITCH;
  const { min, share } = TRACKS[fieldSize(field)];
  return { min, track: `minmax(${min}rem,${share}fr)` };
}

function columnsOf(fields: readonly FieldDef[], heading: boolean): Columns {
  const tracks = [...(heading ? [HEADING] : []), ...fields.map(trackOf), ACTIONS];
  const rem =
    tracks.reduce((sum, track) => sum + track.min, 0) +
    (tracks.length - 1) * GAP_REM +
    CARD_INSET_REM;
  return { template: tracks.map((track) => track.track).join(" "), minWidth: rem * REM };
}

function storedKey(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function useScopeOptions(view: ViewContext, field: FieldDef | undefined): readonly ScopeOption[] {
  const label = useLabel();
  const face = useRecordFace();
  const target =
    field?.relation !== undefined && "resource" in field.relation
      ? view.find(field.relation.resource)
      : undefined;
  const related = useQuery({
    ...(target === undefined ? optionsQuery(view.resource) : optionsQuery(target)),
    enabled: target !== undefined,
  });
  return useMemo(() => {
    if (field === undefined) return [];
    if (target !== undefined) {
      return (related.data?.items ?? []).flatMap((row) => {
        const id = recordId(target.def, row);
        if (id === undefined) return [];
        return [{ key: String(id), value: id, label: face(target.def, row).title ?? String(id) }];
      });
    }
    return (field.enumValues ?? []).map((value) => ({
      key: String(value),
      value,
      label: label.enumValue(view.def, field, value),
    }));
  }, [field, target, related.data, face, label, view.def]);
}

function useScope(
  resource: string,
  options: readonly ScopeOption[],
  preferred: ScopeValue | undefined,
  control: Control,
): readonly [ScopeOption | undefined, (key: string) => void] {
  const key = `${SCOPE_KEY}${resource}`;
  const stored = useStoredJson(key, storedKey);
  const owned = control.value;
  const { onChange } = control;
  const current =
    owned === undefined
      ? (options.find((option) => option.key === stored) ??
        options.find((option) => preferred !== undefined && option.key === String(preferred)) ??
        options[0])
      : (options.find((option) => option.key === String(owned)) ?? {
          key: String(owned),
          value: owned,
          label: String(owned),
        });
  const choose = useCallback(
    (next: string) => {
      if (owned === undefined) writeStoredJson(key, next);
      const picked = options.find((option) => option.key === next);
      if (picked !== undefined) onChange?.(picked.value);
    },
    [key, owned, options, onChange],
  );
  return [current, choose];
}

function SettingsSkeleton(): ReactElement {
  return (
    <div className="flex flex-col gap-2 p-(--gutter)">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <Skeleton key={index} className="h-20 rounded-lg" />
      ))}
    </div>
  );
}

function SettingsRow({
  view,
  row,
  fields,
  heading,
  cells,
}: {
  readonly view: ViewContext;
  readonly row: Row;
  readonly fields: readonly string[];
  readonly heading: boolean;
  readonly cells: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const face = useRecordFace();
  const permissions = usePermissions(view.resource);
  const deleting = useDeleteLauncher(view.resource);
  const id = recordId(view.def, row);
  if (id === undefined) return null;
  const title = face(view.def, row).title ?? String(id);
  return (
    <article data-slot="settings-row" className={cn(CARD, cells ? CELLS : heading && ROW)}>
      {heading ? (
        <h3 className="flex min-w-0 items-center text-sm font-medium text-text-strong sm:min-h-(--control-h)">
          <span className="truncate">{title}</span>
        </h3>
      ) : null}
      <ResourceForm
        resource={view.def.name}
        id={id}
        record={row}
        only={fields}
        layout={cells ? "cells" : "row"}
        label={title}
        submitLabel={t(($) => $.views.settings.save)}
        {...(cells ? { className: cn(CELLS, heading && AFTER_HEADING) } : {})}
        actions={
          view.def.operations.delete && permissions.delete.allowed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t(($) => $.views.lookup.delete, { title })}
              onClick={() => deleting.askRecord(String(id), title, () => undefined)}
            >
              <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
            </Button>
          ) : undefined
        }
      />
      {deleting.dialog}
    </article>
  );
}

function AddCard({
  view,
  scope,
  fields,
}: {
  readonly view: ViewContext;
  readonly scope: { readonly field: string; readonly value: ScopeValue } | undefined;
  readonly fields: readonly string[];
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const permissions = usePermissions(view.resource);
  const [open, setOpen] = useState(false);
  if (!view.def.operations.create || !permissions.create.allowed) return null;
  const item = label.resourceOneInline(view.def);
  const text =
    item === undefined
      ? t(($) => $.views.settings.addPlain)
      : t(($) => $.views.settings.add, { item });
  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        data-slot="settings-add"
        className="justify-start border-dashed text-text-secondary"
        onClick={() => setOpen(true)}
      >
        <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />
        {text}
      </Button>
    );
  }
  return (
    <article data-slot="settings-add" className={cn(CARD, "border-dashed")}>
      <ResourceForm
        resource={view.def.name}
        values={scope === undefined ? {} : { [scope.field]: scope.value }}
        only={fields}
        layout="row"
        label={text}
        onCancel={() => setOpen(false)}
        onSaved={() => setOpen(false)}
      />
    </article>
  );
}

function SettingsBody({
  view,
  scope,
  fields: chosen,
  control,
}: {
  readonly view: ViewContext;
  readonly scope: ScopeSetting | undefined;
  readonly fields: readonly string[] | undefined;
  readonly control: Control;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { def, resource } = view;
  const scopeField = def.fields.find((field) => field.name === scope?.field);
  const options = useScopeOptions(view, scopeField);
  const [current, choose] = useScope(def.name, options, scope?.default, control);
  const pick = (form: "update" | "create") =>
    chosen ??
    editableFields(resource.form(form).fields, def.idField)
      .map((field) => field.name)
      .filter((name) => name !== scopeField?.name);
  const rowFields = pick("update");
  const addFields = pick("create");
  const title = view.shape.title;
  const heading = title === undefined || !rowFields.includes(title.name);
  const formFields = resource.form("update").fields;
  const rowDefs = rowFields.flatMap((name) => formFields.filter((field) => field.name === name));
  const columns = columnsOf(rowDefs, heading);
  const [measure, width] = useElementWidth<HTMLDivElement>();
  const cells = width >= columns.minWidth;
  const filters: Query["filters"] = [
    ...view.query.filters.filter((filter) => filter.field !== scopeField?.name),
    ...(scopeField === undefined || current === undefined
      ? []
      : [{ field: scopeField.name, op: "eq" as const, value: current.value }]),
  ];
  const query: Query = {
    ...view.query,
    filters,
    page: { kind: "offset", page: 1, perPage: ROWS_PER_PAGE },
  };
  const waiting = scopeField !== undefined && current === undefined;
  const rows = useViewRows(resource, query, 0, !waiting);
  const name = label.resource(def);
  const scoped =
    scopeField === undefined || current === undefined
      ? undefined
      : { field: scopeField.name, value: current.value };
  return (
    <div
      data-slot="settings-view"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto [[data-slot=dashboard-cell]>&]:overflow-visible"
    >
      {!control.tabs || scopeField === undefined || options.length === 0 ? null : (
        <Tabs
          label={label.field(def, scopeField)}
          items={options.map((option) => ({ value: option.key, label: option.label }))}
          {...(current === undefined ? {} : { value: current.key })}
          onValueChange={choose}
          className="shrink-0 px-(--gutter)"
        />
      )}
      <ViewFrame
        view={view}
        rows={rows}
        label={t(($) => $.views.settings.label, { resource: name })}
        slot="settings-rows"
        skeleton={<SettingsSkeleton />}
        allowEmpty
      >
        <div
          ref={measure}
          className={cn(
            "w-full p-(--gutter)",
            cells ? "grid gap-x-4 gap-y-2" : "flex flex-col gap-2",
          )}
          style={cells ? { gridTemplateColumns: columns.template } : undefined}
        >
          {cells && rows.rows.length > 0 ? (
            <div
              aria-hidden
              data-slot="settings-header"
              className={cn(
                CELLS,
                "sticky top-0 z-10 border border-transparent bg-background px-3 py-1 text-xs font-medium text-text-strong",
              )}
            >
              {heading ? <span /> : null}
              {rowDefs.map((field) => (
                <span key={field.name} data-field={field.name} className="truncate">
                  {label.field(def, field)}
                </span>
              ))}
              <span />
            </div>
          ) : null}
          {rows.rows.length === 0 ? (
            <p className="col-span-full text-sm text-text-secondary">
              {current === undefined
                ? t(($) => $.views.settings.emptyPlain)
                : t(($) => $.views.settings.empty, { scope: current.label })}
            </p>
          ) : null}
          {rows.rows.map((row) => (
            <SettingsRow
              key={String(recordId(def, row))}
              view={view}
              row={row}
              fields={rowFields}
              heading={heading}
              cells={cells}
            />
          ))}
          <div className="col-span-full flex flex-col gap-2 empty:hidden">
            <MoreRows rows={rows} />
            <AddCard key={current?.key} view={view} scope={scoped} fields={addFields} />
          </div>
        </div>
      </ViewFrame>
    </div>
  );
}

export function SettingsView(props: SettingsViewProps): ReactElement | null {
  const view = useViewContext(props);
  const settings = useSettings();
  if (view === undefined) return null;
  return (
    <SettingsBody
      view={view}
      scope={props.scope ?? settings.scopes?.[view.def.name]}
      fields={props.fields}
      control={{
        ...(props.scopeValue === undefined ? {} : { value: props.scopeValue }),
        ...(props.onScopeChange === undefined ? {} : { onChange: props.onScopeChange }),
        tabs: props.tabs ?? true,
      }}
    />
  );
}
