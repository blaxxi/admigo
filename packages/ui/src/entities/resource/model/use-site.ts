import type { FieldDef, ResourceDef } from "@admigo/core";
import { useSettings } from "@/shared/config";
import { siteDomain } from "./site";

export function useSiteDomain(): (
  def: ResourceDef,
  field: FieldDef,
  value: unknown,
) => string | undefined {
  const { fields } = useSettings();
  return (def, field, value) => siteDomain(field, value, fields?.[def.name]?.[field.name]?.site);
}
