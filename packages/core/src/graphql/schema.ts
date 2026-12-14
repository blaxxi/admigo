import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import {
  buildClientSchema,
  buildSchema,
  getNamedType,
  isObjectType,
  isListType,
  isNonNullType,
  assertValidSchema,
} from "graphql";
import type { GraphQLSchema, GraphQLType, GraphQLObjectType } from "graphql";
import { introspectionSchema } from "./introspection-schema.js";
import { AdminError } from "../errors.js";
import { isRecord } from "../primitives/value.js";

export function readSchema(source: unknown): GraphQLSchema {
  try {
    const value = isRecord(source) && isRecord(source["data"]) ? source["data"] : source;
    const schema =
      typeof value === "string"
        ? buildSchema(value)
        : buildClientSchema(introspectionSchema.parse(value));
    assertValidSchema(schema);
    return schema;
  } catch (cause) {
    throw new AdminError("server", "Invalid GraphQL schema", { cause, delivery: "notSent" });
  }
}

export function isList(type: GraphQLType): boolean {
  return isListType(isNonNullType(type) ? type.ofType : type);
}

export function connectionNode(
  type: GraphQLType,
  conventions: GraphqlConventions = relay,
): GraphQLObjectType | undefined {
  const named = getNamedType(type);
  if (!isObjectType(named)) return;
  const fields = named.getFields();
  const nodes = fields[conventions.nodes];
  if (nodes && isList(nodes.type) && fields[conventions.pageInfo]) {
    const item = getNamedType(nodes.type);
    if (isObjectType(item)) return item;
  }
  const edges = fields[conventions.edges];
  if (!edges || !isList(edges.type) || !fields[conventions.pageInfo]) return;
  const edge = getNamedType(edges.type);
  if (!isObjectType(edge)) return;
  const node = edge.getFields()[conventions.node];
  const item = node && getNamedType(node.type);
  return item && isObjectType(item) ? item : undefined;
}

export function nodeObject(type: GraphQLType): type is GraphQLObjectType {
  return isObjectType(type) && type.getInterfaces().some((i) => i.name === "Node");
}
