import type { FieldDef, ResourceDef } from "@admigo/core";
import { findKind } from "@/shared/config";
import { memoByIdentity } from "@/shared/lib";
import type { FieldDisplay, KindLookup, StatusStyles } from "@/shared/config";
import { colorField } from "./color";
import { numberRole } from "./field-roles";
import { isGallery } from "./gallery";
import { isPhone, titleField } from "./presentation";
import { listShape } from "./structure";

export type CellKind =
  | "primary"
  | "id"
  | "relation"
  | "text"
  | "longText"
  | "email"
  | "phone"
  | "url"
  | "status"
  | "tag"
  | "money"
  | "number"
  | "year"
  | "date"
  | "datetime"
  | "payment"
  | "code"
  | "color"
  | "boolean"
  | "image"
  | "translation"
  | "list"
  | "gallery"
  | "chips"
  | "object"
  | "json"
  | "custom";

export interface KindLimits {
  readonly min: number;
  readonly max: number;
  readonly grows: boolean;
  readonly end: boolean;
}

export const KIND_LIMITS: Readonly<Record<CellKind, KindLimits>> = {
  primary: { min: 160, max: 320, grows: true, end: false },
  id: { min: 64, max: 112, grows: false, end: false },
  relation: { min: 120, max: 240, grows: true, end: false },
  text: { min: 104, max: 280, grows: true, end: false },
  longText: { min: 104, max: 280, grows: true, end: false },
  email: { min: 104, max: 280, grows: true, end: false },
  url: { min: 104, max: 280, grows: true, end: false },
  phone: { min: 136, max: 200, grows: false, end: false },
  status: { min: 104, max: 160, grows: false, end: false },
  tag: { min: 96, max: 220, grows: false, end: false },
  money: { min: 88, max: 140, grows: false, end: true },
  number: { min: 88, max: 140, grows: false, end: true },
  year: { min: 64, max: 96, grows: false, end: true },
  date: { min: 96, max: 160, grows: false, end: false },
  datetime: { min: 132, max: 220, grows: false, end: false },
  payment: { min: 96, max: 200, grows: false, end: false },
  code: { min: 96, max: 180, grows: false, end: false },
  color: { min: 96, max: 160, grows: false, end: false },
  boolean: { min: 88, max: 104, grows: false, end: false },
  image: { min: 88, max: 104, grows: false, end: false },
  translation: { min: 104, max: 280, grows: true, end: false },
  list: { min: 136, max: 280, grows: false, end: false },
  gallery: { min: 80, max: 104, grows: false, end: false },
  chips: { min: 104, max: 260, grows: false, end: false },
  object: { min: 120, max: 280, grows: true, end: false },
  json: { min: 104, max: 280, grows: true, end: false },
  custom: { min: 96, max: 200, grows: false, end: false },
};

export function isCellKind(name: string): name is CellKind {
  return Object.hasOwn(KIND_LIMITS, name);
}

export function hasCustomCell(lookup: KindLookup, def: ResourceDef, field: FieldDef): boolean {
  const kind = findKind(lookup, field, def.name);
  return kind?.Cell !== undefined && !kind.builtIn && !isCellKind(kind.name);
}

const CODE_NAMES = /(^|_)(sku|code|number|ref|reference|invoice|token|key)$/i;
const KIND_NAMES = /(^|_)(type|kind|category|tier)$/i;
const CODE_FORMATS: ReadonlySet<string> = new Set(["code", "identifier"]);
const CODE_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "enum"]);
const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer"]);

export function hasStatusStyle(def: ResourceDef, field: FieldDef, statuses: StatusStyles): boolean {
  return statuses[`${def.name}.${field.name}`] !== undefined;
}

export const cellKind = memoByIdentity(function cellKind(
  def: ResourceDef,
  field: FieldDef,
  statuses: StatusStyles,
): CellKind {
  if (field.name === titleField(def)?.name) return "primary";
  if (field.name === def.idField && field.type === "relation") return "relation";
  if (field.name === def.idField) return titleField(def) === undefined ? "primary" : "id";
  if (isPhone(field)) return "phone";
  if (!hasStatusStyle(def, field, statuses) && colorField(field) !== undefined) return "color";
  if (CODE_TYPES.has(field.type) && CODE_FORMATS.has(field.format ?? "")) return "code";
  if (field.type === "string" && CODE_NAMES.test(field.name)) return "code";
  if (field.type === "string" && KIND_NAMES.test(field.name)) return "tag";
  if (field.type === "enum") return hasStatusStyle(def, field, statuses) ? "status" : "tag";
  if (field.type === "boolean" && hasStatusStyle(def, field, statuses)) return "status";
  if (field.type === "json") return field.union === undefined ? "json" : "payment";
  const role = numberRole(field);
  if (role === "year") return "year";
  if (role === "identifier") return "code";
  if (field.type === "integer" || NUMERIC.has(field.type)) return "number";
  switch (field.type) {
    case "string":
      return "text";
    case "text":
      return "longText";
    case "email":
      return "email";
    case "url":
    case "file":
      return "url";
    case "money":
      return "money";
    case "boolean":
      return "boolean";
    case "date":
      return "date";
    case "datetime":
      return field.format === "date" ? "date" : "datetime";
    case "relation":
      return field.relation !== undefined &&
        "polymorphic" in field.relation &&
        field.relation.polymorphic.location === "value"
        ? "json"
        : "relation";
    case "image":
      return "image";
    case "translatable":
      return "translation";
    case "object":
      return field.fields === undefined || field.fields.length === 0 ? "json" : "object";
    case "list":
      if (field.items === undefined) return "json";
      if (isGallery(field)) return "gallery";
      return listShape(field) === "chips" ? "chips" : "list";
    default:
      return "text";
  }
});

export function shownKind(kind: CellKind, display: FieldDisplay | undefined): CellKind {
  if (display?.as === "chip" && kind === "text") return "tag";
  if (display?.item?.title !== undefined && kind === "gallery") return "list";
  return kind;
}
