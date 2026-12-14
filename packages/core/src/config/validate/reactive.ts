import { MAX_DEBOUNCE_MS } from "../../internal/limits.js";
import type {
  OperationDef,
  ComputeOn,
  FieldDef,
  LiveTrigger,
  ResourceDef,
} from "../../model/index.js";
import { findReactiveCycles, reactiveEdges, type ReactiveEdge } from "./reactive-cycles.js";
import type { ConfigIssue, ConfigIssueCode } from "../types.js";

interface Scope {
  readonly resource: ResourceDef;
  readonly operations: ReadonlyMap<string, OperationDef>;
  readonly issues: ConfigIssue[];
}

function fieldPath(scope: Scope, field: string): string {
  return `resources.${scope.resource.name}.fields.${field}`;
}

interface Problem {
  readonly code: ConfigIssueCode;
  readonly field: string;
  readonly suffix: string;
  readonly message: string;
}

function report(scope: Scope, { code, field, suffix, message }: Problem): void {
  scope.issues.push({
    code,
    resource: scope.resource.name,
    field,
    path: `${fieldPath(scope, field)}.${suffix}`,
    message,
  });
}

export function liveTriggerProblem(live: LiveTrigger | undefined): string | undefined {
  if (typeof live !== "object") return undefined;
  const { debounceMs } = live;
  if (Number.isInteger(debounceMs) && debounceMs >= 0 && debounceMs <= MAX_DEBOUNCE_MS) {
    return undefined;
  }
  return `debounceMs must be an integer between 0 and ${MAX_DEBOUNCE_MS}`;
}

function checkLive(field: FieldDef, scope: Scope): void {
  const message = liveTriggerProblem(field.live);
  if (message === undefined) return;
  report(scope, {
    code: "live.invalidDebounce",
    field: field.name,
    suffix: "live.debounceMs",
    message,
  });
}

function checkDependencies(field: FieldDef, computeOn: ComputeOn, scope: Scope): void {
  const known = new Set(scope.resource.fields.map((f) => f.name));
  for (const name of computeOn.dependsOn) {
    if (name === field.name) {
      report(scope, {
        code: "computeOn.selfDependency",
        field: field.name,
        suffix: "computeOn.dependsOn",
        message: `computeOn dependsOn lists the field itself "${name}"`,
      });
    } else if (!known.has(name)) {
      report(scope, {
        code: "computeOn.unknownDependency",
        field: field.name,
        suffix: "computeOn.dependsOn",
        message: `computeOn dependsOn references unknown field "${name}"`,
      });
    }
  }
}

function checkTargets(field: FieldDef, computeOn: ComputeOn, scope: Scope): void {
  const byName = new Map(scope.resource.fields.map((f) => [f.name, f]));
  for (const name of computeOn.sets) {
    const target = byName.get(name);
    if (target === undefined) {
      report(scope, {
        code: "computeOn.unknownTarget",
        field: field.name,
        suffix: "computeOn.sets",
        message: `computeOn sets references unknown field "${name}"`,
      });
    } else if (target.readOnly) {
      report(scope, {
        code: "computeOn.readOnlyTarget",
        field: field.name,
        suffix: "computeOn.sets",
        message: `computeOn sets includes read-only field "${name}"`,
      });
    }
  }
}

function checkOperation(field: FieldDef, computeOn: ComputeOn, scope: Scope): void {
  if (scope.operations.has(computeOn.operationId)) return;
  report(scope, {
    code: "computeOn.unknownOperation",
    field: field.name,
    suffix: "computeOn.operationId",
    message: `computeOn references unknown operation "${computeOn.operationId}"`,
  });
}

function checkField(field: FieldDef, scope: Scope): void {
  checkLive(field, scope);
  if (field.computeOn === undefined) return;
  checkOperation(field, field.computeOn, scope);
  checkDependencies(field, field.computeOn, scope);
  checkTargets(field, field.computeOn, scope);
}

function isSelfDependency({ declaration, from, to, owner }: ReactiveEdge): boolean {
  return declaration === "computeOn" && from === owner && to === owner;
}

function checkCycles(scope: Scope): void {
  for (const cycle of findReactiveCycles(
    reactiveEdges(scope.resource.fields).filter((e) => !isSelfDependency(e)),
  )) {
    const { owner, declaration } = cycle.closingEdge;
    const message = `Reactive dependency cycle: ${cycle.nodes.join(" → ")}`;
    report(scope, { code: "reactive.cycle", field: owner, suffix: declaration, message });
  }
}

export function reactiveIssues(
  resource: ResourceDef,
  operations: ReadonlyMap<string, OperationDef>,
): ConfigIssue[] {
  const scope: Scope = { resource, operations, issues: [] };
  for (const field of resource.fields) checkField(field, scope);
  checkCycles(scope);
  return scope.issues;
}
