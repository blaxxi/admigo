import type { EnumValue } from "./resource.js";

export function isEnumValue(value: unknown): value is EnumValue {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}
