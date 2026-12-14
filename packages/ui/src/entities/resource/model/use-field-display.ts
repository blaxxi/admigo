import type { FieldDef, ResourceDef } from "@admigo/core";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { FieldDisplay } from "@/shared/config";
import { pathOwner } from "./path-owner";

export function useFieldDisplay(def: ResourceDef, field: FieldDef): FieldDisplay | undefined {
  const { fields } = useSettings();
  const admin = useAdmin();
  const own = fields?.[def.name]?.[field.name];
  if (own !== undefined || !field.name.includes(".")) return own;
  const owner = pathOwner(def, field.name, (name) => admin.findResource(name)?.def);
  return owner.def === def ? undefined : fields?.[owner.def.name]?.[owner.name];
}
