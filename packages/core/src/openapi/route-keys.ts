import type { FieldDef } from "../model/index.js";
import { nameWords } from "../primitives/name.js";

const KEY_WORD = /\b(id|uuid|slug|key|code|handle|number)\s*\.?\s*$/i;
export const IDENTIFIER_NAMES = ["id", "uuid", "key", "slug", "code"];
const DISPLAY_NAMES = new Set(["name", "title", "label", "description", "text", "summary"]);
const KEY_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "enum", "integer", "relation"]);
const MEASURE = /(?:_count|_total|_sum|_avg|_at|_on|_date)$/;

export const SYNTHETIC_KEY = "_key";

export function routeKey(description: unknown): string | undefined {
  if (typeof description !== "string") return undefined;
  return KEY_WORD.exec(description.trim())?.[1]?.toLowerCase();
}

function has(fields: readonly FieldDef[], name: string): boolean {
  return fields.some((field) => field.name === name);
}

function nested(fields: readonly FieldDef[], name: string, part: string): string | undefined {
  const parent = fields.find((field) => field.name === name);
  return parent?.fields?.some((child) => child.name === part) === true
    ? `${name}.${part}`
    : undefined;
}

export function pickIdField(
  rows: readonly FieldDef[],
  record: readonly FieldDef[],
  key: string | undefined,
): string | undefined {
  if (key !== undefined && has(rows, key)) return key;
  const known = IDENTIFIER_NAMES.find((name) => has(rows, name));
  if (known !== undefined) return known;
  if (rows.length === 0 && has(record, "id")) return "id";
  return undefined;
}

export function compositeKey(rows: readonly FieldDef[]): readonly string[] {
  const own = ownKey(rows);
  if (own.length > 0) return own;
  return rows.flatMap((field) =>
    (field.type === "object" || field.type === "relation") &&
    field.required &&
    field.fields?.some((child) => child.name === "id") === true
      ? [`${field.name}.id`]
      : [],
  );
}

function ownKey(rows: readonly FieldDef[]): readonly string[] {
  return rows
    .filter(
      (field) =>
        field.required &&
        !field.nullable &&
        KEY_TYPES.has(field.type) &&
        !DISPLAY_NAMES.has(field.name) &&
        !MEASURE.test(field.name) &&
        (field.type !== "integer" || /(?:_id|Id)$/.test(field.name)),
    )
    .map((field) => field.name);
}

export function paramField(
  param: string,
  description: unknown,
  fields: readonly FieldDef[],
): string | undefined {
  const word = routeKey(description) ?? "id";
  const base = nameWords(param).join("_");
  const candidates = [`${base}_${word}`, `${param}${word.charAt(0).toUpperCase()}${word.slice(1)}`];
  const direct = candidates.find((name) => has(fields, name));
  if (direct !== undefined) return direct;
  return nested(fields, base, word) ?? nested(fields, param, word) ?? prefixed(fields, base, word);
}

function prefixed(fields: readonly FieldDef[], base: string, part: string): string | undefined {
  const holder = fields.find(
    (field) =>
      field.name.startsWith(`${base}_`) && field.fields?.some((child) => child.name === part),
  );
  return holder === undefined ? undefined : `${holder.name}.${part}`;
}
