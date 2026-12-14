import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { isEqual } from "es-toolkit/predicate";

type Values = Record<string, unknown>;

const EDITABLE: ReadonlySet<FieldDef["type"]> = new Set([
  "string",
  "text",
  "number",
  "integer",
  "money",
  "boolean",
  "date",
  "datetime",
  "email",
  "url",
  "enum",
  "relation",
  "translatable",
]);
const ID_SUFFIX = /_id$/i;
const ITEM_PARTS: ReadonlySet<FieldDef["type"]> = new Set([
  "string",
  "text",
  "number",
  "integer",
  "money",
  "boolean",
  "date",
  "datetime",
  "email",
  "url",
  "enum",
]);

const LISTED_VALUES: ReadonlySet<FieldDef["type"]> = new Set([
  "string",
  "email",
  "url",
  "enum",
  "integer",
  "relation",
]);

export function isValueList(field: FieldDef): boolean {
  return (
    field.type === "list" &&
    field.items !== undefined &&
    !field.items.readOnly &&
    LISTED_VALUES.has(field.items.type)
  );
}

function editableParts(parts: readonly FieldDef[] | undefined): boolean {
  return (
    parts !== undefined &&
    parts.some((part) => !part.readOnly) &&
    parts.every((part) => part.readOnly || isEditablePart(part))
  );
}

function isEditablePart(part: FieldDef): boolean {
  return ITEM_PARTS.has(part.type) || isValueList(part) || isNested(part) || isRepeatable(part);
}

export function isRepeatable(field: FieldDef): boolean {
  return (
    field.type === "list" && field.items?.type === "object" && editableParts(field.items.fields)
  );
}

export function isNested(field: FieldDef): boolean {
  return field.type === "object" && editableParts(field.fields);
}

function isBlankItem(value: unknown): boolean {
  if (!isRecord(value)) return value === null || value === undefined || value === "";
  return Object.values(value).every((part) => part === null || part === undefined || part === "");
}

function hasForeignKeyTwin(fields: readonly FieldDef[], field: FieldDef): boolean {
  return (
    field.type === "relation" &&
    !ID_SUFFIX.test(field.name) &&
    fields.some((candidate) => candidate.name === `${field.name}_id`)
  );
}

const SERVER_STAMP =
  /^(date_?|last_?)?(created|updated|modified|deleted|inserted)(_?(at|on|date|time))?$/i;
const STAMPED: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);

function isServerManaged(field: FieldDef, idField: string | undefined): boolean {
  return (
    field.readOnly ||
    field.name === idField ||
    (STAMPED.has(field.type) && SERVER_STAMP.test(field.name))
  );
}

const UPLOADS: ReadonlySet<FieldDef["type"]> = new Set(["file", "image"]);

function isUpload(field: FieldDef): boolean {
  return UPLOADS.has(field.type) && field.writeOnly === true;
}

function isChoiceUnion(field: FieldDef): boolean {
  return field.union?.discriminator !== undefined;
}

export function editableFields(fields: readonly FieldDef[], idField?: string): readonly FieldDef[] {
  return fields.filter(
    (field) =>
      !isServerManaged(field, idField) &&
      (EDITABLE.has(field.type) ||
        isRepeatable(field) ||
        isNested(field) ||
        isValueList(field) ||
        (field.type === "list" && field.options !== undefined) ||
        isUpload(field) ||
        isChoiceUnion(field) ||
        field.upload !== undefined) &&
      (field.union === undefined || isChoiceUnion(field)) &&
      !hasForeignKeyTwin(fields, field),
  );
}

function fromRecord(field: FieldDef, value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (field.type === "relation" && isRecord(value)) return value.id ?? null;
  if (field.type === "date" && typeof value === "string") return value.slice(0, 10);
  if (field.type === "translatable" && typeof value === "string") {
    const source = field.locales?.[0];
    return source === undefined ? {} : { [source]: value };
  }
  return value;
}

function filled(value: Readonly<Values>): Values {
  return Object.fromEntries(
    Object.entries(value).filter(([, text]) => typeof text !== "string" || text.trim() !== ""),
  );
}

function firstChoice(field: FieldDef): unknown {
  return field.type === "enum" && field.required && !field.nullable
    ? field.enumValues?.[0]
    : undefined;
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null;
}

export function templateOf(field: FieldDef, values: Readonly<Values>): unknown {
  const initial = field.initial;
  if (initial?.by === undefined) return undefined;
  const by: unknown = values[initial.by];
  const key = typeof by === "string" || typeof by === "number" || typeof by === "boolean";
  return key ? structuredClone(initial.templates?.[String(by)]) : undefined;
}

