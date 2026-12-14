import type { Admin, OperationDef, ResourceDef } from "@admigo/core";
import { useMemo, useState } from "react";
import { actionInput, failureOf, useAdmin } from "@/shared/api";
import type { FormFailure, RecordFormProps } from "../ui/record-form";

type Values = Readonly<Record<string, unknown>>;

export interface UpdateBehavior {
  readonly form: Pick<RecordFormProps, "errorSummary">;
  input(record: Values): Values;
  describe(error: unknown, record: Values): FormFailure | undefined;
}

function writeOperation(
  admin: Admin,
  def: ResourceDef,
  mode: "create" | "update",
): OperationDef | undefined {
  const routed = def.writes?.[mode]?.operation;
  return admin.config.operations.find((operation) =>
    routed === undefined
      ? operation.resource === def.name && operation.crud === mode
      : operation.id === routed,
  );
}

export function useUpdateBehavior(
  def: ResourceDef,
  mode: "create" | "update" = "update",
): UpdateBehavior {
  const admin = useAdmin();
  return useMemo(() => {
    const operation = writeOperation(admin, def, mode);
    return {
      form: operation?.errorSummary === undefined ? {} : { errorSummary: operation.errorSummary },
      input: (record) =>
        operation?.input === undefined ? {} : actionInput(operation.input, { record }),
      describe: (error, record) => {
        const failure = failureOf(operation, error, { record });
        if (!failure.mapped || failure.message === undefined) return undefined;
        return {
          message: failure.message,
          reload: failure.reload,
          ...(failure.reloadLabel === undefined ? {} : { reloadLabel: failure.reloadLabel }),
          ...(failure.field === undefined ? {} : { field: failure.field }),
        };
      },
    };
  }, [admin, def, mode]);
}

export interface CreateFailure {
  readonly failure: FormFailure | undefined;
  readonly invalid: (field: string) => boolean;
  readonly report: (error: unknown, values: Values) => void;
  readonly clear: () => void;
}

export function useCreateFailure(def: ResourceDef): CreateFailure {
  const behavior = useUpdateBehavior(def, "create");
  const [failure, setFailure] = useState<FormFailure | undefined>(undefined);
  return {
    failure,
    invalid: (field) =>
      failure !== undefined && (failure.field === undefined || failure.field === field),
    report: (error, values) => setFailure(behavior.describe(error, values)),
    clear: () => setFailure(undefined),
  };
}
