import type {
  FieldCheck,
  FieldDef,
  OperationDef,
  ResourceDef,
  RuleSource,
  ServerValidation,
} from "../../model/index.js";
import type { DataAdapter } from "../../adapter/types.js";
import type { ConfigIssue, ConfigIssueCode } from "../types.js";
import { liveTriggerProblem } from "./reactive.js";

type Operations = ReadonlyMap<string, OperationDef>;
type Capabilities = Pick<DataAdapter, "capabilities">;

interface Owner {
  readonly resource: string;
  readonly field: string;
  readonly path: string;
}

interface Route {
  readonly operationId: string;
}

function issue(owner: Owner, code: ConfigIssueCode, suffix: string, message: string): ConfigIssue {
  return {
    code,
    resource: owner.resource,
    field: owner.field,
    path: suffix === "" ? owner.path : `${owner.path}.${suffix}`,
    message,
  };
}

function hasSeveralPathParams(operation: OperationDef | undefined): boolean {
  return (operation?.params.filter((param) => param.in === "path").length ?? 0) > 1;
}

function severalPathParams(owner: Owner, suffix: string, operationId: string): ConfigIssue {
  const message = `Validation operation "${operationId}" has several path params`;
  return issue(owner, "validation.multiplePathParams", suffix, message);
}

function referenceIssues(
  owner: Owner,
  suffix: string,
  operationId: string,
  operations: Operations,
): ConfigIssue[] {
  const operation = operations.get(operationId);
  if (operation === undefined) return [unknownOperation(owner, suffix, operationId)];
  return hasSeveralPathParams(operation) ? [severalPathParams(owner, suffix, operationId)] : [];
}

function unknownOperation(owner: Owner, suffix: string, operationId: string): ConfigIssue {
  const message = `Validation references unknown operation "${operationId}"`;
  return issue(owner, "validation.unknownOperation", suffix, message);
}

function serverRoute(server: ServerValidation | undefined): Route | undefined {
  return typeof server === "object" ? server : undefined;
}

function routeIssues(
  owner: Owner,
  server: Route | undefined,
  rules: RuleSource | undefined,
  operations: Operations,
): ConfigIssue[] {
  const serverIssues =
    server === undefined
      ? []
      : referenceIssues(owner, "server.operationId", server.operationId, operations);
  const rulesIssues =
    rules?.kind === "operation"
      ? referenceIssues(owner, "rules.operationId", rules.operationId, operations)
      : [];
  return [...serverIssues, ...rulesIssues];
}

function requestRouteIssues(
  owner: Owner,
  resource: ResourceDef,
  adapter: Capabilities | undefined,
): ConfigIssue[] {
  if (resource.validation?.server !== "request" || adapter === undefined) return [];
  if (adapter.capabilities(resource).validateOnly === true) return [];
  const message = `Request validation needs an adapter with validateOnly for "${resource.name}"`;
  return [issue(owner, "validation.unsupported", "server", message)];
}

function resourceSettingsIssues(
  resource: ResourceDef,
  operations: Operations,
  adapter: Capabilities | undefined,
): ConfigIssue[] {
  const settings = resource.validation;
  if (settings === undefined) return [];
  const owner = {
    resource: resource.name,
    field: "",
    path: `resources.${resource.name}.validation`,
  };
  const issues = [
    ...routeIssues(owner, serverRoute(settings.server), settings.rules, operations),
    ...requestRouteIssues(owner, resource, adapter),
  ];
  const liveProblem = liveTriggerProblem(settings.live);
  if (liveProblem === undefined) return issues;
  return [...issues, issue(owner, "live.invalidDebounce", "live.debounceMs", liveProblem)];
}

function dependencyIssue(owner: Owner, field: FieldDef, name: string): ConfigIssue {
  if (name === field.name) {
    const message = `Check dependsOn lists the field itself "${name}"`;
    return issue(owner, "check.selfDependency", "dependsOn", message);
  }
  const message = `Check dependsOn references unknown field "${name}"`;
  return issue(owner, "check.unknownDependency", "dependsOn", message);
}

function checkIssues(
  resource: ResourceDef,
  field: FieldDef,
  check: FieldCheck,
  operations: Operations,
): ConfigIssue[] {
  const owner = {
    resource: resource.name,
    field: field.name,
    path: `resources.${resource.name}.fields.${field.name}.check`,
  };
  const known = new Set(resource.fields.map((f) => f.name));
  const issues = (check.dependsOn ?? [])
    .filter((name) => name === field.name || !known.has(name))
    .map((name) => dependencyIssue(owner, field, name));
  const operation = operations.get(check.operationId);
  if (operation === undefined) {
    const message = `Check references unknown operation "${check.operationId}"`;
    return [issue(owner, "check.unknownOperation", "operationId", message), ...issues];
  }
  if (!hasSeveralPathParams(operation)) return issues;
  const message = `Check operation "${check.operationId}" has several path params`;
  return [issue(owner, "check.multiplePathParams", "operationId", message), ...issues];
}

export function resourceValidationIssues(
  resource: ResourceDef,
  operations: Operations,
  adapter: Capabilities | undefined,
): ConfigIssue[] {
  const fieldIssues = resource.fields.flatMap((field) =>
    field.check === undefined ? [] : checkIssues(resource, field, field.check, operations),
  );
  return [...resourceSettingsIssues(resource, operations, adapter), ...fieldIssues];
}

export function operationValidationIssues(
  operation: OperationDef,
  operations: Operations,
): ConfigIssue[] {
  const settings = operation.validation;
  if (settings === undefined) return [];
  const owner = {
    resource: operation.resource ?? "",
    field: "",
    path: `operations.${operation.id}.validation`,
  };
  const own = hasSeveralPathParams(operation) ? [severalPathParams(owner, "", operation.id)] : [];
  return [...own, ...routeIssues(owner, serverRoute(settings.server), settings.rules, operations)];
}
