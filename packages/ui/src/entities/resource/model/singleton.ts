import type { ResourceDef } from "@admigo/core";

export function isOnePerParent(def: ResourceDef): boolean {
  if ((def.key ?? [def.idField]).length !== 1) return false;
  const id = def.fields.find((field) => field.name === def.idField);
  return id?.type === "relation" && id.relation?.kind === "belongsTo";
}
