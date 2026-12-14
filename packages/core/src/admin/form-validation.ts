import type { AdapterRequestOptions, DataAdapter, InvokeInput } from "../adapter/types.js";
import type { FormMode } from "../forms/types.js";
import type {
  LiveTrigger,
  OperationParam,
  OperationDef,
  ResourceDef,
  RuleSource,
  ServerValidation,
  ValidationMode,
} from "../model/index.js";
import type { AdminForm } from "./types.js";

export type ValidateRequest = Parameters<NonNullable<DataAdapter["validate"]>>[1];

export type SendValidation = (
  request: ValidateRequest,
  opts?: AdapterRequestOptions,
) => Promise<void>;

export interface OperationRunner {
  readonly invokable: boolean;
  lookup(operationId: string): OperationDef | undefined;
  invoke(operationId: string, input?: InvokeInput, opts?: AdapterRequestOptions): Promise<unknown>;
}

export type ServerRoute =
  | { readonly kind: "none" }
  | { readonly kind: "request"; readonly send: SendValidation }
  | { readonly kind: "operation"; readonly operation: OperationDef; readonly idParam?: string };

export interface ResolvedValidation {
  readonly settings: AdminForm["validation"];
  readonly route: ServerRoute;
  readonly ruleSource?: RuleSource;
}

interface RouteContext {
  readonly operations: OperationRunner;
  readonly idAvailable: boolean;
  readonly send?: SendValidation;
}

const DEFAULT_MODE: ValidationMode = "both";
const DEFAULT_LIVE: LiveTrigger = "blur";
const NO_ROUTE: ServerRoute = { kind: "none" };

export function pathParams(operation: OperationDef): readonly OperationParam[] {
  return operation.params.filter((param) => param.in === "path");
}

function rulesScope(
  source: RuleSource | undefined,
  operations: OperationRunner,
): AdminForm["validation"]["rules"] {
  if (source === undefined) return "none";
  if (source.kind === "record") return "record";
  const operation = operations.lookup(source.operationId);
  return operation !== undefined && pathParams(operation).length > 0 ? "record" : "form";
}

function needsRecord(source: RuleSource, operations: OperationRunner): boolean {
  if (source.kind === "record") return true;
  const operation = operations.lookup(source.operationId);
  return operation !== undefined && pathParams(operation).some((param) => param.required);
}

function usableRuleSource(
  source: RuleSource | undefined,
  idAvailable: boolean,
  operations: OperationRunner,
): RuleSource | undefined {
  if (source === undefined || idAvailable) return source;
  return needsRecord(source, operations) ? undefined : source;
}

function operationRoute(operationId: string, context: RouteContext): ServerRoute {
  const operation = context.operations.lookup(operationId);
  if (operation === undefined || !context.operations.invokable) return NO_ROUTE;
  const params = pathParams(operation);
  const [param] = params;
  if (param === undefined) return { kind: "operation", operation };
  if (params.length > 1 || (param.required && !context.idAvailable)) return NO_ROUTE;
  return { kind: "operation", operation, idParam: param.name };
}

function serverRoute(
  mode: ValidationMode,
  server: ServerValidation,
  context: RouteContext,
): ServerRoute {
  if (mode === "client" || server === "none") return NO_ROUTE;
  if (server !== "request") return operationRoute(server.operationId, context);
  return context.send === undefined ? NO_ROUTE : { kind: "request", send: context.send };
}

function resolved(
  mode: ValidationMode,
  live: LiveTrigger,
  source: RuleSource | undefined,
  route: ServerRoute,
  operations: OperationRunner,
): ResolvedValidation {
  const rules = rulesScope(source, operations);
  const settings = { mode, server: route.kind !== "none", live, rules };
  return { settings, route, ...(source !== undefined && { ruleSource: source }) };
}

export function resourceValidation(
  def: ResourceDef,
  formMode: FormMode,
  context: { readonly operations: OperationRunner; readonly send?: SendValidation },
): ResolvedValidation {
  const settings = def.validation;
  const mode = settings?.[formMode]?.mode ?? settings?.mode ?? DEFAULT_MODE;
  const idAvailable = formMode === "update";
  const route = serverRoute(mode, settings?.server ?? "request", { ...context, idAvailable });
  const live = settings?.live ?? DEFAULT_LIVE;
  const source = usableRuleSource(settings?.rules, idAvailable, context.operations);
  return resolved(mode, live, source, route, context.operations);
}

export function operationValidation(
  operation: OperationDef,
  operations: OperationRunner,
): ResolvedValidation {
  const settings = operation.validation;
  const mode = settings?.mode ?? DEFAULT_MODE;
  const route = serverRoute(mode, settings?.server ?? "none", { operations, idAvailable: true });
  return resolved(mode, DEFAULT_LIVE, settings?.rules, route, operations);
}
