import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  editValues,
  prefillValues,
  RecordForm,
  createdState,
  SecretDialog,
  updatePayload,
  useAfterSave,
  useCreateRecord,
  useUpdateBehavior,
  useUpdateRecord,
  useDeleteLauncher,
  useFormLabels,
} from "@/features/edit-record";
import {
  useCreateCopy,
  useEditCopy,
  useRecord,
  galleryOperations,
  isGallery,
  linkOperations,
  listShape,
  recordId,
  Denied,
  titleField,
  usePermissions,
  useIdName,
  useRecordName,
} from "@/entities/resource";
import type { FormPreviewSlot, RevealedSecret } from "@/features/edit-record";
import { LinkedRecords } from "@/features/link-records";
import { GalleryManager } from "@/features/manage-gallery";
import { useAdmin } from "@/shared/api";
import { DUPLICATE_PARAM, ROUTE_PATHS, useSettings } from "@/shared/config";
import type { FormPreview, FormSettings, FormValues } from "@/shared/config";
import { RecordList } from "@/widgets/insights";
import { useLabel } from "@/shared/i18n";
import { Button, Skeleton } from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";

type Values = Record<string, unknown>;

function asideSlot(
  aside: FormSettings["aside"],
  record: Readonly<Record<string, unknown>> | undefined,
): { readonly aside?: (values: FormValues) => ReactNode } {
  return aside === undefined ? {} : { aside: (values) => aside({ values, record }) };
}

function previewSlot(
  preview: FormPreview | undefined,
  fallback: string,
): FormPreviewSlot | undefined {
  if (preview === undefined) return undefined;
  if ("render" in preview) return { title: preview.title ?? fallback, render: preview.render };
  return {
    title: preview.title ?? fallback,
    render: (values) => {
      const filters = preview.filters(values);
      return filters === undefined ? null : (
        <RecordList
          resource={preview.resource}
          filters={filters}
          {...(preview.limit === undefined ? {} : { limit: preview.limit })}
        />
      );
    },
  };
}

function FormLayout({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div data-slot="form-page" className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">{title}</h1>
      {children}
    </div>
  );
}

function useFormFlow(def: ResourceDef) {
  const flow = useSettings().forms?.[def.name];
  return { describeChange: flow?.describeChange, after: useAfterSave(def) };
}

function copyProps(copy: {
  readonly description?: string;
  readonly submitting?: string;
  readonly uploading?: string;
}) {
  return {
    ...(copy.description === undefined ? {} : { description: copy.description }),
    ...(copy.submitting === undefined ? {} : { pendingLabel: copy.submitting }),
    ...(copy.uploading === undefined ? {} : { uploadingLabel: copy.uploading }),
  };
}

function done(copy: { readonly done?: string }) {
  return copy.done === undefined ? {} : { done: copy.done };
}

function CreateForm({
  resource,
  source,
}: {
  readonly resource: AdminResource;
  readonly source?: Readonly<Values>;
}): ReactElement {
  const { t } = useTranslation();
  const settings = useSettings();
  const label = useLabel();
  const navigate = useNavigate();
  const [secret, setSecret] = useState<RevealedSecret | undefined>(undefined);
  const revealed = useRef<(() => void) | undefined>(undefined);
  const copy = useCreateCopy(resource.def);
  const create = useCreateRecord(resource, {
    ...done(copy),
    onSecret: (next) => {
      revealed.current = () => undefined;
      setSecret(next);
    },
  });
  const labels = useFormLabels(resource);
  const behavior = useUpdateBehavior(resource.def, "create");
  const { def } = resource;
  const form = resource.form("create");
  const flow = useFormFlow(def);
  const item = label.resourceOneInline(def);
  const back = () => void navigate({ to: ROUTE_PATHS.list, params: { resource: def.name } });
  return (
    <FormLayout title={copy.title}>
      <RecordForm
        preview={previewSlot(
          settings.forms?.[def.name]?.preview,
          t(($) => $.form.preview),
        )}
        {...asideSlot(settings.forms?.[def.name]?.aside, undefined)}
        form={form}
        resource={resource.def.name}
        idField={def.idField}
        record={source === undefined ? undefined : { ...form.defaults(), ...source }}
        titleField={titleField(def)?.name}
        {...labels}
        submitLabel={copy.submit}
        {...copyProps(copy)}
        onCancel={back}
        {...behavior.form}
        describeError={(error) => behavior.describe(error, source ?? {})}
        onSubmit={async (values: Values, submit) => {
          const created = await create.mutateAsync({ data: values, ...submit });
          const id = isRecord(created) ? recordId(def, created) : undefined;
          const saved = isRecord(created) ? { ...values, ...created } : values;
          const next = () =>
            flow.after(saved, () =>
              id === undefined || !def.operations.get
                ? back()
                : void navigate({
                    to: ROUTE_PATHS.record,
                    params: { resource: def.name, id: String(id) },
                    state: createdState(saved),
                  }),
            );
          if (revealed.current === undefined) next();
          else revealed.current = next;
        }}
      />
      <SecretDialog
        secret={secret}
        item={item}
        onDone={() => {
          const next = revealed.current;
          revealed.current = undefined;
          setSecret(undefined);
          next?.();
        }}
      />
    </FormLayout>
  );
}

function Loading(): ReactElement {
  return (
    <div aria-busy className="mx-auto flex w-full max-w-240 flex-col gap-4 p-(--gutter)">
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-8 w-full max-w-140" />
      <Skeleton className="h-8 w-full max-w-140" />
    </div>
  );
}

function editable(field: FieldDef, managed: boolean): boolean {
  return managed || (!field.readOnly && field.absentFrom?.includes("update") !== true);
}

