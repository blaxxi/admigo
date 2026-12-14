import type { Writable } from "type-fest";
import type { FieldConstraints } from "../model/index.js";

type JsonSchema = Readonly<Record<string, unknown>>;

const NUMBER_KEYS = [
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "multipleOf",
  "minItems",
  "maxItems",
] as const;

const STRING_KEYS = ["pattern", "formatMinimum", "formatMaximum"] as const;

function exclusiveBound(
  schema: JsonSchema,
  exclusiveKey: "exclusiveMinimum" | "exclusiveMaximum",
  boundKey: "minimum" | "maximum",
): { exclusive?: number; keepBound: boolean } {
  const value = schema[exclusiveKey];
  if (typeof value === "number") return { exclusive: value, keepBound: true };
  const bound = schema[boundKey];
  if (value === true && typeof bound === "number") return { exclusive: bound, keepBound: false };
  return { keepBound: true };
}

export function readConstraints(schema: JsonSchema): FieldConstraints | undefined {
  const constraints: Writable<FieldConstraints> = {};
  for (const key of NUMBER_KEYS) {
    const value = schema[key];
    if (typeof value === "number") constraints[key] = value;
  }
  for (const key of STRING_KEYS) {
    const value = schema[key];
    if (typeof value === "string") constraints[key] = value;
  }
  if (typeof schema["uniqueItems"] === "boolean") constraints.uniqueItems = schema["uniqueItems"];
  const min = exclusiveBound(schema, "exclusiveMinimum", "minimum");
  if (min.exclusive !== undefined) constraints.exclusiveMinimum = min.exclusive;
  if (!min.keepBound) delete constraints.minimum;
  const max = exclusiveBound(schema, "exclusiveMaximum", "maximum");
  if (max.exclusive !== undefined) constraints.exclusiveMaximum = max.exclusive;
  if (!max.keepBound) delete constraints.maximum;
  return Object.keys(constraints).length > 0 ? constraints : undefined;
}
