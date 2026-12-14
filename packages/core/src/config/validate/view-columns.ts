import type { FieldDef } from "../../model/index.js";

function hasPart(field: FieldDef, path: string): boolean {
  if (path === "") return false;
  if (hasColumnPath(field.fields ?? [], path)) return true;
  if (field.union?.discriminator === path) return true;
  if (field.union?.variants.some((variant) => hasColumnPath(variant.fields, path))) return true;
  if (field.items === undefined) return false;
  const separator = path.indexOf(".");
  const key = separator === -1 ? path : path.slice(0, separator);
  const known =
    field.type === "list"
      ? /^(0|[1-9]\d*)$/.test(key)
      : field.type === "translatable" && field.locales?.includes(key) === true;
  return known && (separator === -1 || hasPart(field.items, path.slice(separator + 1)));
}

export function hasColumnPath(fields: readonly FieldDef[], path: string): boolean {
  return fields.some(
    (field) =>
      field.name === path ||
      (path.startsWith(`${field.name}.`) && hasPart(field, path.slice(field.name.length + 1))),
  );
}
