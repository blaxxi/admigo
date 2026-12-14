import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id } from "@admigo/core";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { editValues, updatePayload } from "../model/form-values";
import { RecordForm } from "./record-form";
import {
  useCreateCopy,
  useEditCopy,
  useRecord,
  titleField,
  useNavigateTo,
} from "@/entities/resource";
import { useCreateRecord, useUpdateRecord } from "../model/mutations";
import { useUpdateBehavior } from "../model/update-behavior";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { Skeleton } from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";
import { cn } from "cn";

const SURFACE: LabelSurface = "form";

type Row = Readonly<Record<string, unknown>>;

export interface ResourceFormProps {
  readonly resource: string;
  readonly id?: Id;
  readonly record?: Row;
  readonly values?: Row;
  readonly only?: readonly string[];
  readonly layout?: "stack" | "row" | "cells";
  readonly submitLabel?: string;
  readonly actions?: ReactNode;
  readonly label?: string;
  readonly showLabels?: boolean;
  readonly onSaved?: (record: Row) => void;
  readonly navigate?: string | ((record: Row) => string | undefined);
  readonly onCancel?: () => void;
  readonly className?: string;
}

interface FormBody extends Omit<ResourceFormProps, "resource" | "id" | "record"> {
  readonly resource: AdminResource;
}

export function useFormLabels(resource: AdminResource) {
  const label = useLabel();
  return {
    fieldLabel: (field: FieldDef) => label.field(resource.def, field, SURFACE),
    enumLabel: (field: FieldDef, value: string | number | boolean) =>
      label.enumValue(resource.def, field, value, SURFACE),
  };
}

function useAfterSave(
  onSaved: ResourceFormProps["onSaved"],
  navigate: ResourceFormProps["navigate"],
): (record: Row) => void {
  const navigateTo = useNavigateTo();
  return (record) => {
    onSaved?.(record);
    const to = typeof navigate === "function" ? navigate(record) : navigate;
    if (to !== undefined) navigateTo(to);
  };
}

function Loading({ className }: { readonly className?: string }): ReactElement {
  return (
    <div aria-busy data-slot="resource-form" className={cn("flex flex-col gap-3", className)}>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-full max-w-120" />
    </div>
  );
}

function EditBody({
  resource,
  id,
  row,
  only,
  layout = "stack",
  submitLabel,
  actions,
  label,
  showLabels = true,
  onSaved,
  navigate,
  onCancel,
  className,
}: FormBody & { readonly id: Id; readonly row: Row }): ReactElement {
  const labels = useFormLabels(resource);
  const afterSave = useAfterSave(onSaved, navigate);
  const edit = useEditCopy(resource.def);
  const behavior = useUpdateBehavior(resource.def);
  const [saved, setSaved] = useState<{ readonly row: Row; readonly at: number } | undefined>(
    undefined,
  );
  const current = saved?.row ?? row;
  const copy = edit(current);
  const update = useUpdateRecord(resource, copy.done === undefined ? {} : { done: copy.done });
  const { def } = resource;
  return (
    <div data-slot="resource-form" className={cn("min-w-0", className)}>
      <RecordForm
        key={saved?.at ?? 0}
        form={resource.form("update")}
        resource={def.name}
        idField={def.idField}
        record={editValues(def, current)}
        recordId={id}
        only={only}
        titleField={titleField(def)?.name}
        layout={layout === "stack" ? "dialog" : layout}
        {...labels}
        submitLabel={submitLabel ?? copy.submit}
        {...(copy.submitting === undefined ? {} : { pendingLabel: copy.submitting })}
        {...(copy.uploading === undefined ? {} : { uploadingLabel: copy.uploading })}
        extraAction={actions}
        label={label}
        quietLabels={!showLabels}
        onCancel={onCancel}
        {...behavior.form}
        describeError={(error) => behavior.describe(error, current)}
        onSubmit={async (values, submit) => {
          const answer: unknown = await update.mutateAsync({
            id,
            data: { ...updatePayload(def, current, values), ...behavior.input(current) },
            ...submit,
          });
          const next = { ...current, ...values, ...(isRecord(answer) ? answer : {}) };
          setSaved({ row: next, at: Date.now() });
          afterSave(next);
        }}
      />
    </div>
  );
}

function LoadedEdit(props: FormBody & { readonly id: Id }): ReactElement {
  const { record, query } = useRecord(props.resource, props.id);
  if (record === undefined) {
    return query.error === null ? (
      <Loading className={props.className} />
    ) : (
      <ErrorState error={query.error} level={2} onRetry={() => void query.refetch()} />
    );
  }
  return <EditBody {...props} row={isRecord(record) ? record : {}} />;
}

function CreateBody({
  resource,
  values,
  only,
  layout = "stack",
  submitLabel,
  actions,
  label: name,
  showLabels = true,
  onSaved,
  navigate,
  onCancel,
  className,
}: FormBody): ReactElement {
  const labels = useFormLabels(resource);
  const afterSave = useAfterSave(onSaved, navigate);
  const copy = useCreateCopy(resource.def);
  const create = useCreateRecord(resource, copy.done === undefined ? {} : { done: copy.done });
  const behavior = useUpdateBehavior(resource.def, "create");
  const [round, setRound] = useState(0);
  const { def } = resource;
  const form = resource.form("create");
  return (
    <div data-slot="resource-form" className={cn("min-w-0", className)}>
      <RecordForm
        key={round}
        form={form}
        resource={def.name}
        idField={def.idField}
        record={values === undefined ? undefined : { ...form.defaults(), ...values }}
        only={only}
        titleField={titleField(def)?.name}
        layout={layout === "stack" ? "dialog" : layout}
        {...labels}
        submitLabel={submitLabel ?? copy.submit}
        {...(copy.submitting === undefined ? {} : { pendingLabel: copy.submitting })}
        {...(copy.uploading === undefined ? {} : { uploadingLabel: copy.uploading })}
        extraAction={actions}
        label={name}
        quietLabels={!showLabels}
        onCancel={onCancel}
        {...behavior.form}
        describeError={(error) => behavior.describe(error, values ?? {})}
        onSubmit={async (submitted, submit) => {
          const created: unknown = await create.mutateAsync({
            data: { ...values, ...submitted },
            ...submit,
          });
          setRound((count) => count + 1);
          afterSave({ ...submitted, ...(isRecord(created) ? created : {}) });
        }}
      />
    </div>
  );
}

export function ResourceForm({
  resource: name,
  id,
  record,
  ...rest
}: ResourceFormProps): ReactElement {
  const admin = useAdmin();
  const resource = admin.resource(name);
  if (id === undefined) return <CreateBody resource={resource} {...rest} />;
  if (record !== undefined) return <EditBody resource={resource} id={id} row={record} {...rest} />;
  return <LoadedEdit resource={resource} id={id} {...rest} />;
}
