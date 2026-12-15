import { isRecord } from "@admigo/core/primitives";
import type { Admin, AdminResource, FieldDef, OperationDef, ResourceDef } from "@admigo/core";
import { fieldOperations } from "./field-operations";

export interface LinkOperations {
  readonly attach?: OperationDef;
  readonly detach?: OperationDef;
  readonly sync?: OperationDef;
}

export interface LinkedRef {
  readonly id: string | number;
  readonly title: string;
  readonly record?: Readonly<Record<string, unknown>>;
}

const TITLE_NAMES = ["name", "title", "label"];

function relationOf(def: ResourceDef, name: string) {
  return (def.relations ?? []).find(
    (relation) => relation.kind === "manyToMany" && relation.name === name,
  );
}

export function linkedResourceName(def: ResourceDef, field: FieldDef): string {
  return relationOf(def, field.name)?.resource ?? field.name;
}

export function linkedTarget(
  admin: Admin,
  def: ResourceDef,
  field: FieldDef,
): AdminResource | undefined {
  return admin.findResource(linkedResourceName(def, field));
}

function byId(operations: readonly OperationDef[], id: string | undefined) {
  return id === undefined ? undefined : operations.find((operation) => operation.id === id);
}

export function pathCount(operation: OperationDef): number {
  return operation.params.filter((param) => param.in === "path").length;
}

function takesIds(operation: OperationDef): boolean {
  return (operation.body?.fields ?? []).some((field) => field.type === "list");
}

export function linkOperations(admin: Admin, def: ResourceDef, name: string): LinkOperations {
  const all = admin.config.operations;
  const relation = relationOf(def, name);
  const owned = fieldOperations(all, def, name);
  const attach =
    byId(all, relation?.attachOperationId) ??
    owned.find((operation) => operation.method === "post" && takesIds(operation));
  const detach =
    byId(all, relation?.detachOperationId) ??
    owned.find((operation) => operation.method === "delete" && pathCount(operation) === 2);
  const sync = owned.find(
    (operation) =>
      (operation.method === "put" || operation.method === "patch") &&
      takesIds(operation) &&
      operation !== attach,
  );
  return {
    ...(attach === undefined ? {} : { attach }),
    ...(detach === undefined ? {} : { detach }),
    ...(sync === undefined ? {} : { sync }),
  };
}

export function linkedRefs(value: unknown): readonly LinkedRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!isRecord(item)) return [];
    const id = item["id"];
    if (typeof id !== "string" && typeof id !== "number") return [];
    const title = TITLE_NAMES.map((name) => item[name]).find(
      (text): text is string => typeof text === "string" && text !== "",
    );
    return [{ id, title: title ?? `#${String(id)}`, record: item }];
  });
}
