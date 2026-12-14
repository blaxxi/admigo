import { isEnumValue } from "../model/index.js";
import type { EnumValue, FieldDef, FieldType } from "../model/index.js";
import { compilePattern } from "../internal/compile-pattern.js";
import { isRecord } from "../primitives/value.js";
import { foreignKeyPrefix, resourceFor } from "./foreign-key.js";
import { isTextualMediaType, mediaTypeOf } from "../internal/media-type.js";
import type { Schema } from "./refs.js";
import { nameWords } from "../primitives/name.js";
import { imageWord } from "../primitives/vocabulary.js";

export interface FieldTypeInfo {
  type: FieldType;
  money?: NonNullable<FieldDef["money"]>;
  enumValues?: EnumValue[];
  relation?: { resource: string; kind: "belongsTo"; embedding: "id" | "object" };
}

const TEXT_NAMES = new Set(["description", "body", "content"]);
const DATETIME_NAME = /(?:_at|[a-z]At)$/;
const DATE_NAME = /^(?:date|.+_(?:on|date))$/;
const TEXT_MIN_LENGTH = 256;
const MICROS_NAME = /(?:[a-z0-9]Micros|_micros)$/;
const MONEY_UNIT = /_?[Mm]icros$/;
const MICRO_EXPONENT = 6;
const INTEGER_SAMPLES = ["7", "123456"];
const NON_INTEGER_SAMPLES = ["", "1.5", "a"];

const FORMAT_TYPES = new Map<string, FieldType>([
  ["date-time", "datetime"],
  ["date", "date"],
  ["email", "email"],
  ["uri", "url"],
  ["url", "url"],
]);

const SCALAR_TYPES = new Map<string, FieldType>([
  ["integer", "integer"],
  ["number", "number"],
  ["boolean", "boolean"],
  ["object", "json"],
  ["array", "json"],
]);

function enumInfo(values: unknown[]): FieldTypeInfo {
  const literals = values.filter(isEnumValue);
  const allBoolean = literals.length > 0 && literals.every((v) => typeof v === "boolean");
  return allBoolean ? { type: "boolean" } : { type: "enum", enumValues: literals };
}

function belongsToTarget(name: string, resourceNames: string[]): string | undefined {
  const prefix = foreignKeyPrefix(name);
  if (prefix === undefined) return undefined;
  return resourceFor(prefix, resourceNames);
}

function primaryType(schema: Schema): string | undefined {
  const type = schema["type"];
  if (typeof type === "string") return type;
  if (Array.isArray(type)) return type.find((t): t is string => typeof t === "string");
  return schema["properties"] === undefined ? undefined : "object";
}

function isImageName(name: string): boolean {
  return imageWord(nameWords(name).at(-1) ?? "") !== undefined;
}

export function binaryType(name: string, schema: Schema): FieldType | undefined {
  const media = schema["contentMediaType"];
  const mediaType = typeof media === "string" ? mediaTypeOf(media) : "";
  if (mediaType !== "" && !isTextualMediaType(mediaType)) {
    return mediaType.startsWith("image/") ? "image" : "file";
  }
  if (schema["format"] !== "binary") return undefined;
  return isImageName(name) ? "image" : "file";
}

function isIntegerPattern(pattern: unknown): boolean {
  const regex = typeof pattern === "string" ? compilePattern(pattern) : undefined;
  return (
    regex !== undefined &&
    INTEGER_SAMPLES.every((sample) => regex.test(sample)) &&
    !NON_INTEGER_SAMPLES.some((sample) => regex.test(sample))
  );
}

function microMoney(name: string, schema: Schema): FieldTypeInfo | undefined {
  if (!MICROS_NAME.test(name) || !isIntegerPattern(schema["pattern"])) return undefined;
  return {
    type: "money",
    money: { scale: "minor", exponent: MICRO_EXPONENT, encoding: "string" },
  };
}

export function moneyLabelName(name: string): string {
  return name.replace(MONEY_UNIT, "");
}

export function toFieldType(
  name: string,
  schema: Schema,
  resourceNames: string[],
  refResource?: string,
): FieldTypeInfo {
  if (refResource !== undefined) {
    return {
      type: "relation",
      relation: { resource: refResource, kind: "belongsTo", embedding: "object" },
    };
  }
  const target = belongsToTarget(name, resourceNames);
  if (target !== undefined) {
    return { type: "relation", relation: { resource: target, kind: "belongsTo", embedding: "id" } };
  }
  if (Array.isArray(schema["enum"])) {
    return enumInfo(schema["enum"]);
  }
  const type = primaryType(schema);
  if (
    type === "object" &&
    isRecord(schema["properties"]) &&
    Object.keys(schema["properties"]).length > 0
  ) {
    return { type: "object" };
  }
  if (type === "array" && isRecord(schema["items"])) return { type: "list" };
  if (type === "string") {
    const binary = binaryType(name, schema);
    if (binary !== undefined) return { type: binary };
    const money = microMoney(name, schema);
    if (money !== undefined) return money;
    const format = schema["format"];
    const byFormat = typeof format === "string" ? FORMAT_TYPES.get(format) : undefined;
    if (byFormat !== undefined) return { type: byFormat };
    if (format === undefined && DATETIME_NAME.test(name)) return { type: "datetime" };
    if (format === undefined && DATE_NAME.test(name)) return { type: "date" };
    const maxLength = schema["maxLength"];
    if (TEXT_NAMES.has(name) || (typeof maxLength === "number" && maxLength >= TEXT_MIN_LENGTH)) {
      return { type: "text" };
    }
    return { type: "string" };
  }
  const scalar = type === undefined ? undefined : SCALAR_TYPES.get(type);
  return { type: scalar ?? "string" };
}
