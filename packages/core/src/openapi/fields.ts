import type { Writable } from "type-fest";
import { isEqual } from "es-toolkit";
import type { FieldDef } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { readConstraints } from "../internal/schema-constraints.js";
import { fileAccept } from "./file-accept.js";
import { readEnumDescriptions, readEnumLabels } from "./enum-labels.js";
import { labelFromName } from "../primitives/name.js";
import { singularName } from "../internal/words.js";
import { binaryType, moneyLabelName, toFieldType } from "./field-type.js";
import { flattenSchema, schemaRefs, terminalRef, unwrapNullable } from "./refs.js";
import type { Schema } from "./refs.js";
import { readUnion } from "./union-metadata.js";
import { collapseUnion } from "./union-type.js";
import { declaredRelation, polymorphicRelation } from "./relation-metadata.js";

const MAX_FIELD_DEPTH = 32;

function relationTarget(
  spec: unknown,
  schema: Schema,
  refResources: Map<string, string>,
): string | undefined {
  const refs = schemaRefs(schema);
  const only = refs.length === 1 ? refs[0] : undefined;
  return only === undefined ? undefined : refResources.get(terminalRef(spec, only));
}

export function buildField(
  spec: unknown,
  name: string,
  raw: unknown,
  required: readonly string[],
  resourceNames: string[],
  refResources: Map<string, string>,
): FieldDef {
  return buildFieldAt(spec, name, raw, required, resourceNames, refResources, true, new Set(), 0);
}

function buildFieldAt(
  spec: unknown,
  name: string,
  raw: unknown,
  required: readonly string[],
  resourceNames: string[],
  refResources: Map<string, string>,
  withUnion: boolean,
  seen: ReadonlySet<string>,
  depth: number,
): FieldDef {
  const base = isRecord(raw) ? raw : {};
  const { schema: unwrapped, nullable } = unwrapNullable(base);
  const refResource = relationTarget(spec, unwrapped, refResources);
  const resolved = refResource === undefined ? (flattenSchema(spec, unwrapped) ?? {}) : unwrapped;
  const inner = unwrapNullable(resolved);
  const references = schemaRefs(unwrapped).map((ref) => terminalRef(spec, ref));
  const recursive = depth >= MAX_FIELD_DEPTH || references.some((reference) => seen.has(reference));
  const visited = new Set([...seen, ...references]);
  const info = recursive
    ? { type: "json" as const }
    : toFieldType(name, collapseUnion(spec, inner.schema), resourceNames, refResource);
  const field: Writable<FieldDef> = {
    name,
    type: info.type,
    label: labelFromName("money" in info && info.money !== undefined ? moneyLabelName(name) : name),
    nullable: nullable || inner.nullable || hasNullEnum(inner.schema),
    readOnly: base["readOnly"] === true || resolved["readOnly"] === true,
    required: required.includes(name),
  };
  if ("enumValues" in info && info.enumValues !== undefined) field.enumValues = info.enumValues;
  if ("relation" in info && info.relation !== undefined) field.relation = info.relation;
  if ("money" in info && info.money !== undefined) field.money = info.money;
  const options = labelSource(spec, inner.schema);
  applyMetadata(field, base, inner.schema, readEnumLabels(spec, options));
  const descriptions = readEnumDescriptions(spec, options);
  if (descriptions !== undefined) field.enumDescriptions = descriptions;
  if (recursive) return field;
  const build = (
    childName: string,
    childRaw: unknown,
    childRequired: readonly string[],
    union = withUnion,
  ) =>
    buildFieldAt(
      spec,
      childName,
      childRaw,
      childRequired,
      resourceNames,
      refResources,
      union,
      visited,
      depth + 1,
    );
  applyStructured(
    spec,
    field,
    { ...inner.schema, "x-translatable": pick(base, inner.schema, "x-translatable") },
    build,
  );
  if (withUnion && field.type === "json") {
    const union = readUnion(spec, inner.schema, (variantName, variantRaw, variantRequired) =>
      build(variantName, variantRaw, variantRequired, false),
    );
    if (union !== undefined) field.union = union;
    const relation = polymorphicRelation(inner.schema, union, resourceNames);
    if (relation !== undefined) field.relation = relation;
  }
  const relation = declaredRelation(
    { ...inner.schema, ...base },
    field.type === "list" ? field.items?.relation : field.relation,
  );
  if (relation !== undefined) {
    if (field.type === "list" && field.items !== undefined) {
      field.items = {
        ...field.items,
        type: "relation",
        relation: { ...relation, kind: "belongsTo" },
      };
    } else {
      field.type = "relation";
      field.relation = relation;
    }
  }
  return field;
}

type ChildBuilder = (name: string, raw: unknown, required: readonly string[]) => FieldDef;

