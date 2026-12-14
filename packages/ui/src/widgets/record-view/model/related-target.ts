import { isRecord } from "@admigo/core/primitives";
import type { Admin, AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import { recordId, relationKey, relationResource } from "@/entities/resource";
import { idOf } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;

function foreignKey(def: ResourceDef, field: FieldDef): string {
  const twin = `${field.name}_id`;
  return def.fields.some((candidate) => candidate.name === twin) ? twin : field.name;
}

export interface RelatedTarget {
  readonly target: AdminResource;
  readonly id: Id;
  readonly key: string;
  readonly value: Id;
  readonly keyedBy?: string;
}

export function relatedTarget(
  admin: Admin,
  def: ResourceDef,
  field: FieldDef,
  record: Row,
): RelatedTarget | undefined {
  const target = admin.findResource(relationResource(field));
  if (target === undefined) return undefined;
  const key = foreignKey(def, field);
  const raw = record[field.name];
  if (isRecord(raw)) {
    const id = idOf(recordId(target.def, raw));
    return id === undefined ? undefined : { target, id, key, value: id };
  }
  const value = idOf(raw) ?? idOf(record[key]);
  const keyedBy = relationKey(field, target.def);
  if (value === undefined) return undefined;
  return keyedBy === undefined
    ? { target, id: value, key, value }
    : { target, id: value, key, value, keyedBy };
}
