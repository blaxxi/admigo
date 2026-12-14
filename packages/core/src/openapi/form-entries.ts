import { AdminError } from "../errors.js";
import { toIsoString } from "../internal/iso-date.js";
import { isRecord } from "../primitives/value.js";
import { DEFAULT_FORM_ENCODING } from "./conventions.js";
import type { FormEncoding } from "./mapping-types.js";

export type FormEntry = readonly [key: string, value: string | Blob];

const EMPTY_VALUE = "";
const PARENT_PLACEHOLDER = "{parent}";
const KEY_PLACEHOLDER = "{key}";

interface Walk {
  readonly encoding: FormEncoding;
  readonly ancestors: Set<object>;
}

export function isNestedValue(value: unknown): value is Record<string, unknown> | unknown[] {
  return (
    Array.isArray(value) ||
    (isRecord(value) && !(value instanceof Blob) && !(value instanceof Date))
  );
}

function leafValue(key: string, value: unknown, encoding: FormEncoding): string | Blob {
  if (value === null) return encoding.nullValue;
  if (typeof value === "boolean") return value ? encoding.trueValue : encoding.falseValue;
  if (value instanceof Date) return toIsoString(value, `Form field ${key}`);
  if (value instanceof Blob) return value;
  return String(value);
}

function childKey(parent: string, key: string, encoding: FormEncoding): string {
  return encoding.nestedKey
    .replaceAll(PARENT_PLACEHOLDER, () => parent)
    .replaceAll(KEY_PLACEHOLDER, () => key);
}

function nestedEntries(
  key: string,
  value: Record<string, unknown> | unknown[],
  walk: Walk,
): FormEntry[] {
  const { ancestors, encoding } = walk;
  if (ancestors.has(value)) {
    throw new AdminError("server", "Form data must not contain circular references");
  }
  const children = Object.entries(value);
  if (children.length === 0) return [[key, EMPTY_VALUE]];
  ancestors.add(value);
  const entries = children.flatMap(([name, child]) =>
    entriesOf(childKey(key, name, encoding), child, walk),
  );
  ancestors.delete(value);
  return entries;
}

function entriesOf(key: string, value: unknown, walk: Walk): FormEntry[] {
  if (value === undefined) return [];
  if (isNestedValue(value)) return nestedEntries(key, value, walk);
  return [[key, leafValue(key, value, walk.encoding)]];
}

export function formEntries(
  data: Record<string, unknown>,
  encoding: FormEncoding = DEFAULT_FORM_ENCODING,
): FormEntry[] {
  const walk: Walk = { encoding, ancestors: new Set<object>([data]) };
  return Object.entries(data).flatMap(([key, value]) => entriesOf(key, value, walk));
}
