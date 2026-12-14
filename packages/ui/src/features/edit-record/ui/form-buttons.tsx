import { fillTemplate } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import type { ReactElement, ReactNode } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { FieldChange, FormSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { listText } from "@/shared/lib";
import { Button, Kbd, Progress, Spinner } from "@/shared/ui/shadcn";

type Values = Record<string, unknown>;

const SUBMIT_SHORTCUT = "Mod+Enter";

function touched(mark: unknown): boolean {
  if (mark === true) return true;
  if (Array.isArray(mark)) return mark.some(touched);
  return typeof mark === "object" && mark !== null && Object.values(mark).some(touched);
}

function ChangeSummary({
  fields,
  fieldLabel,
  describe,
}: {
  readonly fields: readonly FieldDef[];
  readonly fieldLabel: (field: FieldDef) => string;
  readonly describe: FormSettings["describeChange"];
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const { control, formState } = useFormContext<Values>();
  const values = useWatch({ control });
  const marks: Readonly<Record<string, unknown>> = formState.dirtyFields;
  const before = formState.defaultValues;
  const changes: readonly FieldChange[] = fields
    .filter((field) => touched(marks[field.name]))
    .map((field) => ({
      field,
      label: fieldLabel(field),
      before: before?.[field.name],
      after: values[field.name],
    }));
  const text =
    changes.length === 0
      ? ""
      : (describe?.(changes) ??
        t(($) => $.form.changes, {
          fields: listText(
            format.locale,
            changes.map((change) => change.label),
            { style: "short", type: "unit" },
          ),
        }));
  return (
    <p
      data-slot="form-changes"
      aria-live="polite"
      className="min-w-0 truncate text-xs text-text-secondary"
    >
      {text}
    </p>
  );
}

export interface FormButtonsProps {
  readonly fields: readonly FieldDef[];
  readonly fieldLabel: (field: FieldDef) => string;
  readonly describeChange: FormSettings["describeChange"];
  readonly extraAction: ReactNode;
  readonly summarizeChanges: boolean;
  readonly upload: number | undefined;
  readonly uploadingLabel: string | undefined;
  readonly compact: boolean;
  readonly shortcut: boolean;
  readonly submitting: boolean;
  readonly disabled: boolean;
  readonly destructive: boolean;
  readonly submitLabel: string;
  readonly pendingLabel: string | undefined;
  readonly onCancel: (() => void) | undefined;
}

export function FormButtons({
  fields,
  fieldLabel,
  describeChange,
  extraAction,
  summarizeChanges,
  upload,
  uploadingLabel,
  compact,
  shortcut,
  submitting,
  disabled,
  destructive,
  submitLabel,
  pendingLabel,
  onCancel,
}: FormButtonsProps): ReactElement {
  const { t } = useTranslation();
  const uploadNote =
    upload === undefined || uploadingLabel === undefined
      ? undefined
      : fillTemplate(uploadingLabel, { percent: Math.round(upload * 100) });
  return (
    <>
      {extraAction}
      {summarizeChanges ? (
        <ChangeSummary fields={fields} fieldLabel={fieldLabel} describe={describeChange} />
      ) : null}
      <span className="ms-auto flex min-w-0 items-center justify-end gap-2">
        {uploadNote === undefined ? null : (
          <span
            data-slot="form-upload-note"
            aria-live="polite"
            className="min-w-0 truncate text-xs text-text-secondary"
          >
            {uploadNote}
          </span>
        )}
        {upload === undefined ? null : (
          <Progress
            value={Math.round(upload * 100)}
            aria-label={t(($) => $.form.uploading)}
            data-slot="form-upload"
            className="w-24 shrink-0"
          />
        )}
        {onCancel === undefined ? null : (
          <Button
            type="button"
            variant="ghost"
            size={compact ? "sm" : "default"}
            onClick={onCancel}
          >
            {t(($) => $.form.cancel)}
          </Button>
        )}
        <Button
          type="submit"
          size={compact ? "sm" : "default"}
          variant={destructive ? "destructive" : "default"}
          disabled={disabled}
        >
          {submitting ? <Spinner /> : null}
          {upload !== undefined && uploadNote === undefined
            ? t(($) => $.form.uploadProgress, { value: upload })
            : submitting
              ? (pendingLabel ?? submitLabel)
              : submitLabel}
          {shortcut ? (
            <Kbd
              aria-hidden
              className="bg-transparent text-current shadow-[inset_0_0_0_1px_color-mix(in_oklab,currentColor_40%,transparent)] max-sm:hidden"
            >
              {formatForDisplay(SUBMIT_SHORTCUT)}
            </Kbd>
          ) : null}
        </Button>
      </span>
    </>
  );
}
