import { AdminError } from "../errors.js";
import { isRecord } from "../primitives/value.js";

export type Schema = Record<string, unknown>;

const ARRAY_INDEX = /^(0|[1-9]\d*)$/;

export function dig(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

function decodeSegment(segment: string): string {
  return segment.replaceAll("~1", "/").replaceAll("~0", "~");
}

function step(value: unknown, segment: string): unknown {
  if (Array.isArray(value)) return ARRAY_INDEX.test(segment) ? value[Number(segment)] : undefined;
  return isRecord(value) && Object.hasOwn(value, segment) ? value[segment] : undefined;
}

function pointerTarget(spec: unknown, ref: string): Schema {
  if (!ref.startsWith("#")) {
    throw new AdminError("server", `External $ref not supported: ${ref}`);
  }
  if (!ref.startsWith("#/")) {
    throw new AdminError("server", `Invalid local $ref: ${ref}`);
  }
  let segments: string[];
  try {
    segments = ref.slice(2).split("/").map(decodeURIComponent).map(decodeSegment);
  } catch (error) {
    throw new AdminError("server", `Malformed $ref: ${ref}`, { cause: error });
  }
  const target = segments.reduce<unknown>(step, spec);
  if (!isRecord(target)) {
    throw new AdminError("server", `Unresolvable $ref: ${ref}`);
  }
  return target;
}

export function refOf(schema: unknown): string | undefined {
  const ref = dig(schema, "$ref");
  return typeof ref === "string" ? ref : undefined;
}

export function terminalRef(spec: unknown, ref: string): string {
  const seen = new Set<string>();
  let current = ref;
  while (!seen.has(current)) {
    seen.add(current);
    const next = refOf(pointerTarget(spec, current));
    if (next === undefined) return current;
    current = next;
  }
  return current;
}

export function resolveRef(spec: unknown, ref: string, seen: Set<string>): Schema | undefined {
  if (seen.has(ref)) return undefined;
  seen.add(ref);
  const target = pointerTarget(spec, ref);
  const next = refOf(target);
  return next === undefined ? target : resolveRef(spec, next, seen);
}

export function resolveSchema(spec: unknown, schema: unknown): Schema | undefined {
  if (!isRecord(schema)) return undefined;
  const ref = refOf(schema);
  return ref === undefined ? schema : resolveRef(spec, ref, new Set());
}

function mergeInto(target: Map<string, unknown>, source: Schema, seen: Set<string>, spec: unknown) {
  const ref = refOf(source);
  if (ref !== undefined) {
    if (seen.has(ref)) return;
    seen.add(ref);
    mergeInto(target, pointerTarget(spec, ref), seen, spec);
    return;
  }
  for (const [key, value] of Object.entries(source)) {
    if (key === "allOf") continue;
    if (key === "properties" && isRecord(value)) {
      const properties = target.get("properties");
      const merged = properties instanceof Map ? properties : new Map<string, unknown>();
      for (const [name, property] of Object.entries(value)) merged.set(name, property);
      target.set("properties", merged);
    } else if (key === "required" && Array.isArray(value)) {
      const required = target.get("required");
      const merged = required instanceof Set ? required : new Set<unknown>();
      for (const name of value) merged.add(name);
      target.set("required", merged);
    } else if (!target.has(key)) {
      target.set(key, value);
    }
  }
  const members = source["allOf"];
  if (!Array.isArray(members)) return;
  for (const member of members) {
    if (isRecord(member)) mergeInto(target, member, seen, spec);
  }
}

export function flattenSchema(spec: unknown, schema: unknown): Schema | undefined {
  if (!isRecord(schema)) return undefined;
  const target = new Map<string, unknown>();
  mergeInto(target, schema, new Set(), spec);
  if (target.size === 0 && refOf(schema) !== undefined) return undefined;
  const properties = target.get("properties");
  if (properties instanceof Map) target.set("properties", Object.fromEntries(properties));
  const required = target.get("required");
  if (required instanceof Set) target.set("required", [...required]);
  return Object.fromEntries(target);
}

function isNullSchema(schema: unknown): boolean {
  return isRecord(schema) && schema["type"] === "null";
}

export function unwrapNullable(schema: Schema): { schema: Schema; nullable: boolean } {
  let nullable = schema["nullable"] === true;
  const type = schema["type"];
  if (Array.isArray(type) && type.includes("null")) {
    nullable = true;
    const rest = type.filter((t) => t !== "null");
    return { schema: { ...schema, type: rest.length === 1 ? rest[0] : rest }, nullable };
  }
  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const members = schema[key];
    if (!Array.isArray(members)) continue;
    const rest = members.filter((m) => !isNullSchema(m));
    if (rest.length !== members.length) nullable = true;
    const only = rest[0];
    if (rest.length === 1 && isRecord(only)) return { schema: only, nullable };
  }
  return { schema, nullable };
}

export function schemaRefs(schema: unknown): string[] {
  if (!isRecord(schema)) return [];
  const direct = refOf(schema);
  if (direct !== undefined) return [direct];
  const members = schema["allOf"];
  return Array.isArray(members) ? members.flatMap(schemaRefs) : [];
}

export function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
