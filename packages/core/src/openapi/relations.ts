import type { FieldDef, OperationDef, RelationDef, ResourceDef } from "../model/index.js";
import { foreignKeyPrefix } from "./foreign-key.js";
import { labelFromName } from "../primitives/name.js";

const ITEM_SEGMENT = /^\{[^/{}]+\}$/;
const TRAILING_SLASH = /\/+$/;

function lastSegment(path: string): string | undefined {
  return path.split("/").filter(Boolean).at(-1);
}

function foreignKeysTo(child: ResourceDef, parent: ResourceDef): string[] {
  return child.fields
    .filter(
      (f) =>
        foreignKeyPrefix(f.name) !== undefined &&
        f.relation?.kind === "belongsTo" &&
        "resource" in f.relation &&
        f.relation.resource === parent.name,
    )
    .map((f) => f.name);
}

function listsBy(child: ResourceDef, name: string): boolean {
  const field = child.fields.find((candidate) => candidate.name === name);
  if (field?.filterOps === undefined || field.filterOps.includes("eq")) return true;
  return field.filterParams?.eq !== undefined || child.listing?.page?.kind !== "cursor";
}

function linksTo(field: FieldDef, parent: ResourceDef): boolean {
  const target = field.items?.relation;
  const resource = target !== undefined && "resource" in target ? target.resource : field.name;
  return (
    field.type === "list" &&
    field.filterOps?.includes("hasAny") === true &&
    resource === parent.name
  );
}

function linkListsTo(child: ResourceDef, parent: ResourceDef): string[] {
  return child.fields.filter((field) => linksTo(field, parent)).map((field) => field.name);
}

function isNestedListOf(operation: OperationDef, parent: ResourceDef, child: ResourceDef): boolean {
  const path = operation.path.replace(TRAILING_SLASH, "");
  if (operation.method !== "get" || !path.startsWith(`${parent.path}/`)) return false;
  const [item, segment, ...rest] = path.slice(parent.path.length + 1).split("/");
  return (
    rest.length === 0 &&
    item !== undefined &&
    ITEM_SEGMENT.test(item) &&
    segment === lastSegment(child.path)
  );
}

function nestedOperationId(
  parent: ResourceDef,
  child: ResourceDef,
  operations: readonly OperationDef[],
): string | undefined {
  return operations.find((o) => isNestedListOf(o, parent, child))?.id;
}

function relationName(child: ResourceDef, foreignKey: string, keyCount: number): string {
  return keyCount === 1 ? child.name : `${child.name}_by_${foreignKey}`;
}

function relationsFrom(
  child: ResourceDef,
  parent: ResourceDef,
  operations: readonly OperationDef[],
): RelationDef[] {
  const foreignKeys = foreignKeysTo(child, parent);
  const operationId =
    foreignKeys.length === 1 ? nestedOperationId(parent, child, operations) : undefined;
  const lists = linkListsTo(child, parent);
  const count = foreignKeys.length + lists.length;
  const reachable = foreignKeys.filter(
    (foreignKey) => operationId !== undefined || listsBy(child, foreignKey),
  );
  const related = (foreignKey: string, kind: RelationDef["kind"]): RelationDef => {
    const name = relationName(child, foreignKey, count);
    return { name, label: labelFromName(name), resource: child.name, foreignKey, kind };
  };
  return [
    ...reachable.map((foreignKey) => ({
      ...related(foreignKey, "hasMany"),
      ...(operationId !== undefined && { operationId }),
    })),
    ...lists.map((foreignKey) => related(foreignKey, "manyToMany")),
  ];
}

function reverseRelationsOf(
  parent: ResourceDef,
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[],
): RelationDef[] {
  return resources
    .flatMap((child) => relationsFrom(child, parent, operations))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function withReverseRelations(
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[],
): ResourceDef[] {
  return resources.map((parent) => {
    const relations = reverseRelationsOf(parent, resources, operations);
    return relations.length === 0 ? parent : { ...parent, relations };
  });
}
