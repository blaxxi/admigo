import type { Schema } from "./refs.js";

export const UNION_KEYS = ["oneOf", "anyOf"] as const;
export const OBJECT_TYPE = "object";
export const NULL_TYPE = "null";

export function declaredMembers(schema: Schema): unknown[] | undefined {
  for (const key of UNION_KEYS) {
    const members = schema[key];
    if (Array.isArray(members)) return members;
  }
  return undefined;
}
