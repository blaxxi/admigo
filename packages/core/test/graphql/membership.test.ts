import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/index.js";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import type { Query } from "../../src/model/index.js";

const ENDPOINT = "https://articles.test/graphql";
const DESIGN = "t1";
const DOCS = "t2";
const QUERY: Query = { filters: [], sort: [], page: { kind: "cursor", first: 10 } };

function schema(tagFilter: string) {
  return `
    interface Node { id: ID! }
    type PageInfo { hasNextPage: Boolean! hasPreviousPage: Boolean! startCursor: String endCursor: String }
    type Article implements Node { id: ID! title: String! tagIds: [ID!]! }
    type ArticleEdge { node: Article! cursor: String! }
    type ArticleConnection { edges: [ArticleEdge!]! pageInfo: PageInfo! totalCount: Int! }
    input StringFilter { eq: String hasAny: [String!] }
    input MembershipFilter { hasAny: [ID!] hasAll: [ID!] hasNone: [ID!] }
    input ArticleFilter { title: StringFilter ${tagFilter} }
    type Query {
      node(id: ID!): Node
      articles(filter: ArticleFilter, first: Int, after: String): ArticleConnection!
    }
  `;
}

function setup(tagFilter: string) {
  const sdl = schema(tagFilter);
  const generated = introspectGraphql(sdl, { endpoint: ENDPOINT });
  const config = resolveConfig(generated.config, {});
  const variables: unknown[] = [];
  const fetcher: typeof fetch = async (_input, init) => {
    const body: { query: string; variables: Record<string, unknown> } = JSON.parse(
      String(init?.body),
    );
    variables.push(body.variables);
    const alias = /(\w+)\s*:\s*articles/.exec(body.query)?.[1] ?? "articles";
    return Response.json({
      data: {
        [alias]: {
          edges: [],
          pageInfo: {
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            endCursor: null,
          },
          totalCount: 0,
        },
      },
    });
  };
  const adapter = createGraphqlAdapter(config, { metadata: generated.metadata, fetch: fetcher });
  const articles = config.resources.find((resource) => resource.name === "articles");
  if (articles === undefined) throw new Error("missing articles");
  return { adapter, articles, variables };
}

describe("GraphQL membership filters", () => {
  it("should_offer_membership_when_the_filter_input_of_a_list_field_declares_it", () => {
    const { articles } = setup("tagIds: MembershipFilter");

    expect(
      Object.fromEntries(articles.fields.map((field) => [field.name, field.filterOps])),
    ).toEqual({ id: [], title: ["eq"], tagIds: ["hasAny", "hasAll", "hasNone"] });
  });

  it("should_send_the_linked_ids_when_filtering_by_membership", async () => {
    const { adapter, articles, variables } = setup("tagIds: MembershipFilter");

    await adapter.list(articles, {
      ...QUERY,
      filters: [{ field: "tagIds", op: "hasAll", value: [DESIGN, DOCS] }],
    });

    expect(variables[0]).toMatchObject({ v0_filter: { tagIds: { hasAll: [DESIGN, DOCS] } } });
  });

  it("should_leave_membership_off_when_the_schema_has_no_filter_for_it", () => {
    const { articles } = setup("");

    expect(articles.fields.find((field) => field.name === "tagIds")?.filterOps).toEqual([]);
  });
});
