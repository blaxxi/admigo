import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import type { GraphqlIntrospectOptions } from "../../src/graphql/types.js";
import { ENDPOINT, SDL, required } from "./fixture.js";

export const BULK = `${SDL}\nextend type Mutation { updateRegions(ids: [ID!]!, input: RegionUpdateInput!): BulkDispatchResult! }\nextend type BulkDispatchResult { errors: [MutationError!]! }`;
export const WIDGET = `
  interface Node { id: ID! }
  type Widget implements Node { id: ID! name: String! errors: [Problem!]! }
  type Problem { message: String! code: String field: String }
  input WidgetInput { name: String }
  type WidgetPayload { widget: Widget errors: [Problem!]! userErrors: [Problem!]! }
  type Query { node(id: ID!): Node widget(id: ID!): Widget }
  type Mutation { createWidget(input: WidgetInput!): WidgetPayload! renameWidget(patch: WidgetInput!): WidgetPayload! }
`;

export function responseFixture(
  source = SDL,
  resources: GraphqlIntrospectOptions["resources"] = {},
  response: unknown = {},
  status = 200,
) {
  const generated = introspectGraphql(source, { endpoint: ENDPOINT, resources });
  const requests: RequestInit[] = [];
  const adapter = createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    issues: generated.issues,
    fetch: async (_url, init) => {
      if (init) requests.push(init);
      return Response.json(response, {
        status,
        headers: { "Content-Type": "application/graphql-response+json" },
      });
    },
  });
  return {
    ...generated,
    adapter,
    requests,
    resource: (name: string) => required(generated.config.resources.find((r) => r.name === name)),
    operation: (name: string) => required(generated.config.operations.find((o) => o.id === name)),
  };
}

export const page = { edges: [], totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null } };
