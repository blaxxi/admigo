import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { dataShape, relationResource } from "@/entities/resource";
import type { FindResource } from "@/entities/resource";

export function subjectField(def: ResourceDef, find: FindResource): FieldDef | undefined {
  const relations = def.fields.filter(
    (field) =>
      field.type === "relation" &&
      field.relation?.kind === "belongsTo" &&
      relationResource(field) !== def.name,
  );
  const shapeOf = (field: FieldDef) => {
    const target = find(relationResource(field) ?? "");
    return target === undefined ? undefined : dataShape(target, find);
  };
  return (
    relations.find((field) => shapeOf(field)?.latitude !== undefined) ??
    relations.find((field) => {
      const shape = shapeOf(field);
      return shape?.email !== undefined || shape?.avatar !== undefined;
    })
  );
}

export function subjectKey(value: unknown): string {
  const key: unknown = isRecord(value) ? value["id"] : value;
  return typeof key === "string" || typeof key === "number" ? String(key) : "";
}
