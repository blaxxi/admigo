import { AdminError } from "@admigo/core";
import type { OperationDef } from "@admigo/core";
import { serverReason } from "@/shared/lib";
import { fillAction } from "./operation-scope";
import type { ActionScope } from "./operation-scope";

export interface ActionFailure {
  readonly message: string | undefined;
  readonly mapped: boolean;
  readonly reload: boolean;
  readonly reloadLabel: string | undefined;
  readonly unconfirmed: boolean;
  readonly error: AdminError | undefined;
  readonly field?: string;
}

type Copy = NonNullable<OperationDef["errors"]>[string];

function copyFor(
  operation: OperationDef | undefined,
  error: AdminError | undefined,
): Copy | undefined {
  const errors = operation?.errors;
  if (errors === undefined || error?.status === undefined) return undefined;
  const status = String(error.status);
  const keys = error.code === undefined ? [status] : [`${status}:${error.code}`, status];
  return keys.flatMap((key) => (Object.hasOwn(errors, key) ? [errors[key]] : []))[0];
}

export function failureOf(
  operation: OperationDef | undefined,
  error: unknown,
  scope: ActionScope = {},
): ActionFailure {
  const known = error instanceof AdminError ? error : undefined;
  const copy = copyFor(operation, known);
  const text = typeof copy === "object" ? copy.message : copy;
  return {
    message:
      text === undefined
        ? serverReason(error)
        : fillAction(text, { ...scope, message: serverReason(error) }),
    mapped: text !== undefined,
    reload: typeof copy === "object" && copy.reload === true,
    reloadLabel: typeof copy === "object" ? copy.reloadLabel : undefined,
    unconfirmed: known?.delivery === "sent",
    error: known,
    ...(typeof copy === "object" && copy.field !== undefined && { field: copy.field }),
  };
}

export function settledBy(operation: OperationDef | undefined, error: unknown): string | undefined {
  const copy = copyFor(operation, error instanceof AdminError ? error : undefined);
  return typeof copy === "object" && copy.success === true ? copy.message : undefined;
}
