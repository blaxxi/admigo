import type { GraphqlConventions } from "./conventions.js";
import {
  getNamedType,
  isNonNullType,
  isListType,
  isEnumType,
  isInputObjectType,
  isObjectType,
  isScalarType,
} from "graphql";
import type { GraphQLType } from "graphql";
import type { ConfigIssue } from "../config/types.js";
import type { FieldDef } from "../model/index.js";
import type { GraphqlIntrospectOptions } from "./types.js";
import { connectionNode } from "./schema.js";
import { labelFromName } from "../primitives/name.js";

const SCALARS: NonNullable<GraphqlIntrospectOptions["scalars"]> = {
  ID: { type: "string" },
  String: { type: "string" },
  Int: { type: "integer" },
  Float: { type: "number" },
  Boolean: { type: "boolean" },
  Date: { type: "date" },
  DateTime: { type: "datetime" },
  Money: { type: "money", money: { scale: "decimal" } },
  GeoPoint: { type: "json" },
  JSON: { type: "json" },
};

export interface FieldContext {
  readonly conventions: GraphqlConventions;
  readonly scalars: GraphqlIntrospectOptions["scalars"];
  readonly resources: ReadonlyMap<string, string>;
  readonly issues: ConfigIssue[];
}

export function issue(
  ctx: Pick<FieldContext, "issues">,
  path: string,
  message: string,
  resource = "",
  field = "",
): void {
  if (!ctx.issues.some((i) => i.path === path && i.message === message))
    ctx.issues.push({ code: "adapter.configuration", resource, field, path, message });
}

export function buildField(
  ctx: FieldContext,
  name: string,
  type: GraphQLType,
  path: string,
  seen: readonly string[] = [],
): FieldDef {
  const base = {
    name,
    label: labelFromName(name),
    nullable: !isNonNullType(type),
    required: isNonNullType(type),
    readOnly: false,
  };
  const unwrapped = isNonNullType(type) ? type.ofType : type;
  if (isListType(unwrapped))
    return { ...base, type: "list", items: buildField(ctx, name, unwrapped.ofType, path, seen) };
  const named = getNamedType(type);
  if (isEnumType(named))
    return {
      ...base,
      type: "enum",
      enumValues: named.getValues().map((v) => v.name),
    };
  if (isScalarType(named)) {
    const mapping = ctx.scalars?.[named.name] ?? SCALARS[named.name];
    if (mapping) return { ...base, ...mapping };
    issue(ctx, path, `Scalar ${named.name} has no field mapping; using json`);
    return { ...base, type: "json" };
  }
  if (seen.includes(named.name)) {
    issue(ctx, path, `Recursive type ${named.name} needs an explicit selection`);
    return { ...base, type: "json" };
  }
  if (isObjectType(named) || isInputObjectType(named)) {
    const resource = ctx.resources.get(named.name);
    const fields = Object.values(named.getFields())
      .filter((f) => !connectionNode(f.type, ctx.conventions))
      .map((f) => ({
        ...buildField(ctx, f.name, f.type, `${named.name}.${f.name}`, [...seen, named.name]),
        ...("defaultValue" in f &&
          f.defaultValue !== undefined && { default: f.defaultValue, required: false }),
      }));
    return {
      ...base,
      type: resource ? "relation" : "object",
      fields,
      ...(resource && {
        relation: { kind: "belongsTo" as const, resource, embedding: "object" as const },
      }),
    };
  }
  issue(ctx, path, `Abstract type ${named.name} requires a selection mapping`);
  return { ...base, type: "json" };
}
