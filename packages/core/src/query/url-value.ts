import { AdminError } from "../errors.js";
import { isIsoDateString, toIsoString } from "../internal/iso-date.js";
import { canonicalText, isMoneyAmount } from "../internal/exact-number.js";
import { isMembershipOp } from "../model/index.js";
import type { FieldDef, FieldType, Filter, FilterOp } from "../model/index.js";

export interface DecodedValue {
  readonly value: unknown;
}

function rejectValue(op: FilterOp, problem: string): never {
  throw new AdminError("validation", `Filter operator "${op}" ${problem}`);
}

export function encodeValue(value: unknown, op: FilterOp): string {
  if (typeof value === "string") return value;
  if (value instanceof Date) return toIsoString(value, "Filter value");
  if (typeof value === "bigint") return rejectValue(op, "cannot take a bigint value");
  if (typeof value === "number" && !Number.isFinite(value)) {
    return rejectValue(op, "cannot take a non-finite number");
  }
  if ((value === null || value === undefined) && op !== "isNull") {
    return rejectValue(op, 'cannot take null; use the "isNull" operator');
  }
  return JSON.stringify(value) ?? "null";
}

function parseJson(raw: string): DecodedValue | undefined {
  try {
    return { value: JSON.parse(raw) };
  } catch {
    return undefined;
  }
}

function canonicalNumber(raw: string): number | undefined {
  const value = parseJson(raw)?.value;
  return typeof value === "number" && String(value) === raw ? value : undefined;
}

function decodeNumber(raw: string, integerOnly: boolean): DecodedValue | undefined {
  const value = canonicalNumber(raw);
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return integerOnly && !Number.isSafeInteger(value) ? undefined : { value };
}

function decodeMoney(field: FieldDef, raw: string): DecodedValue | undefined {
  const minor = field.money?.scale === "minor";
  if (field.money?.encoding !== "string") return decodeNumber(raw, minor);
  return isMoneyAmount(raw, minor) && raw === canonicalText(raw) ? { value: raw } : undefined;
}

function decodeBoolean(raw: string): DecodedValue | undefined {
  const parsed = parseJson(raw);
  return typeof parsed?.value === "boolean" ? parsed : undefined;
}

function decodeEnum(field: FieldDef, raw: string): DecodedValue | undefined {
  const match = field.enumValues?.find((candidate) => String(candidate) === raw);
  return match === undefined ? undefined : { value: match };
}

function decodeRelation(raw: string): DecodedValue {
  const value = canonicalNumber(raw);
  return value !== undefined && Number.isSafeInteger(value) ? { value } : { value: raw };
}

function decodeMember(raw: string): DecodedValue | undefined {
  return raw === "" ? undefined : decodeRelation(raw);
}

function decodeIsoDate(raw: string): DecodedValue | undefined {
  return isIsoDateString(raw) ? { value: raw } : undefined;
}

function decodeByFieldType(field: FieldDef, raw: string): DecodedValue | undefined {
  switch (field.type) {
    case "string":
    case "text":
    case "email":
    case "url":
      return { value: raw };
    case "integer":
      return decodeNumber(raw, true);
    case "number":
      return decodeNumber(raw, false);
    case "money":
      return decodeMoney(field, raw);
    case "boolean":
      return decodeBoolean(raw);
    case "date":
    case "datetime":
      return decodeIsoDate(raw);
    case "enum":
      return decodeEnum(field, raw);
    case "relation":
      return decodeRelation(raw);
    case "json":
    case "object":
    case "list":
    case "translatable":
    case "file":
    case "image":
      return undefined;
  }
}

export function decodeValue(field: FieldDef, op: FilterOp, raw: string): DecodedValue | undefined {
  switch (op) {
    case "isNull":
      return decodeBoolean(raw);
    case "contains":
    case "startsWith":
      return { value: raw };
    case "eq":
    case "neq":
    case "lt":
    case "lte":
    case "gt":
    case "gte":
    case "in":
    case "notIn":
      return decodeByFieldType(field, raw);
    case "hasAny":
    case "hasAll":
    case "hasNone":
      return decodeMember(raw);
  }
}

const UNFILTERABLE_TYPES: ReadonlySet<FieldType> = new Set([
  "json",
  "object",
  "list",
  "translatable",
  "file",
  "image",
]);
const NULLABLE_ONLY_TYPES: ReadonlySet<FieldType> = new Set(["file", "image"]);

export function isFilterable(field: FieldDef, op: FilterOp): boolean {
  if (isMembershipOp(op)) return field.type === "list";
  if (op === "isNull" && NULLABLE_ONLY_TYPES.has(field.type)) return true;
  return !UNFILTERABLE_TYPES.has(field.type);
}

export function takesList(op: FilterOp): boolean {
  return op === "in" || op === "notIn" || isMembershipOp(op);
}

function isInList(filter: Filter): filter is Filter & { readonly value: readonly unknown[] } {
  return takesList(filter.op) && Array.isArray(filter.value);
}

export function encodeFilterValues(filter: Filter): string[] {
  if (isMembershipOp(filter.op) && (!isInList(filter) || filter.value.length === 0)) {
    throw new AdminError("validation", `Filter operator "${filter.op}" needs a nonempty list`);
  }
  if (!isInList(filter)) return [encodeValue(filter.value, filter.op)];
  const [only] = filter.value;
  if (filter.value.length === 1 && only === "") {
    throw new AdminError(
      "validation",
      'Filter operator "in" cannot take a list holding only an empty string',
    );
  }
  return filter.value.map((value) => encodeValue(value, filter.op));
}

export function filterValueIssue(field: FieldDef, filter: Filter): string | undefined {
  if (!isFilterable(field, filter.op)) {
    return `Field "${field.name}" of type "${field.type}" cannot be filtered with "${filter.op}"`;
  }
  try {
    const invalid = encodeFilterValues(filter).some(
      (raw) => decodeValue(field, filter.op, raw) === undefined,
    );
    return invalid
      ? `Filter value is not valid for field "${field.name}" of type "${field.type}"`
      : undefined;
  } catch (error) {
    if (error instanceof AdminError) return error.message;
    throw error;
  }
}
