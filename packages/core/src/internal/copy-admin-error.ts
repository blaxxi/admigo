import { AdminError } from "../errors.js";
import type { AdminErrorDelivery } from "../errors.js";
import { withoutUndefined } from "./defined.js";

interface AdminErrorChanges {
  readonly cause?: unknown;
  readonly status?: number;
  readonly delivery?: AdminErrorDelivery;
  readonly fieldErrors?: AdminError["fieldErrors"];
}

export function copyAdminError(error: AdminError, changes: AdminErrorChanges): AdminError {
  const copy = new AdminError(error.kind, error.message, {
    ...withoutUndefined({
      cause: error.cause,
      status: error.status,
      fieldErrors: error.fieldErrors,
      formError: error.formError,
      code: error.code,
      delivery: error.delivery,
    }),
    ...withoutUndefined(changes),
  });
  if (error.stack !== undefined) copy.stack = error.stack;
  return copy;
}