function initialOf(field: FieldDef, source: Readonly<Values>): unknown {
  const found = (field.initial?.from ?? []).map((path) => get(source, path)).find(present);
  return present(found) ? found : templateOf(field, source);
}

function startValue(field: FieldDef, value: unknown): unknown {
  if (field.type === "translatable" && !isRecord(value)) return {};
  if (field.type === "list" && !Array.isArray(value)) return [];
  return value === undefined && field.nullable ? null : value;
}

const CREATE_ONLY: readonly ("create" | "update")[] = ["create"];

function defaultIn(field: FieldDef, mode: "create" | "update", defaults: Values): unknown {
  return (field.defaultIn ?? CREATE_ONLY).includes(mode) ? defaults[field.name] : undefined;
}

function storedOrDefault(field: FieldDef, record: Readonly<Values>, defaults: Values): unknown {
  const stored = record[field.name];
  return present(stored) ? stored : (defaultIn(field, "update", defaults) ?? stored);
}

export function formValues(
  fields: readonly FieldDef[],
  defaults: Values,
  record: Readonly<Values> | undefined,
): Values {
  const own = Object.fromEntries(
    fields.map((field) => [
      field.name,
      fromRecord(
        field,
        record === undefined
          ? (defaultIn(field, "create", defaults) ?? firstChoice(field))
          : storedOrDefault(field, record, defaults),
      ),
    ]),
  );
  const source = record === undefined ? own : record;
  return Object.fromEntries(
    fields.map((field) => {
      const value = own[field.name];
      const started = present(value)
        ? value
        : (fromRecord(field, initialOf(field, source)) ?? value);
      return [field.name, startValue(field, started)];
    }),
  );
}

export function withoutBlankTranslations(fields: readonly FieldDef[], values: Values): Values {
  const cleaned = { ...values };
  for (const field of fields) {
    const value = values[field.name];
    if (field.type === "translatable" && isRecord(value)) cleaned[field.name] = filled(value);
  }
  return cleaned;
}

function blankEntry(field: FieldDef, value: "" | null): [string, unknown][] {
  if (field.nullable) return [[field.name, null]];
  return value === "" && field.required ? [[field.name, value]] : [];
}

export function submittedValues(fields: readonly FieldDef[], values: Values): Values {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = values[field.name];
      if (value === undefined) return [];
      if (value === "" || value === null) return blankEntry(field, value);
      if (field.type === "translatable" && isRecord(value)) return [[field.name, filled(value)]];
      if (field.type === "list" && Array.isArray(value)) {
        return [[field.name, value.filter((item: unknown) => !isBlankItem(item))]];
      }
      return [[field.name, value]];
    }),
  );
}

const EXPECTED = /^expected_(.+)$/;

export function editValues(def: ResourceDef, record: Values): Values {
  const expected = def.fields.flatMap((field) => {
    const source = EXPECTED.exec(field.name)?.[1];
    return source !== undefined &&
      field.absentFrom?.includes("update") !== true &&
      Object.hasOwn(record, source) &&
      !Object.hasOwn(record, field.name)
      ? [[field.name, record[source]] as const]
      : [];
  });
  return expected.length === 0 ? record : { ...record, ...Object.fromEntries(expected) };
}

export function updatePayload(def: ResourceDef, record: Values, values: Values): Values {
  if (def.writes?.update?.partial !== true) return values;
  return Object.fromEntries(
    Object.entries(values).filter(
      ([name, value]) => !Object.hasOwn(record, name) || !isEqual(record[name], value),
    ),
  );
}

const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer", "money"]);
const WHOLE = /^-?\d+$/;

function fromQuery(field: FieldDef, raw: string): unknown {
  if (NUMERIC.has(field.type)) {
    const number = Number(raw);
    return raw.trim() === "" || !Number.isFinite(number) ? undefined : number;
  }
  if (field.type === "boolean") return raw === "true" ? true : raw === "false" ? false : undefined;
  if (field.type === "enum") return field.enumValues?.find((value) => String(value) === raw);
  if (field.type === "relation") return WHOLE.test(raw) ? Number(raw) : raw;
  return EDITABLE.has(field.type) && field.type !== "translatable" ? raw : undefined;
}

export function prefillValues(
  fields: readonly FieldDef[],
  search: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
): Values {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const raw = search[field.name];
      if (!allowed.includes(field.name) || typeof raw !== "string") return [];
      const value = fromQuery(field, raw);
      return value === undefined ? [] : [[field.name, value]];
    }),
  );
}
