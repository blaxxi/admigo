import type { Admin, AdminResource, FieldDef } from "@admigo/core";
import { editableFields } from "./form-values";
import { isHierarchical, relationResource } from "@/entities/resource";

export interface MoveTarget {
  readonly field: FieldDef;
  readonly target: AdminResource;
}

export function moveTargets(admin: Admin, resource: AdminResource): readonly MoveTarget[] {
  const { def } = resource;
  if (resource.capabilities().bulk === "none" || !def.operations.update) return [];
  return editableFields(def.fields, def.idField).flatMap((field): MoveTarget[] => {
    if (field.type !== "relation" || field.relation?.kind !== "belongsTo") return [];
    if (relationResource(field) === def.name) return [];
    const target = admin.findResource(relationResource(field));
    if (target === undefined || !target.def.operations.list || !isHierarchical(target.def)) {
      return [];
    }
    return [{ field, target }];
  });
}
