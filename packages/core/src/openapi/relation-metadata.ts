import { isRecord } from "../primitives/value.js";
import { resourceFor } from "./foreign-key.js";
import type { FieldDef, UnionDef } from "../model/index.js";
import type { Schema } from "./refs.js";

type FieldRelation = NonNullable<FieldDef["relation"]>;

export function polymorphicRelation(
  schema: Schema,
  union: UnionDef | undefined,
  resources: readonly string[],
): FieldRelation | undefined {
  if (!Array.isArray(schema["oneOf"]) || union?.discriminator === undefined) return undefined;
  const idField = union.variants[0]?.fields[0]?.name;
  if (idField !== "id") return undefined;
  const targets: [string, string][] = [];
  for (const variant of union.variants) {
    const [id] = variant.fields;
    if (
      variant.fields.length !== 1 ||
      id?.name !== idField ||
      !["string", "integer", "number"].includes(id.type)
    )
      return undefined;
    const target = variant.value === undefined ? undefined : resourceFor(variant.value, resources);
    if (target === undefined || variant.value === undefined) return undefined;
    targets.push([variant.value, target]);
  }
  return {
    kind: "belongsTo",
    polymorphic: {
      location: "value",
      typeField: union.discriminator,
      idField,
      resources: Object.fromEntries(targets),
    },
  };
}

export function declaredRelation(
  schema: Schema,
  fallback: FieldRelation | undefined,
): FieldRelation | undefined {
  const declared = schema["x-relation"];
  if (!isRecord(declared)) return fallback;
  const polymorphic = declared["polymorphic"];
  if (isRecord(polymorphic)) {
    const location = polymorphic["location"];
    const typeField = polymorphic["typeField"];
    const idField = polymorphic["idField"];
    const targets = polymorphic["resources"];
    if (
      (location !== "value" && location !== "siblings") ||
      typeof typeField !== "string" ||
      typeof idField !== "string" ||
      !isRecord(targets)
    )
      return fallback;
    const resources = Object.fromEntries(
      Object.entries(targets).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    return { kind: "belongsTo", polymorphic: { location, typeField, idField, resources } };
  }
  if (typeof declared["resource"] !== "string") return fallback;
  const embedding = declared["embedding"];
  return {
    resource: declared["resource"],
    kind: "belongsTo",
    embedding:
      embedding === "id" || embedding === "object" || embedding === "link"
        ? embedding
        : fallback !== undefined && "embedding" in fallback
          ? fallback.embedding
          : "id",
  };
}
