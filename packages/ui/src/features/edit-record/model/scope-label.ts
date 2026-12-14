import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { useQueryClient } from "@tanstack/react-query";
import { moneyOf, recordFace, relationResource, useTemplateFormat } from "@/entities/resource";
import { keys, useAdmin } from "@/shared/api";
import type { ScopeFormat } from "@/shared/api";
import { useFormat, useLabel } from "@/shared/i18n";

const RECORD_PATH = /^\$record\./;
const PARENT_PATH = /^\$parent\./;

type Labeler = (def: ResourceDef | undefined, parent?: ResourceDef) => ScopeFormat;

interface Owned {
  readonly def: ResourceDef;
  readonly field: FieldDef;
}

function owned(
  defs: readonly (ResourceDef | undefined)[],
  matches: (field: FieldDef) => boolean,
): Owned | undefined {
  for (const def of defs) {
    const field = def?.fields.find(matches);
    if (def !== undefined && field !== undefined) return { def, field };
  }
  return undefined;
}

export function useScopeLabeler(): Labeler {
  const admin = useAdmin();
  const label = useLabel();
  const client = useQueryClient();
  const format = useFormat();
  const styled = useTemplateFormat();
  return (def, parent) => (read) => {
    const { path, value, style } = read;
    if (style === undefined) return undefined;
    if (style !== "label" && style !== "money") return styled(def)(read);
    const own = path.replace(RECORD_PATH, "");
    const name = own.replace(PARENT_PATH, "");
    const defs = name === own ? [def, parent] : [parent];
    if (style === "money") {
      const last = name.split(".").at(-1);
      const field = owned(defs, (candidate) => candidate.name === last)?.field;
      const money =
        field?.type === "money"
          ? moneyOf(field, { [field.name]: value }, format.currency)
          : undefined;
      if (money !== undefined)
        return format.moneyIn(money.amount, money.currency, money.exact, money.sign);
      return typeof value === "number" ? format.money(value) : undefined;
    }
    const hit = owned(defs, (candidate) => candidate.name === name);
    if (hit === undefined) return undefined;
    const { field } = hit;
    if (field.type === "relation") {
      const target = relationResource(field);
      const related = admin.findResource(target)?.def;
      if (target === undefined || related === undefined) return undefined;
      const row =
        isRecord(value) || (typeof value !== "string" && typeof value !== "number")
          ? value
          : client.getQueryData(keys.record(target, value));
      return isRecord(row) ? recordFace(related, row).title : undefined;
    }
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? label.enumValue(hit.def, field, value)
      : undefined;
  };
}

export function useScopeLabel(def: ResourceDef | undefined, parent?: ResourceDef): ScopeFormat {
  return useScopeLabeler()(def, parent);
}
