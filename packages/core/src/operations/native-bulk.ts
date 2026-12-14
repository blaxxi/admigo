import { AdminError } from "../errors.js";
import { intentSegment } from "./intent.js";
import type { OperationDef, ResourceDef } from "../model/index.js";
import { hasSelectionObject } from "./selection-body.js";

export type BulkKind = "update" | "delete";

export type BulkOperationLookup =
  | { readonly kind: "found"; readonly operation: OperationDef }
  | { readonly kind: "absent" }
  | { readonly kind: "invalid"; readonly message: string };

export const BULK_KINDS = ["update", "delete"] as const satisfies readonly BulkKind[];

const INTENT_SEPARATORS = /[-_ ]/g;
const INTENTS: Readonly<Record<BulkKind, ReadonlySet<string>>> = {
  update: new Set(["bulkupdate", "updatemany"]),
  delete: new Set(["bulkdelete", "deletemany"]),
};

function normalizedIntent(operation: OperationDef): string {
  return intentSegment(operation).toLowerCase().replaceAll(INTENT_SEPARATORS, "");
}

function isBulkEndpoint(operation: OperationDef, r: ResourceDef): boolean {
  return (
    operation.resource === r.name &&
    operation.scope === "collection" &&
    hasSelectionObject(operation)
  );
}

function namedOperationId(r: ResourceDef, kind: BulkKind): string | undefined {
  switch (kind) {
    case "update":
      return r.bulk?.updateOperationId;
    case "delete":
      return r.bulk?.deleteOperationId;
  }
}

function namedOperationProblem(
  operation: OperationDef,
  r: ResourceDef,
  id: string,
): string | undefined {
  if (operation.resource !== r.name) {
    return `Bulk operation "${id}" does not belong to resource "${r.name}"`;
  }
  if (operation.scope !== "collection") {
    return `Bulk operation "${id}" is not a collection operation`;
  }
  if (!hasSelectionObject(operation)) return `Bulk operation "${id}" has no selection body`;
  return undefined;
}

function lookupNamed(
  r: ResourceDef,
  operations: readonly OperationDef[],
  id: string,
): BulkOperationLookup {
  const operation = operations.find((candidate) => candidate.id === id);
  if (operation === undefined) {
    return { kind: "invalid", message: `Bulk operation "${id}" is not defined` };
  }
  const message = namedOperationProblem(operation, r, id);
  return message === undefined ? { kind: "found", operation } : { kind: "invalid", message };
}

export function lookupBulkOperation(
  r: ResourceDef,
  operations: readonly OperationDef[],
  kind: BulkKind,
): BulkOperationLookup {
  const named = namedOperationId(r, kind);
  if (named !== undefined) return lookupNamed(r, operations, named);
  const detected = operations.find(
    (operation) => isBulkEndpoint(operation, r) && INTENTS[kind].has(normalizedIntent(operation)),
  );
  return detected === undefined ? { kind: "absent" } : { kind: "found", operation: detected };
}

export function bulkOperation(
  r: ResourceDef,
  operations: readonly OperationDef[],
  kind: BulkKind,
): OperationDef | undefined {
  const lookup = lookupBulkOperation(r, operations, kind);
  switch (lookup.kind) {
    case "found":
      return lookup.operation;
    case "absent":
      return undefined;
    case "invalid":
      throw new AdminError("server", lookup.message);
  }
}

export function nativeBulkOperationIds(
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[],
): ReadonlySet<string> {
  const ids = resources.flatMap((r) =>
    BULK_KINDS.filter((kind) => r.operations[kind]).flatMap((kind) => {
      const lookup = lookupBulkOperation(r, operations, kind);
      return lookup.kind === "found" ? [lookup.operation.id] : [];
    }),
  );
  return new Set(ids);
}

export function bulkMode(r: ResourceDef, operations: readonly OperationDef[]): "native" | "fanout" {
  const native = BULK_KINDS.filter(
    (kind) => lookupBulkOperation(r, operations, kind).kind === "found",
  );
  const covered = BULK_KINDS.every((kind) => !r.operations[kind] || native.includes(kind));
  return native.length > 0 && covered ? "native" : "fanout";
}
