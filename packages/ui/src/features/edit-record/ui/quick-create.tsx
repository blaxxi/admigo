import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef } from "@admigo/core";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { titleField, useCreateCopy } from "@/entities/resource";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/shared/ui/shadcn";
import { quickFields } from "../model/form-sections";
import { editableFields } from "../model/form-values";
import { useCreateRecord } from "../model/mutations";
import { useUpdateBehavior } from "../model/update-behavior";
import type { RevealedSecret } from "../model/secret";
import { SecretDialog } from "./secret-dialog";
import { RecordForm } from "./record-form";

const SURFACE: LabelSurface = "form";

type Values = Record<string, unknown>;
type Row = Readonly<Record<string, unknown>>;

export interface QuickCreateProps {
  readonly resource: AdminResource;
  readonly open: boolean;
  readonly initial?: Readonly<Values>;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreated?: (record: Row) => void;
}

const SMALL_FORM_FIELDS = 3;

export function useSmallCreateForm(resource: AdminResource): boolean {
  const asked = useSettings().forms?.[resource.def.name]?.create;
  return useMemo(
    () =>
      resource.def.operations.create &&
      (asked === undefined
        ? editableFields(resource.form("create").fields, resource.def.idField).length <=
          SMALL_FORM_FIELDS
        : asked === "dialog"),
    [resource, asked],
  );
}

function QuickForm({
  resource,
  initial,
  onDone,
  onSecret,
}: {
  readonly resource: AdminResource;
  readonly initial: Readonly<Values> | undefined;
  readonly onDone: (record: Row | undefined) => void;
  readonly onSecret: (secret: RevealedSecret) => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const labels = useCreateCopy(resource.def);
  const create = useCreateRecord(resource, {
    onSecret,
    ...(labels.done === undefined ? {} : { done: labels.done }),
  });
  const behavior = useUpdateBehavior(resource.def, "create");
  const { def } = resource;
  const form = useMemo(() => resource.form("create"), [resource]);
  const title = titleField(def)?.name;
  const whole = useSettings().forms?.[def.name]?.create === "dialog";
  const { only, partial } = useMemo(() => {
    const editable = editableFields(form.fields, def.idField);
    const quick = whole ? [] : quickFields(editable, title);
    const shown = quick.length === 0 ? editable : quick;
    return { only: shown.map((field) => field.name), partial: shown.length < editable.length };
  }, [form.fields, def.idField, title, whole]);
  return (
    <RecordForm
      form={form}
      resource={resource.def.name}
      idField={def.idField}
      record={initial === undefined ? undefined : { ...form.defaults(), ...initial }}
      only={only}
      titleField={title}
      layout="sheet"
      fieldLabel={(field: FieldDef) => label.field(def, field, SURFACE)}
      enumLabel={(field, value) => label.enumValue(def, field, value, SURFACE)}
      submitLabel={labels.submit}
      {...(labels.submitting === undefined ? {} : { pendingLabel: labels.submitting })}
      {...(labels.uploading === undefined ? {} : { uploadingLabel: labels.uploading })}
      onCancel={() => onDone(undefined)}
      {...behavior.form}
      describeError={(error) => behavior.describe(error, initial ?? {})}
      extraAction={
        partial && def.operations.create ? (
          <Link
            to={ROUTE_PATHS.create}
            params={{ resource: def.name }}
            className="rounded-sm text-sm font-medium text-text-strong underline-offset-2 outline-none transition-colors duration-instant hover:underline focus-visible:focus-ring"
          >
            {t(($) => $.form.moreFields)}
          </Link>
        ) : undefined
      }
      onSubmit={async (values: Values, submit) => {
        const created: unknown = await create.mutateAsync({ data: values, ...submit });
        onDone(isRecord(created) ? created : undefined);
      }}
    />
  );
}

const DESCRIPTION = "shrink-0 px-4 pt-4 text-xs text-text-secondary";

const FIELD = "[data-slot=form-field] :is(input, textarea, button, [tabindex='0'])";

export function QuickCreate({
  resource,
  open,
  initial,
  onOpenChange,
  onCreated,
}: QuickCreateProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const labels = useCreateCopy(resource.def);
  const [secret, setSecret] = useState<RevealedSecret | undefined>(undefined);
  const small = useSmallCreateForm(resource);
  const popup = useRef<HTMLDivElement>(null);
  const form = open ? (
    <QuickForm
      resource={resource}
      initial={initial}
      onSecret={setSecret}
      onDone={(record) => {
        onOpenChange(false);
        if (record !== undefined) onCreated?.(record);
      }}
    />
  ) : null;
  return (
    <>
      <SecretDialog
        secret={secret}
        item={label.resourceOneInline(resource.def)}
        onDone={() => setSecret(undefined)}
      />
      {small ? (
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent
            showCloseButton={false}
            ref={popup}
            initialFocus={() => popup.current?.querySelector<HTMLElement>(FIELD) ?? true}
            data-slot="quick-create-dialog"
            className="flex max-h-[min(40rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-120"
          >
            <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border ps-4 pe-2">
              <DialogTitle className="min-w-0 flex-1 truncate text-sm font-semibold text-text-strong">
                {labels.title}
              </DialogTitle>
              {labels.description === undefined ? (
                <DialogDescription className="sr-only">
                  {label.resource(resource.def)}
                </DialogDescription>
              ) : null}
              <DialogClose
                render={
                  <Button variant="ghost" size="icon-sm" aria-label={t(($) => $.form.cancel)} />
                }
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
              </DialogClose>
            </header>
            {labels.description === undefined ? null : (
              <DialogDescription className={DESCRIPTION}>{labels.description}</DialogDescription>
            )}
            {form}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={open} onOpenChange={onOpenChange}>
          <SheetContent
            side="right"
            showCloseButton={false}
            data-slot="quick-create"
            className="gap-0 data-[side=right]:w-120 data-[side=right]:max-w-full data-[side=right]:sm:max-w-120"
          >
            <header className="flex h-(--app-header-h) shrink-0 items-center gap-2 border-b border-border ps-4 pe-2">
              <SheetTitle className="min-w-0 flex-1 truncate text-sm font-semibold text-text-strong">
                {labels.title}
              </SheetTitle>
              {labels.description === undefined ? (
                <SheetDescription className="sr-only">
                  {label.resource(resource.def)}
                </SheetDescription>
              ) : null}
              <SheetClose
                render={
                  <Button variant="ghost" size="icon-sm" aria-label={t(($) => $.form.cancel)} />
                }
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
              </SheetClose>
            </header>
            {labels.description === undefined ? null : (
              <SheetDescription className={DESCRIPTION}>{labels.description}</SheetDescription>
            )}
            {form}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
