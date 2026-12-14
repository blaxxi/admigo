import type { FieldDef } from "@admigo/core";
import { AlertCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { FormSettings } from "@/shared/config";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/reui";
import { Button } from "@/shared/ui/shadcn";
import type { FormAlert } from "../model/use-form-submit";

type FormNotice = NonNullable<FormSettings["notices"]>[number];

export interface FormFeedbackProps {
  readonly failing: readonly FieldDef[];
  readonly summarized: boolean;
  readonly invalidText: string | undefined;
  readonly alert: FormAlert | undefined;
  readonly fieldLabel: (field: FieldDef) => string;
  readonly onFocus: (field: FieldDef, from: HTMLElement) => void;
  readonly onReload: (() => void) | undefined;
  readonly onDismiss: () => void;
}

function ErrorSummary({
  failing,
  invalidText,
  fieldLabel,
  onFocus,
}: Pick<FormFeedbackProps, "failing" | "invalidText" | "fieldLabel" | "onFocus">): ReactElement {
  const { t } = useTranslation();
  return (
    <Alert variant="destructive" data-slot="error-summary">
      <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.5} />
      <AlertDescription className="flex flex-col gap-1">
        <p>{invalidText ?? t(($) => $.form.summary, { count: failing.length })}</p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {failing.map((field) => (
            <li key={field.name}>
              <button
                type="button"
                className="rounded-sm underline underline-offset-2 outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
                onClick={(event) => onFocus(field, event.currentTarget)}
              >
                {fieldLabel(field)}
              </button>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

export function FormFeedback({
  summarized,
  alert,
  onReload,
  onDismiss,
  ...summary
}: FormFeedbackProps): ReactElement | null {
  const { t } = useTranslation();
  if (summarized) return <ErrorSummary {...summary} />;
  if (alert === undefined) return null;
  return (
    <Alert variant="destructive" data-slot={alert.reload ? "form-conflict" : "form-error"}>
      <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.5} />
      {alert.title === undefined ? null : <AlertTitle>{alert.title}</AlertTitle>}
      <AlertDescription>
        <p>{alert.message}</p>
        {!alert.reload || onReload === undefined ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onDismiss();
              onReload();
            }}
          >
            {alert.reloadLabel ?? t(($) => $.actions.reload)}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function FormNotices({
  notices,
}: {
  readonly notices: readonly FormNotice[];
}): ReactElement | null {
  if (notices.length === 0) return null;
  return (
    <div data-slot="form-notices" className="flex flex-col gap-2">
      {notices.map((notice) => (
        <Alert key={notice.title} variant={notice.tone ?? "warning"}>
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.5} />
          <AlertTitle>{notice.title}</AlertTitle>
          {notice.body === undefined ? null : <AlertDescription>{notice.body}</AlertDescription>}
        </Alert>
      ))}
    </div>
  );
}
