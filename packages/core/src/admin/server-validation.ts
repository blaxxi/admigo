import type { AdapterRequestOptions, InvokeInput } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { withoutHidden } from "../forms/schema.js";
import { copyAdminError } from "../internal/copy-admin-error.js";
import type { FormMode } from "../forms/types.js";
import type { FieldDef } from "../model/index.js";
import type { OperationRunner, ServerRoute, ValidateRequest } from "./form-validation.js";
import type { AdminForm } from "./types.js";

type ValidateOptions = NonNullable<Parameters<AdminForm["validateOnServer"]>[1]>;
type OperationRoute = Extract<ServerRoute, { readonly kind: "operation" }>;

export interface ServerValidationContext {
  readonly subject: string;
  readonly mode: FormMode;
  readonly fields: readonly FieldDef[];
  readonly route: ServerRoute;
  readonly operations: OperationRunner;
}

function noServerRoute(subject: string): AdminError {
  return new AdminError("unsupported", `Server validation is not available for "${subject}"`, {
    delivery: "notSent",
  });
}

export function requestOptions(signal: AbortSignal | undefined): AdapterRequestOptions | undefined {
  return signal === undefined ? undefined : { signal };
}

function validateRequest(
  mode: FormMode,
  data: Record<string, unknown>,
  opts: ValidateOptions,
): ValidateRequest {
  return {
    mode,
    data,
    ...(opts.id !== undefined && { id: opts.id }),
    ...(opts.fields !== undefined && { fields: opts.fields }),
  };
}

function isListedField(key: string, fields: readonly string[]): boolean {
  return fields.some((field) => key === field || key.startsWith(`${field}.`));
}

function errorForListedFields(error: unknown, fields: readonly string[] | undefined): unknown {
  if (fields === undefined || !(error instanceof AdminError) || error.kind !== "validation") {
    return error;
  }
  const entries = Object.entries(error.fieldErrors ?? {});
  const listed = entries.filter(([key]) => isListedField(key, fields));
  if (listed.length === 0 && error.formError === undefined) return undefined;
  return copyAdminError(error, { fieldErrors: Object.fromEntries(listed) });
}

async function invokeRoute(
  operations: OperationRunner,
  route: OperationRoute,
  data: Record<string, unknown>,
  opts: ValidateOptions,
): Promise<void> {
  const { idParam } = route;
  const path = idParam !== undefined && opts.id !== undefined ? { [idParam]: opts.id } : undefined;
  const input: InvokeInput = { body: data, ...(path !== undefined && { path }) };
  try {
    await operations.invoke(route.operation.id, input, requestOptions(opts.signal));
  } catch (error) {
    const remaining = errorForListedFields(error, opts.fields);
    if (remaining !== undefined) throw remaining;
  }
}

export function serverValidation(context: ServerValidationContext): AdminForm["validateOnServer"] {
  return async (values, opts = {}) => {
    const { route } = context;
    const data = withoutHidden(values, context.fields);
    switch (route.kind) {
      case "none":
        throw noServerRoute(context.subject);
      case "request":
        return route.send(validateRequest(context.mode, data, opts), requestOptions(opts.signal));
      case "operation":
        return invokeRoute(context.operations, route, data, opts);
    }
  };
}
