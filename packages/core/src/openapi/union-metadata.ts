import type { FieldDef, UnionDef, UnionVariant } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { sentenceCase } from "../primitives/name.js";
import { NULL_TYPE, OBJECT_TYPE, declaredMembers } from "./union-members.js";
import { flattenSchema, refOf } from "./refs.js";
import type { Schema } from "./refs.js";

export type VariantFieldBuilder = (
  name: string,
  raw: unknown,
  required: readonly string[],
) => FieldDef;

interface Member {
  readonly schema: Schema;
  readonly ref?: string;
}

function isNullSchema(schema: Schema): boolean {
  return schema["type"] === NULL_TYPE;
}

function isObjectSchema(schema: Schema): boolean {
  return schema["type"] === OBJECT_TYPE || isRecord(schema["properties"]);
}

function collectMembers(
  spec: unknown,
  members: readonly unknown[],
  seen: ReadonlySet<string>,
): Member[] {
  return members.flatMap((member) => {
    const ref = refOf(member);
    if (ref !== undefined && seen.has(ref)) return [];
    const visited = ref === undefined ? seen : new Set([...seen, ref]);
    const schema = flattenSchema(spec, member);
    if (schema === undefined) return [{ schema: {}, ref }];
    const nested = declaredMembers(schema);
    if (nested !== undefined && !isObjectSchema(schema)) {
      return collectMembers(spec, nested, visited);
    }
    return [{ schema, ref }];
  });
}

function discriminatorOf(schema: Schema): { property?: string; mapping: Schema } {
  const discriminator = schema["discriminator"];
  if (!isRecord(discriminator)) return { mapping: {} };
  const property = discriminator["propertyName"];
  const mapping = discriminator["mapping"];
  return {
    property: typeof property === "string" ? property : undefined,
    mapping: isRecord(mapping) ? mapping : {},
  };
}

function refName(ref: string | undefined): string | undefined {
  const name = ref?.split("/").at(-1);
  return name === undefined || name === "" ? undefined : name;
}

function mappedValue(mapping: Schema, ref: string | undefined): string | undefined {
  if (ref === undefined) return undefined;
  const name = refName(ref);
  const entry = Object.entries(mapping).find(([, target]) => target === ref || target === name);
  return entry?.[0];
}

function singleString(values: unknown): string | undefined {
  if (!Array.isArray(values) || values.length !== 1) return undefined;
  const [only] = values;
  return typeof only === "string" ? only : undefined;
}

function literalValue(schema: Schema, property: string | undefined): string | undefined {
  if (property === undefined) return undefined;
  const properties = schema["properties"];
  const declared = isRecord(properties) ? properties[property] : undefined;
  if (!isRecord(declared)) return undefined;
  const constant = declared["const"];
  return typeof constant === "string" ? constant : singleString(declared["enum"]);
}

function variantLabel(value: string | undefined, ref: string | undefined, index: number): string {
  const source = value ?? refName(ref);
  return source === undefined ? `Variant ${index + 1}` : sentenceCase(source);
}

function isFirstOccurrence(member: Member, index: number, all: readonly Member[]): boolean {
  return member.ref === undefined || all.findIndex((m) => m.ref === member.ref) === index;
}

function variantFields(
  schema: Schema,
  discriminator: string | undefined,
  build: VariantFieldBuilder,
): FieldDef[] {
  const properties = schema["properties"];
  if (!isRecord(properties)) return [];
  const required = Array.isArray(schema["required"])
    ? schema["required"].filter((name): name is string => typeof name === "string")
    : [];
  return Object.entries(properties)
    .filter(([name]) => name !== discriminator)
    .map(([name, raw]) => build(name, raw, required));
}

export function readUnion(
  spec: unknown,
  schema: Schema,
  build: VariantFieldBuilder,
): UnionDef | undefined {
  const declared = declaredMembers(schema);
  if (declared === undefined) return undefined;
  const members = collectMembers(spec, declared, new Set())
    .filter((m) => !isNullSchema(m.schema))
    .filter(isFirstOccurrence);
  if (members.length === 0 || !members.every((m) => isObjectSchema(m.schema))) return undefined;
  const { property, mapping } = discriminatorOf(schema);
  const variants = members.map((member, index): UnionVariant => {
    const value = mappedValue(mapping, member.ref) ?? literalValue(member.schema, property);
    return {
      ...(value === undefined ? {} : { value }),
      label: variantLabel(value, member.ref, index),
      fields: variantFields(member.schema, property, build),
    };
  });
  return { ...(property === undefined ? {} : { discriminator: property }), variants };
}
