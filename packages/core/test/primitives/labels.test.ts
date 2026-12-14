import { describe, expect, it } from "vitest";
import { introspectGraphql } from "../../src/graphql/index.js";
import { defineConfig, resolveConfig } from "../../src/index.js";
import { introspectPostgrest } from "../../src/postgrest/index.js";
import type { GeneratedConfig } from "../../src/index.js";
import { makeGenerated, makeResource } from "../factories.js";

const NAMES = ["createdAt", "externalId"];
const LABELS = ["Created at", "External ID"];
const ENDPOINT = "https://shop.example.com/graphql";
const SCHEMA = `
  type Order { id: ID!, createdAt: String!, externalId: String! }
  type OrderEdge { cursor: String!, node: Order! }
  type PageInfo { hasNextPage: Boolean!, hasPreviousPage: Boolean!, startCursor: String, endCursor: String }
  type OrderConnection { edges: [OrderEdge!]!, pageInfo: PageInfo! }
  type Query { orders(first: Int, after: String): OrderConnection!, order(id: ID!): Order }
`;
const TEXT = { type: "string" };
const TABLES = {
  swagger: "2.0",
  paths: { "/orders": { get: {}, post: {} } },
  definitions: {
    orders: {
      type: "object",
      required: ["id"],
      properties: {
        id: { type: "integer", description: "Note:\nThis is a Primary Key.<pk/>" },
        createdAt: TEXT,
        externalId: TEXT,
      },
    },
  },
};

function labels(config: GeneratedConfig): (string | undefined)[] {
  return NAMES.map(
    (name) =>
      config.resources.flatMap(({ fields }) => fields).find((field) => field.name === name)?.label,
  );
}

describe("labels from names", () => {
  it("should_read_the_same_from_graphql_and_postgrest", () => {
    const graphql = introspectGraphql(SCHEMA, { endpoint: ENDPOINT }).config;
    const postgrest = introspectPostgrest(TABLES, { baseUrl: ENDPOINT }).config;

    expect(labels(graphql)).toEqual(LABELS);
    expect(labels(postgrest)).toEqual(LABELS);
  });

  it("should_read_the_same_for_a_field_an_override_adds", () => {
    const generated = makeGenerated({ resources: [makeResource({ name: "orders" })] });
    const fields = Object.fromEntries(NAMES.map((name) => [name, { type: "string" as const }]));

    const config = resolveConfig(generated, defineConfig({ resources: { orders: { fields } } }));

    expect(labels(config)).toEqual(LABELS);
  });
});
