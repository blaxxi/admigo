import { formEntries, isNestedValue } from "./form-entries.js";
import type { FormEncoding } from "./mapping-types.js";

function containsBinary(value: unknown, seen: WeakSet<object>): boolean {
  if (value instanceof Blob) return true;
  if (!isNestedValue(value) || seen.has(value)) return false;
  seen.add(value);
  return Object.values(value).some((child) => containsBinary(child, seen));
}

export function hasBinary(value: unknown): boolean {
  return containsBinary(value, new WeakSet());
}

export function toFormData(data: Record<string, unknown>, encoding?: FormEncoding): FormData {
  const form = new FormData();
  for (const [key, value] of formEntries(data, encoding)) form.append(key, value);
  return form;
}
