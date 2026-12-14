import type { Writable } from "type-fest";
import type { InvokeInput } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { withoutUndefined } from "../internal/defined.js";
import type {
  FieldCheck,
  FieldDef,
  Id,
  OperationDef,
  OperationParam,
  ValidationMode,
} from "../model/index.js";
import { pathParams } from "./form-validation.js";
import type { OperationRunner } from "./form-validation.js";
import { notFound } from "./not-found.js";
import { requestOptions } from "./server-validation.js";
import type { AdminForm } from "./types.js";

interface CheckRoute {
  readonly check: FieldCheck;
  readonly operation: OperationDef;
  readonly pathParam?: OperationParam;
}

export interface FieldCheckContext {
  readonly subject: string;
  readonly mode: ValidationMode;
  readonly operations: OperationRunner;
}

export interface FieldChecks {
  readonly fields: readonly FieldDef[];
  readonly checkField: AdminForm["checkField"];
}

const QUERY_METHODS: ReadonlySet<OperationDef["method"]> = new Set(["get", "delete"]);

function checkRoute(check: FieldCheck, context: FieldCheckContext): CheckRoute | undefined {
  const { mode, operations } = context;
  if (mode === "client" || !operations.invokable) return undefined;
  const operation = operations.lookup(check.operationId);
  if (operation === undefined) return undefined;
  const params = pathParams(operation);
  const [pathParam] = params;
  if (params.length > 1) return undefined;
  return { check, operation, ...(pathParam !== undefined && { pathParam }) };
}

function withoutCheck(field: FieldDef): FieldDef {
  const copy: Writable<FieldDef> = { ...field };
  delete copy.check;
  return copy;
}

function picked(
  values: Record<string, unknown>,
  names: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    names.filter((name) => Object.hasOwn(values, name)).map((name) => [name, values[name]]),
  );
}

function checkData(
  check: FieldCheck,
  field: string,
  values: Record<string, unknown>,
  id: Id | undefined,
): Record<string, unknown> {
  const value = Object.hasOwn(values, field) ? values[field] : undefined;
  return {
    [check.param ?? field]: value,
    ...picked(values, check.dependsOn ?? []),
    ...(check.idParam !== undefined && id !== undefined && { [check.idParam]: id }),
  };
}

function pathInput(route: CheckRoute, id: Id | undefined): InvokeInput["path"] {
  const { pathParam } = route;
  return pathParam === undefined || id === undefined ? undefined : { [pathParam.name]: id };
}

function checkInput(
  route: CheckRoute,
  field: string,
  values: Record<string, unknown>,
  id: Id | undefined,
): InvokeInput | undefined {
  const path = pathInput(route, id);
  if (route.pathParam?.required === true && path === undefined) return undefined;
  const data = checkData(route.check, field, values, id);
  const payload = QUERY_METHODS.has(route.operation.method) ? { query: data } : { body: data };
  return { ...(path !== undefined && { path }), ...payload };
}

function ownMessages(
  fieldErrors: AdminError["fieldErrors"],
  key: string,
): readonly string[] | undefined {
  return fieldErrors !== undefined && Object.hasOwn(fieldErrors, key)
    ? fieldErrors[key]
    : undefined;
}

function fieldMessages(error: AdminError, field: string, check: FieldCheck): readonly string[] {
  const { fieldErrors, formError } = error;
  return (
    ownMessages(fieldErrors, check.param ?? field) ??
    ownMessages(fieldErrors, field) ?? [formError ?? error.message]
  );
}

function isDependencyKey(key: string, dependsOn: readonly string[]): boolean {
  return dependsOn.some((name) => key === name || key.startsWith(`${name}.`));
}

function dependencyErrors(error: AdminError, check: FieldCheck): AdminError["fieldErrors"] {
  const dependsOn = check.dependsOn ?? [];
  const entries = Object.entries(error.fieldErrors ?? {});
  return Object.fromEntries(entries.filter(([key]) => isDependencyKey(key, dependsOn)));
}

function checkError(error: unknown, field: string, check: FieldCheck): unknown {
  if (!(error instanceof AdminError) || error.kind !== "validation") return error;
  return new AdminError("validation", error.message, {
    ...withoutUndefined({ status: error.status, delivery: error.delivery }),
    fieldErrors: { ...dependencyErrors(error, check), [field]: fieldMessages(error, field, check) },
    cause: error,
  });
}

function unavailable(field: string, subject: string): AdminError {
  return new AdminError("unsupported", `Check of "${field}" is not available for "${subject}"`, {
    delivery: "notSent",
  });
}

export function fieldChecks(
  declared: readonly FieldDef[],
  context: FieldCheckContext,
): FieldChecks {
  const routes = new Map<string, CheckRoute>();
  const fields = declared.map((field) => {
    if (field.check === undefined) return field;
    const route = checkRoute(field.check, context);
    if (route === undefined) return withoutCheck(field);
    routes.set(field.name, route);
    return field;
  });
  const declaredChecks = new Set(declared.filter((f) => f.check !== undefined).map((f) => f.name));

  async function checkField(
    field: string,
    values: Record<string, unknown>,
    opts: Parameters<AdminForm["checkField"]>[2] = {},
  ): Promise<void> {
    const route = routes.get(field);
    if (route === undefined) {
      if (declaredChecks.has(field)) throw unavailable(field, context.subject);
      throw notFound(`Field "${field}" of "${context.subject}" has no check`);
    }
    const input = checkInput(route, field, values, opts.id);
    if (input === undefined) return;
    try {
      await context.operations.invoke(route.operation.id, input, requestOptions(opts.signal));
    } catch (error) {
      throw checkError(error, field, route.check);
    }
  }

  return { fields, checkField };
}
