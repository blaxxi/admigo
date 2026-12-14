import type { Writable } from "type-fest";
import { isRecord } from "../primitives/value.js";
import { readConstraints } from "../internal/schema-constraints.js";
import type { FieldPatch, RuntimeRules } from "./merge-rules.js";
import { isEnumValue } from "../model/index.js";

type JsonSchema = Readonly<Record<string, unknown>>;
type ValueCheck = (value: unknown) => boolean;

const ANY: ValueCheck = () => true;
const isNumber: ValueCheck = (value) => Number.isFinite(value);
const isBoolean: ValueCheck = (value) => typeof value === "boolean";
const isString: ValueCheck = (value) => typeof value === "string";
const isNumberOrBoolean: ValueCheck = (value) => isNumber(value) || isBoolean(value);
const isType: ValueCheck = (value) =>
  isString(value) || (Array.isArray(value) && value.every(isString));

const ANNOTATIONS: readonly (readonly [string, ValueCheck])[] = [
  "title",
  "description",
  "examples",
  "$comment",
  "deprecated",
].map((keyword) => [keyword, ANY]);

const PROPERTY_KEYWORDS: ReadonlyMap<string, ValueCheck> = new Map([
  ...ANNOTATIONS,
  ["type", isType],
  ["nullable", isBoolean],
  ["readOnly", isBoolean],
  ["enum", Array.isArray],
  ["const", ANY],
  ["minLength", isNumber],
  ["maxLength", isNumber],
  ["pattern", isString],
  ["minimum", isNumber],
  ["maximum", isNumber],
  ["exclusiveMinimum", isNumberOrBoolean],
  ["exclusiveMaximum", isNumberOrBoolean],
  ["multipleOf", isNumber],
  ["minItems", isNumber],
  ["maxItems", isNumber],
  ["uniqueItems", isBoolean],
  ["formatMinimum", isString],
  ["formatMaximum", isString],
]);

const OBJECT_KEYWORDS: ReadonlyMap<string, ValueCheck> = new Map([
  ...ANNOTATIONS,
  ["$schema", ANY],
  ["$id", ANY],
  ["type", isType],
  ["properties", isRecord],
  ["required", (value) => Array.isArray(value) && value.every(isString)],
]);

function rejected(schema: JsonSchema, keywords: ReadonlyMap<string, ValueCheck>): string[] {
  return Object.entries(schema)
    .filter(([keyword, value]) => keywords.get(keyword)?.(value) !== true)
    .map(([keyword]) => keyword);
}

function accepted(schema: JsonSchema, keywords: ReadonlyMap<string, ValueCheck>): JsonSchema {
  const dropped = new Set(rejected(schema, keywords));
  return Object.fromEntries(Object.entries(schema).filter(([keyword]) => !dropped.has(keyword)));
}

function listedValues(schema: JsonSchema): readonly unknown[] | undefined {
  if (Array.isArray(schema["enum"])) return schema["enum"];
  return Object.hasOwn(schema, "const") ? [schema["const"]] : undefined;
}

function declaredNullable(schema: JsonSchema): boolean | undefined {
  const { nullable, type } = schema;
  if (typeof nullable === "boolean") return nullable;
  return Array.isArray(type) ? type.includes("null") : undefined;
}

function nullablePatch(schema: JsonSchema): FieldPatch {
  if (listedValues(schema)?.includes(null) === true) return { nullable: true };
  const declared = declaredNullable(schema);
  return declared === undefined ? {} : { nullable: declared };
}

function enumPatch(schema: JsonSchema): FieldPatch {
  const enumValues = listedValues(schema)?.filter(isEnumValue) ?? [];
  return enumValues.length > 0 ? { enumValues } : {};
}

function propertyPatch(schema: JsonSchema, required: boolean | undefined): FieldPatch {
  const patch: Writable<FieldPatch> = {
    ...(required !== undefined && { required }),
    ...enumPatch(schema),
    ...nullablePatch(schema),
  };
  const constraints = readConstraints(schema);
  if (constraints !== undefined) patch.constraints = constraints;
  if (typeof schema["readOnly"] === "boolean") patch.readOnly = schema["readOnly"];
  return patch;
}

function requiredNames(schema: JsonSchema): ReadonlySet<string> | undefined {
  const required = schema["required"];
  if (!Array.isArray(required)) return undefined;
  return new Set(required.filter((name): name is string => typeof name === "string"));
}

function propertiesOf(schema: JsonSchema): JsonSchema {
  const properties = schema["properties"];
  return isRecord(properties) ? properties : {};
}

export function readJsonSchemaRules(payload: JsonSchema): RuntimeRules {
  const schema = accepted(payload, OBJECT_KEYWORDS);
  const required = requiredNames(schema);
  const fields = new Map<string, FieldPatch>();
  const dropped = rejected(payload, OBJECT_KEYWORDS).map((keyword) => `rules.${keyword}`);
  for (const [name, property] of Object.entries(propertiesOf(schema))) {
    if (!isRecord(property)) {
      dropped.push(`rules.${name}`);
      continue;
    }
    fields.set(name, propertyPatch(accepted(property, PROPERTY_KEYWORDS), required?.has(name)));
    dropped.push(...rejected(property, PROPERTY_KEYWORDS).map((key) => `rules.${name}.${key}`));
  }
  for (const name of required ?? []) if (!fields.has(name)) fields.set(name, { required: true });
  return { fields: Object.fromEntries(fields), dropped };
}
