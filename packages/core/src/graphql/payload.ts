import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import {
  getNamedType,
  isAbstractType,
  isInputObjectType,
  isNonNullType,
  isObjectType,
} from "graphql";
import type { GraphQLField, GraphQLType } from "graphql";
import { isList } from "./schema.js";
import type { MutationPayload } from "./types.js";

function errorFields(type: GraphQLType, conventions: GraphqlConventions): string[] {
  const named = getNamedType(type);
  if (!isObjectType(named)) return [];
  return ["errors", conventions.userErrors].filter((name) => {
    const field = named.getFields()[name];
    if (!field || !isList(field.type)) return false;
    const item = getNamedType(field.type);
    const message = isObjectType(item) && item.getFields()["message"];
    return message && isNonNullType(message.type) && getNamedType(message.type).name === "String";
  });
}

export function mutationPayload(
  field: GraphQLField<unknown, unknown>,
  resourceType?: string,
  conventions: GraphqlConventions = relay,
): MutationPayload {
  const type = getNamedType(field.type);
  const fields = isObjectType(type) ? Object.values(type.getFields()) : [];
  const conventional = fields.find((f) => {
    const named = getNamedType(f.type);
    return (
      f.name === conventions.node &&
      !isList(f.type) &&
      (isAbstractType(named) ||
        (isObjectType(named) && (!resourceType || named.name === resourceType)))
    );
  });
  const candidates = fields.filter(
    (f) => !isList(f.type) && getNamedType(f.type).name === resourceType,
  );
  const node =
    type.name !== resourceType &&
    (conventional ?? (candidates.length === 1 ? candidates[0] : undefined));
  const rows = fields.find((f) => f.name === "results" && isList(f.type));
  return {
    errors: errorFields(field.type, conventions),
    rowErrors: rows ? errorFields(rows.type, conventions) : [],
    inputArguments: field.args
      .filter((a) => isInputObjectType(getNamedType(a.type)))
      .map((a) => a.name),
    ...(node && { node: node.name }),
  };
}