function EditForm({
  resource,
  id,
}: {
  readonly resource: AdminResource;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const settings = useSettings();
  const navigate = useNavigate();
  const { record, query } = useRecord(resource, id);
  const copy = useEditCopy(resource.def)(isRecord(record) ? record : {});
  const update = useUpdateRecord(resource, done(copy));
  const deleting = useDeleteLauncher(resource);
  const behavior = useUpdateBehavior(resource.def);
  const permissions = usePermissions(resource);
  const label = useLabel();
  const labels = useFormLabels(resource);
  const { def } = resource;
  const flow = useFormFlow(def);
  const named = useRecordName(def, isRecord(record) ? record : undefined);
  const idName = useIdName();
  const back = () =>
    void navigate({
      to: def.operations.get ? ROUTE_PATHS.record : ROUTE_PATHS.list,
      params: { resource: def.name, id },
    });
  if (record === undefined) {
    return query.error === null ? (
      <Loading />
    ) : (
      <div className="p-(--gutter)">
        <ErrorState error={query.error} level={1} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  const row = isRecord(record) ? record : {};
  const name = named ?? idName(def, id);
  const links = def.fields
    .filter(
      (field) =>
        field.type === "list" &&
        listShape(field) === "chips" &&
        editable(field, Object.keys(linkOperations(admin, def, field.name)).length > 0),
    )
    .map((field) => ({
      id: field.name,
      title: label.field(def, field),
      description: t(($) => $.links.formHint),
      content: (
        <LinkedRecords resource={resource} recordId={id} field={field} value={row[field.name]} />
      ),
    }));
  const galleries = def.fields
    .flatMap((field) => {
      if (!isGallery(field)) return [];
      const operations = galleryOperations(admin.config.operations, def, field.name);
      return editable(field, Object.keys(operations).length > 0) ? [{ field, operations }] : [];
    })
    .map(({ field, operations }) => ({
      id: field.name,
      title: label.field(def, field),
      description:
        operations.order === undefined
          ? t(($) => $.gallery.savesHint)
          : t(($) => $.gallery.formHint),
      content: (
        <GalleryManager resource={resource} recordId={id} field={field} value={row[field.name]} />
      ),
    }));
  return (
    <FormLayout title={copy.title(name)}>
      <RecordForm
        preview={previewSlot(
          settings.forms?.[def.name]?.preview,
          t(($) => $.form.preview),
        )}
        {...(settings.forms?.[def.name]?.autosave === true
          ? {
              autosave: (field: string, value: unknown) =>
                update.mutateAsync({ id, data: { [field]: value } }),
            }
          : {})}
        {...asideSlot(settings.forms?.[def.name]?.aside, row)}
        key={query.dataUpdatedAt}
        onReload={() => void query.refetch()}
        {...behavior.form}
        describeError={(error) => behavior.describe(error, row)}
        form={resource.form("update")}
        resource={def.name}
        idField={def.idField}
        record={editValues(def, row)}
        recordId={id}
        titleField={titleField(def)?.name}
        {...labels}
        submitLabel={copy.submit}
        {...copyProps(copy)}
        describeChange={flow.describeChange}
        onCancel={back}
        extraSections={[...galleries, ...links]}
        extraAction={
          def.operations.delete && !permissions.delete.allowed ? (
            <Denied reason={permissions.delete.reason}>
              <Button type="button" variant="ghost" className="-ms-2.5" disabled>
                <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
                {deleting.label}
              </Button>
            </Denied>
          ) : def.operations.delete ? (
            <Button
              type="button"
              variant="ghost"
              className="-ms-2.5 text-destructive-foreground"
              onClick={() =>
                deleting.askRecord(
                  id,
                  name,
                  () => void navigate({ to: ROUTE_PATHS.list, params: { resource: def.name } }),
                )
              }
            >
              <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
              {deleting.label}
            </Button>
          ) : undefined
        }
        onSubmit={async (values: Values, submit) => {
          const updated: unknown = await update.mutateAsync({
            id,
            data: { ...updatePayload(def, row, values), ...behavior.input(row) },
            ...submit,
          });
          flow.after({ ...row, ...values, ...(isRecord(updated) ? updated : {}) }, back);
        }}
      />
      {deleting.dialog}
    </FormLayout>
  );
}

function DuplicateForm({
  resource,
  id,
  prefill,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly prefill: Readonly<Values>;
}): ReactElement {
  const { record, query } = useRecord(resource, id);
  if (record === undefined) {
    return query.error === null ? (
      <Loading />
    ) : (
      <div className="p-(--gutter)">
        <ErrorState error={query.error} level={1} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  return (
    <CreateForm resource={resource} source={{ ...(isRecord(record) ? record : {}), ...prefill }} />
  );
}

export function RecordFormPage({
  mode,
}: {
  readonly mode: "create" | "edit";
}): ReactElement | null {
  const admin = useAdmin();
  const { resource: name, id } = useParams({ strict: false });
  const search: Readonly<Record<string, unknown>> = useSearch({ strict: false });
  const source = search[DUPLICATE_PARAM];
  const from =
    typeof source === "string" || typeof source === "number" ? String(source) : undefined;
  const resource = admin.findResource(name);
  const allowed = useSettings().forms?.[name ?? ""]?.prefill ?? [];
  if (resource === undefined) return null;
  if (mode === "create") {
    const prefill = prefillValues(resource.form("create").fields, search, allowed);
    return from === undefined ? (
      <CreateForm
        key={resource.def.name}
        resource={resource}
        {...(Object.keys(prefill).length === 0 ? {} : { source: prefill })}
      />
    ) : (
      <DuplicateForm key={from} resource={resource} id={from} prefill={prefill} />
    );
  }
  return id === undefined ? null : <EditForm key={id} resource={resource} id={id} />;
}
