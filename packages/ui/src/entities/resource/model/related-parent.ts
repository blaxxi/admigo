import type { AdminResource, Id, ResolvedConfig, ResourceDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useAdmin } from "@/shared/api";
import { recordQuery } from "./record-queries";
import { idOf } from "@/shared/lib";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];
const PATH_PARAM = /\{([^/{}]+)\}/;

type Catalog = Pick<ResolvedConfig, "resources" | "operations">;

function fieldKey(catalog: Catalog, parent: ResourceDef, relation: RelationDef) {
  const child = catalog.resources.find((candidate) => candidate.name === relation.resource);
  const field = child?.fields.find((candidate) => candidate.name === relation.foreignKey);
  const target = field?.relation ?? field?.items?.relation;
  return target !== undefined && "resource" in target && target.resource === parent.name
    ? target.key
    : undefined;
}

function routeKey(catalog: Catalog, parent: ResourceDef, relation: RelationDef) {
  const operation = catalog.operations.find((candidate) => candidate.id === relation.operationId);
  const name = operation?.path.startsWith(`${parent.path}/`)
    ? PATH_PARAM.exec(operation.path.slice(parent.path.length))?.[1]
    : undefined;
  const key = operation?.params.find((param) => param.in === "path" && param.name === name)?.key;
  return parent.fields.some((field) => field.name === key) ? key : undefined;
}

function childKey(catalog: Catalog, parent: ResourceDef, relation: RelationDef) {
  const link = catalog.resources.find((candidate) => candidate.name === relation.resource)?.parent;
  return link?.resource === parent.name && link.field === relation.foreignKey
    ? link.key
    : undefined;
}

function relationParentKey(catalog: Catalog, parent: ResourceDef, relation: RelationDef): string {
  return (
    fieldKey(catalog, parent, relation) ??
    childKey(catalog, parent, relation) ??
    routeKey(catalog, parent, relation) ??
    parent.idField
  );
}

export function useRelationParents(
  parent: AdminResource,
  parentId: Id,
  relations: readonly RelationDef[],
): readonly (Id | undefined)[] {
  const admin = useAdmin();
  const keys = relations.map((relation) => relationParentKey(admin.config, parent.def, relation));
  const keyed = keys.some((key) => key !== parent.def.idField);
  const record = useQuery({ ...recordQuery(parent, parentId), enabled: keyed });
  return keys.map((key) => (key === parent.def.idField ? parentId : idOf(record.data?.[key])));
}
