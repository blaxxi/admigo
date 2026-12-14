import { flattenSchema, refOf } from "./refs.js";
import type { Schema } from "./refs.js";
import { NULL_TYPE, OBJECT_TYPE, declaredMembers } from "./union-members.js";

const MIXED_TYPE = "string";
const UNKNOWN_TYPE = "";

function unionMembers(schema: Schema): unknown[] | undefined {
  if (schema["type"] !== undefined || schema["properties"] !== undefined) return undefined;
  return declaredMembers(schema);
}

function declaredTypes(schema: Schema): string[] {
  const type = schema["type"];
  if (typeof type === "string") return [type];
  if (Array.isArray(type)) return type.filter((t): t is string => typeof t === "string");
  return schema["properties"] === undefined ? [] : [OBJECT_TYPE];
}

function variantTypes(spec: unknown, variant: unknown, seen: ReadonlySet<string>): string[] {
  const ref = refOf(variant);
  if (ref !== undefined && seen.has(ref)) return [];
  const visited = ref === undefined ? seen : new Set([...seen, ref]);
  const schema = flattenSchema(spec, variant);
  if (schema === undefined) return [UNKNOWN_TYPE];
  const members = unionMembers(schema);
  if (members !== undefined) return members.flatMap((m) => variantTypes(spec, m, visited));
  const types = declaredTypes(schema);
  return types.length === 0 ? [UNKNOWN_TYPE] : types;
}

function collapsedType(types: ReadonlySet<string>): string {
  if (types.has(OBJECT_TYPE)) return OBJECT_TYPE;
  const [only] = types;
  return types.size === 1 && only !== undefined && only !== UNKNOWN_TYPE ? only : MIXED_TYPE;
}

export function collapseUnion(spec: unknown, schema: Schema): Schema {
  const members = unionMembers(schema);
  if (members === undefined) return schema;
  const types = new Set(
    members.flatMap((m) => variantTypes(spec, m, new Set())).filter((t) => t !== NULL_TYPE),
  );
  return { type: collapsedType(types) };
}
