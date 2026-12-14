import type { FieldDef, Id, OperationDef, ResourceDef } from "@admigo/core";
import { escapeRegExp } from "es-toolkit/string";

function memberSegment(def: ResourceDef, operation: OperationDef): string | undefined {
  if (operation.resource !== def.name || operation.scope !== "member") return undefined;
  const member = new RegExp(`^${escapeRegExp(def.path)}/\\{[^}]+\\}/([^/{]+)`);
  return member.exec(operation.path)?.[1];
}

function ownerNames(def: ResourceDef): ReadonlySet<string> {
  return new Set([
    ...def.fields.map((field) => field.name),
    ...(def.relations ?? []).map((relation) => relation.name),
  ]);
}

function serviceIds(def: ResourceDef): ReadonlySet<string> {
  const server = def.validation?.server;
  const rules = def.validation?.rules;
  const routes = [
    typeof server === "object" ? server.operationId : undefined,
    rules?.kind === "operation" ? rules.operationId : undefined,
  ];
  const writes = (def.writes?.transitions ?? []).flatMap((route) => [
    route.operation,
    route.bulk?.operation,
  ]);
  return new Set(
    [
      ...def.fields.map((field) => field.check?.operationId),
      ...routes,
      ...writes,
      def.writes?.create?.operation,
    ].filter((id) => id !== undefined),
  );
}

export function isFieldOperation(def: ResourceDef, operation: OperationDef): boolean {
  if (serviceIds(def).has(operation.id)) return true;
  const segment = memberSegment(def, operation);
  return segment !== undefined && ownerNames(def).has(segment);
}

export function fieldOperations(
  operations: readonly OperationDef[],
  def: ResourceDef,
  name: string,
): readonly OperationDef[] {
  return operations.filter((operation) => memberSegment(def, operation) === name);
}

const BINARY: ReadonlySet<FieldDef["type"]> = new Set(["image", "file"]);

export function pathInput(
  operation: OperationDef,
  ids: readonly Id[],
): Readonly<Record<string, Id>> {
  const names = operation.params.filter((param) => param.in === "path").map((param) => param.name);
  return Object.fromEntries(
    names.flatMap((name, index) => {
      const id = ids[index];
      return id === undefined ? [] : [[name, id]];
    }),
  );
}

export function bodyName(operation: OperationDef, kind: "binary" | "list"): string | undefined {
  return operation.body?.fields.find((field) =>
    kind === "binary" ? BINARY.has(field.type) : field.type === "list",
  )?.name;
}
