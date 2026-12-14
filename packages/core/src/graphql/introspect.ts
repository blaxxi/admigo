import { pickBy } from "es-toolkit";
import { printSchema } from "graphql";
import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import type { ConfigIssue } from "../config/types.js";
import type { FieldContext } from "./fields.js";
import { readSchema } from "./schema.js";
import { discoverBindings } from "./bindings.js";
import { graphqlResources } from "./resources.js";
import { graphqlOperations, mutationPayloads } from "./operations.js";
import type { GraphqlIntrospection, GraphqlIntrospectOptions } from "./types.js";

export function introspectGraphql(
  source: unknown,
  options: GraphqlIntrospectOptions,
): GraphqlIntrospection {
  const conventions: GraphqlConventions = {
    ...relay,
    ...pickBy(options.conventions ?? {}, (value) => value !== undefined),
  };
  const schema = readSchema(source);
  const queries = schema.getQueryType()?.getFields() ?? {};
  const mutations = schema.getMutationType()?.getFields() ?? {};
  const issues: ConfigIssue[] = [];
  const bindings = discoverBindings(schema, options.resources, conventions, issues);
  const ctx: FieldContext = {
    conventions,
    scalars: options.scalars,
    resources: new Map(Object.entries(bindings).map(([name, b]) => [b.type, name])),
    issues,
  };
  const { resources, usage } = graphqlResources(ctx, schema, bindings);
  const operations = graphqlOperations(ctx, queries, mutations, usage);
  return {
    config: {
      version: 1,
      dataSource: { kind: "graphql", baseUrl: options.endpoint },
      resources: resources.sort((a, b) => a.name.localeCompare(b.name)),
      operations,
    },
    metadata: {
      schema: printSchema(schema),
      ...(options.conventions && { conventions }),
      resources: bindings,
      mutations: mutationPayloads(mutations, operations, bindings, ctx),
    },
    issues,
  };
}
