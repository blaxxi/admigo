import { isId } from "@admigo/core/primitives";
import type { AdminResource, BulkSelection, Id, OperationDef, Query } from "@admigo/core";
import { get } from "es-toolkit/compat";

type Body = Readonly<Record<string, unknown>>;

export interface ListHolder {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly record?: Body;
}

export const PARENT_KEY = "$parent";

export type ActionTarget =
  | {
      readonly kind: "record";
      readonly id: Id;
      readonly record?: Body;
      readonly parent?: Readonly<Record<string, Id>>;
    }
  | { readonly kind: "selection"; readonly selection: BulkSelection }
  | {
      readonly kind: "list";
      readonly filters: Query["filters"];
      readonly parent?: Readonly<Record<string, Id>>;
      readonly holder?: ListHolder;
    }
  | { readonly kind: "none" };

function recordPath(
  operation: OperationDef,
  target: Extract<ActionTarget, { kind: "record" }>,
  chosen: Readonly<Record<string, Id>>,
): Readonly<Record<string, Id>> | undefined {
  const params = operation.params.filter(
    (param) => param.in === "path" && !Object.hasOwn(chosen, param.name),
  );
  if (params.length === 0) return undefined;
  const filled = params.flatMap((param): (readonly [string, Id])[] => {
    const keyed = param.key === undefined ? undefined : get(target.record, param.key);
    if (isId(keyed)) return [[param.name, keyed]];
    const inherited = target.parent?.[param.name];
    return inherited === undefined ? [] : [[param.name, inherited]];
  });
  const open = params.filter((param) => !filled.some(([name]) => name === param.name));
  const own =
    open.length === 1 && open[0] !== undefined ? [[open[0].name, target.id] as const] : [];
  return Object.fromEntries([...filled, ...own]);
}

function listPath(
  operation: OperationDef,
  parent: Readonly<Record<string, Id>> | undefined,
): Readonly<Record<string, Id>> | undefined {
  if (parent === undefined) return undefined;
  const filled = operation.params.flatMap((param): (readonly [string, Id])[] => {
    const value = param.in === "path" ? parent[param.name] : undefined;
    return value === undefined ? [] : [[param.name, value]];
  });
  return filled.length === 0 ? undefined : Object.fromEntries(filled);
}

function hasField(operation: OperationDef, name: string): boolean {
  return (operation.body?.fields ?? []).some((field) => field.name === name);
}

function paramValues(operation: OperationDef, values: Body, place: "path" | "query"): Body {
  return Object.fromEntries(
    operation.params
      .filter((param) => param.in === place && values[param.name] !== undefined)
      .map((param) => [param.name, values[param.name]]),
  );
}

function listParams(operation: OperationDef, target: ActionTarget): Body {
  if (target.kind !== "list") return {};
  return Object.fromEntries(
    operation.params.flatMap((param) => {
      if (param.in !== "query") return [];
      const filter = target.filters.find(
        (candidate) =>
          candidate.field === param.name && (candidate.op === "eq" || candidate.op === "in"),
      );
      return filter === undefined ? [] : [[param.name, filter.value] as const];
    }),
  );
}

function picked(operation: OperationDef, values: Body): Readonly<Record<string, Id>> {
  return Object.fromEntries(
    Object.entries(paramValues(operation, values, "path")).filter((entry): entry is [string, Id] =>
      isId(entry[1]),
    ),
  );
}

function withoutParams(operation: OperationDef, values: Body): Body {
  const names = new Set(operation.params.map((param) => param.name));
  const bodyNames = new Set((operation.body?.fields ?? []).map((field) => field.name));
  return Object.fromEntries(
    Object.entries(values).filter(([name]) => !names.has(name) || bodyNames.has(name)),
  );
}

export function fixedValues(operation: OperationDef | undefined): Body {
  return Object.fromEntries(
    (operation?.body?.fields ?? []).flatMap((field) =>
      field.fixed === undefined ? [] : [[field.name, field.fixed] as const],
    ),
  );
}

export interface InvokeParts {
  readonly path?: Readonly<Record<string, Id>>;
  readonly query?: Body;
  readonly body?: Body;
}

export function invokeInput(
  operation: OperationDef,
  target: ActionTarget,
  values: Body,
): InvokeParts {
  const chosen = picked(operation, values);
  const own =
    target.kind === "record"
      ? recordPath(operation, target, chosen)
      : target.kind === "list"
        ? listPath(operation, target.parent)
        : undefined;
  const path =
    own === undefined && Object.keys(chosen).length === 0 ? undefined : { ...own, ...chosen };
  const query = { ...listParams(operation, target), ...paramValues(operation, values, "query") };
  const selection =
    target.kind !== "selection"
      ? {}
      : hasField(operation, "selection")
        ? { selection: target.selection }
        : target.selection.kind === "ids" && hasField(operation, "ids")
          ? { ids: target.selection.ids }
          : {};
  const body =
    operation.body === undefined
      ? undefined
      : { ...withoutParams(operation, values), ...selection, ...fixedValues(operation) };
  return {
    ...(path === undefined ? {} : { path }),
    ...(Object.keys(query).length === 0 ? {} : { query }),
    ...(body === undefined ? {} : { body }),
  };
}
