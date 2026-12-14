import { isObjectType } from "graphql";
import type { GraphQLObjectType, GraphQLSchema } from "graphql";
import type { ConfigIssue } from "../config/types.js";
import { pluralName } from "../internal/words.js";
import type { GraphqlConventions } from "./conventions.js";
import { issue } from "./fields.js";
import { connectionNode, nodeObject } from "./schema.js";
import type { GraphqlIntrospectOptions, ResourceBinding } from "./types.js";

export function discoverBindings(
  schema: GraphQLSchema,
  declared: GraphqlIntrospectOptions["resources"],
  conventions: GraphqlConventions,
  issues: ConfigIssue[],
): Record<string, ResourceBinding> {
  const bindings: Record<string, ResourceBinding> = {};
  const types = new Map<string, GraphQLObjectType>();
  for (const field of Object.values(schema.getQueryType()?.getFields() ?? {})) {
    const type = connectionNode(field.type, conventions);
    if (!type || !type.getFields()["id"]) continue;
    if (types.has(type.name)) {
      issue(
        { issues },
        `Query.${field.name}`,
        `Multiple connections for ${type.name}; declare the intended list query`,
      );
      continue;
    }
    types.set(type.name, type);
    bindings[field.name] = { type: type.name, list: field.name };
  }
  for (const type of Object.values(schema.getTypeMap())) {
    if (!nodeObject(type) || types.has(type.name)) continue;
    types.set(type.name, type);
    bindings[pluralName(type.name.charAt(0).toLowerCase() + type.name.slice(1))] = {
      type: type.name,
    };
  }
  for (const [name, declaration] of Object.entries(declared ?? {})) {
    const type = declaration.type ? schema.getType(declaration.type) : undefined;
    if (!bindings[name] && type && isObjectType(type)) types.set(type.name, type);
    if (!bindings[name] && (!type || !isObjectType(type))) {
      issue({ issues }, `resources.${name}`, "Declare an object type for this resource", name);
      continue;
    }
    const original =
      bindings[name] ?? (type && isObjectType(type) ? { type: type.name } : undefined);
    if (!original) continue;
    bindings[name] = { ...original, ...declaration };
  }
  return bindings;
}
