import type { FieldDef, ResourceDef } from "@admigo/core";
import { snakeName } from "./measures";

const MAX_COLUMNS = 8;
const MIN_COLUMNS = 2;
const LIFECYCLE = /(^|_)(status|state|stage|phase|step|lifecycle)$/i;
const NOT_WORKFLOW =
  /(^|_)(type|kind|category|action|event|verb|code|format|locale|lang|currency|country)$/i;

function isGroupable(field: FieldDef): boolean {
  const count = field.enumValues?.length ?? 0;
  return (
    field.type === "enum" &&
    count >= MIN_COLUMNS &&
    count <= MAX_COLUMNS &&
    !field.readOnly &&
    field.writeOnly !== true &&
    field.union === undefined &&
    (field.filterOps === undefined || field.filterOps.includes("eq"))
  );
}

export function boardFields(def: ResourceDef): readonly FieldDef[] {
  if (!def.operations.update) return [];
  const groupable = def.fields.filter(
    (field) => isGroupable(field) && !NOT_WORKFLOW.test(snakeName(field.name)),
  );
  const lifecycle = groupable.filter((field) => LIFECYCLE.test(snakeName(field.name)));
  if (lifecycle.length === 0) return [];
  return [...lifecycle, ...groupable.filter((field) => !lifecycle.includes(field))];
}
