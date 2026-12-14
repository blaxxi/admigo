import { getNamedType, isObjectType } from "graphql";
import type { GraphQLObjectType } from "graphql";
import type { FieldDef, RelationDef } from "../model/index.js";
import { singularName } from "../internal/words.js";
import { labelFromName, splitWords } from "../primitives/name.js";
import { connectionNode } from "./schema.js";
import { issue } from "./fields.js";
import type { FieldContext } from "./fields.js";
import type { ResourceBinding } from "./types.js";

const normalize = (name: string) => splitWords(singularName(name)).join("").toLowerCase();

export function belongsTo(
  ctx: FieldContext,
  type: GraphQLObjectType,
  field: FieldDef,
  binding: ResourceBinding,
  resource: string,
): FieldDef {
  const override = binding.relations?.[field.name];
  const source = type.getFields()[field.name];
  const prefix = field.name.replace(/(?:Id|_id)$/, "");
  if (
    !source ||
    (override?.kind !== "belongsTo" &&
      (prefix === field.name || getNamedType(source.type).name !== "ID"))
  )
    return field;
  const words = splitWords(prefix);
  const matches = [...ctx.resources]
    .filter(([type, name]) =>
      [normalize(type), normalize(name)].some((candidate) =>
        words.some((_, i) => normalize(words.slice(i).join("_")) === candidate),
      ),
    )
    .sort(([a], [b]) => b.length - a.length);
  const target =
    override?.kind === "belongsTo"
      ? override.resource
      : prefix === "parent"
        ? resource
        : matches[0]?.[1];
  if (!target || ![...ctx.resources.values()].includes(target)) {
    issue(
      ctx,
      `${type.name}.${field.name}`,
      "Foreign key has no matching resource; declare relations",
      resource,
      field.name,
    );
    return field;
  }
  return {
    ...field,
    type: "relation",
    relation: {
      kind: "belongsTo",
      resource: target,
      embedding: isObjectType(getNamedType(source.type)) ? "object" : "id",
    },
  };
}

export function hasMany(
  ctx: FieldContext,
  type: GraphQLObjectType,
  binding: ResourceBinding,
  resource: string,
): RelationDef[] {
  return Object.values(type.getFields()).flatMap((f): RelationDef[] => {
    const child = connectionNode(f.type, ctx.conventions);
    const override = binding.relations?.[f.name];
    const target =
      override && override.kind !== "belongsTo"
        ? override.resource
        : child && ctx.resources.get(child.name);
    if (!child || !target) return [];
    const keys = Object.values(child.getFields()).filter(
      (key) =>
        getNamedType(key.type).name === "ID" &&
        /(?:Id|_id)$/.test(key.name) &&
        [normalize(type.name), normalize(resource)].includes(
          normalize(key.name.replace(/(?:Id|_id)$/, "")),
        ),
    );
    const foreignKey =
      override && override.kind !== "belongsTo"
        ? override.foreignKey
        : keys.length === 1
          ? keys[0]?.name
          : undefined;
    if (!foreignKey)
      issue(
        ctx,
        `${type.name}.${f.name}`,
        "Connection relation has no inferred foreign key; declare relations or use the nested query",
        resource,
        f.name,
      );
    return [
      {
        name: f.name,
        label: labelFromName(f.name),
        resource: target,
        foreignKey: foreignKey ?? "",
        kind: override && override.kind !== "belongsTo" ? override.kind : "hasMany",
      },
    ];
  });
}
