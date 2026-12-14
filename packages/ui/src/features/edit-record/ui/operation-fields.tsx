import type { AdminForm, Id, OperationDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { RecordForm } from "./record-form";
import type { FormFailure } from "./record-form";
import { useAdmin } from "@/shared/api";
import type { FormSettings } from "@/shared/config";
import { Skeleton } from "@/shared/ui/shadcn";
import { lockedFields } from "../model/guard";

type Body = Readonly<Record<string, unknown>>;

const NO_FORM_SETTINGS: FormSettings = {};

export interface OperationFieldsProps {
  readonly operationId: string;
  readonly variant?: string;
  readonly locked?: readonly string[];
  readonly lockedHint?: string;
  readonly recordId?: Id;
  readonly values?: Body;
  readonly subject?: Body;
  readonly scope?: Body;
  readonly only?: readonly string[];
  readonly layout?: "stack" | "row";
  readonly label?: string;
  readonly submitLabel: string;
  readonly pendingLabel?: string;
  readonly submitWhen?: OperationDef["submitWhen"];
  readonly dirtyHint?: string;
  readonly destructive?: boolean;
  readonly extraAction?: ReactNode;
  readonly onSubmit: (values: Body) => Promise<unknown>;
  readonly onCancel?: () => void;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly describeError?: (error: unknown) => FormFailure | undefined;
  readonly onReload?: () => void;
}

function useOperationForm(
  operationId: string,
  recordId: Id | undefined,
  variant: string | undefined,
): { readonly form: AdminForm; readonly loaded: boolean } {
  const admin = useAdmin();
  const form = admin.operationForm(operationId, variant === undefined ? {} : { variant });
  const rules = useQuery({
    queryKey: ["$action-rules", operationId, variant ?? null, recordId ?? null],
    queryFn: ({ signal }) =>
      form.withRuntimeRules(recordId === undefined ? { signal } : { id: recordId, signal }),
    retry: false,
    staleTime: 0,
  });
  return { form: rules.data?.form ?? form, loaded: !rules.isPending };
}

export function OperationFields({
  operationId,
  variant,
  locked = [],
  lockedHint,
  recordId,
  values,
  subject,
  scope,
  only,
  layout = "stack",
  label,
  submitLabel,
  pendingLabel,
  submitWhen,
  dirtyHint,
  destructive = false,
  extraAction,
  onSubmit,
  onCancel,
  onDirtyChange,
  describeError,
  onReload,
}: OperationFieldsProps): ReactElement {
  const admin = useAdmin();
  const { form: loadedForm, loaded } = useOperationForm(operationId, recordId, variant);
  const form =
    locked.length === 0
      ? loadedForm
      : { ...loadedForm, fields: lockedFields(loadedForm.fields, locked, lockedHint) };
  const operation = admin.config.operations.find((candidate) => candidate.id === operationId);
  const gate = submitWhen ?? operation?.submitWhen;
  const hint = dirtyHint ?? operation?.dirtyHint;
  const invalid = operation?.errors?.["422"];
  const invalidText = typeof invalid === "string" ? invalid : invalid?.message;
  if (!loaded) {
    return (
      <div aria-busy className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  return (
    <RecordForm
      form={form}
      {...(operation?.resource === undefined ? {} : { resource: operation.resource })}
      formSettings={
        operation?.sections === undefined ? NO_FORM_SETTINGS : { sections: operation.sections }
      }
      record={values === undefined ? undefined : { ...form.defaults(), ...values }}
      subject={subject}
      scope={scope}
      only={only}
      label={label}
      fieldLabel={(field) => field.surfaces?.form?.label ?? field.label}
      enumLabel={(field, value) =>
        field.surfaces?.form?.enumLabels?.[String(value)] ??
        field.enumLabels?.[String(value)] ??
        String(value)
      }
      submitLabel={submitLabel}
      pendingLabel={pendingLabel}
      submitWhen={gate}
      {...(invalidText === undefined ? {} : { invalidText })}
      {...(operation?.errorSummary === undefined ? {} : { errorSummary: operation.errorSummary })}
      acknowledge={operation?.acknowledge}
      {...(hint === undefined ? {} : { describeChange: () => hint })}
      destructive={destructive}
      extraAction={extraAction}
      onCancel={onCancel}
      onDirtyChange={onDirtyChange}
      describeError={describeError}
      onReload={onReload}
      layout={layout === "row" ? "row" : "dialog"}
      onSubmit={onSubmit}
    />
  );
}
