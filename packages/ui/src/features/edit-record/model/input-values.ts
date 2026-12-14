import type { FieldDef } from "@admigo/core";

export const NONE = "";

export const UNSET = "unset";

export function textOf(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function placeholderOf(field: FieldDef, fallback: string | undefined): string | undefined {
  if (field.placeholder === false) return undefined;
  return field.placeholder ?? fallback;
}

export function namedEmpty(field: FieldDef): string | undefined {
  return field.required ? undefined : field.emptyText;
}