function translationItem(spec: unknown, schema: Schema): Schema {
  const properties = schema["properties"];
  const values = Object.values(isRecord(properties) ? properties : {});
  if (isRecord(schema["additionalProperties"])) values.push(schema["additionalProperties"]);
  if (values.length === 0) return { type: "string" };
  const schemas = values.map((value) => flattenSchema(spec, value) ?? {});
  const common = Object.fromEntries(
    Object.entries(schemas[0] ?? {}).filter(([key, value]) =>
      schemas.every((item) => isEqual(item[key], value)),
    ),
  );
  const typed = ["type", "properties", "enum", "oneOf", "anyOf", "allOf"].some(
    (key) => common[key] !== undefined,
  );
  return typed ? common : { type: "object" };
}

const LOCALE = /^[a-z]{2,3}(?:[-_][A-Za-z]{2,4})?$/;
const NOT_LOCALES = new Set(["id", "at", "to", "by", "on", "of", "in", "is", "or", "url"]);
const LOCALE_HINT = /\b(?:locale|language|translation)s?\b/i;
const TEXT_NAMES = /^(?:name|title|label|description|summary|text)s?$|^translations$/;

function isTextSchema(spec: unknown, value: unknown): boolean {
  const schema = unwrapNullable(flattenSchema(spec, value) ?? {}).schema;
  return schema["type"] === "string";
}

function isLocaleKeyed(spec: unknown, field: FieldDef, schema: Schema): boolean {
  if (schema["x-translatable"] === false || !TEXT_NAMES.test(field.name)) return false;
  const properties = schema["properties"];
  if (isRecord(properties)) {
    const keys = Object.keys(properties);
    return (
      keys.length >= 2 &&
      keys.every((key) => LOCALE.test(key) && !NOT_LOCALES.has(key)) &&
      Object.values(properties).every((value) => isTextSchema(spec, value))
    );
  }
  const map = schema["additionalProperties"];
  if (!isRecord(map) || !isTextSchema(spec, map)) return false;
  const description = schema["description"];
  return (
    field.name.endsWith("s") || (typeof description === "string" && LOCALE_HINT.test(description))
  );
}

function requiredNames(schema: Schema): string[] {
  const required = schema["required"];
  return Array.isArray(required)
    ? required.filter((value): value is string => typeof value === "string")
    : [];
}

function applyStructured(
  spec: unknown,
  field: Writable<FieldDef>,
  schema: Schema,
  build: ChildBuilder,
): void {
  const properties = schema["properties"];
  if (field.type === "object" && isRecord(properties)) {
    const required = requiredNames(schema);
    field.fields = Object.entries(properties).map(([name, raw]) => build(name, raw, required));
  }
  const locales = Object.keys(isRecord(properties) ? properties : {});
  if (schema["x-translatable"] === true || isLocaleKeyed(spec, field, schema)) {
    field.type = "translatable";
    if (locales.length > 0) field.locales = locales;
    const required = requiredNames(schema);
    if (required.length > 0) field.requiredLocales = required;
    const item = translationItem(spec, schema);
    field.items = { ...build("", item, []), name: "translation", label: "Translation" };
    delete field.fields;
  }
  if (schema["type"] !== "array" || !isRecord(schema["items"])) return;
  const itemName = singularName(field.name) || "item";
  const built = {
    ...build("", schema["items"], []),
    name: itemName,
    label: labelFromName(itemName),
  };
  const itemSchema = unwrapNullable(flattenSchema(spec, schema["items"]) ?? {}).schema;
  const binary = binaryType(field.name, collapseUnion(spec, itemSchema));
  field.items = binary === undefined ? built : { ...built, type: binary };
  field.type = "list";
}

function pick(base: Schema, schema: Schema, key: string): unknown {
  return base[key] ?? schema[key];
}

function labelSource(spec: unknown, schema: Schema): Schema {
  if (schema["type"] !== "array") return schema;
  const items = flattenSchema(spec, schema["items"]);
  return items === undefined ? schema : unwrapNullable(items).schema;
}

function applyMetadata(
  field: Writable<FieldDef>,
  base: Schema,
  schema: Schema,
  labels: Readonly<Record<string, string>> | undefined,
): void {
  const constraints = readConstraints(schema);
  if (constraints !== undefined) field.constraints = constraints;
  const fallback = pick(base, schema, "default");
  if (fallback !== undefined && fallback !== null) field.default = fallback;
  const description = pick(base, schema, "description");
  if (typeof description === "string") field.description = description;
  if (pick(base, schema, "writeOnly") === true) field.writeOnly = true;
  if (labels !== undefined) field.enumLabels = labels;
  const accept = fileAccept(field.type, pick(base, schema, "contentMediaType"));
  if (accept !== undefined) field.file = { accept };
}

function hasNullEnum(schema: Schema): boolean {
  const values = schema["enum"];
  return Array.isArray(values) && values.includes(null);
}
