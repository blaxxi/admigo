import { expect, it } from "vitest";
import { graphql, buildSchema } from "graphql";
import { introspectGraphql, createGraphqlAdapter } from "../../src/graphql/index.js";

it("should_use_configured_names_when_the_dialect_is_not_relay", async () => {
  const source = `
    type Product { id: ID!, name: String! }
    type Page { more: Boolean!, cursor: String }
    type Products { items: [Product!]!, paging: Page!, total: Int! }
    input ProductData { name: String! }
    input TextFilter { eq: String }
    input ProductFilter { name: TextFilter }
    enum SortField { NAME }
    enum Direction { ASC DESC }
    input ProductOrder { field: SortField!, direction: Direction! }
    type Problem { field: [String!], message: String! }
    type ProductPayload { product: Product, problems: [Problem!]! }
    type DeletePayload { erased: ID!, problems: [Problem!]! }
    type Query { products(limit: Int!, cursorAfter: String, where: ProductFilter, sortBy: ProductOrder): Products! }
    type Mutation { createProduct(data: ProductData!): ProductPayload!, deleteProduct(id: ID!): DeletePayload! }
  `;
  const schema = buildSchema(source);
  const conventions = {
    nodes: "items",
    pageInfo: "paging",
    hasNextPage: "more",
    endCursor: "cursor",
    totalCount: "total",
    input: "data",
    filter: "where",
    order: "sortBy",
    userErrors: "problems",
    deletedId: "erased",
    first: "limit",
    after: "cursorAfter",
  };
  const result = introspectGraphql(source, {
    endpoint: "https://example.test/graphql",
    conventions,
  });
  const adapter = createGraphqlAdapter(result.config, {
    metadata: result.metadata,
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      const response = await graphql({
        schema,
        source: body.query,
        variableValues: body.variables,
        rootValue: {
          products: (args: unknown) => {
            expect(args).toEqual({
              limit: 10,
              where: { name: { eq: "Chair" } },
              sortBy: { field: "NAME", direction: "ASC" },
            });
            return {
              items: [{ id: "1", name: "Chair" }],
              paging: { more: false },
              total: 1,
            };
          },
          createProduct: ({ data }: { data: { name: string } }) =>
            data.name === "bad"
              ? { product: null, problems: [{ field: ["data", "name"], message: "Invalid name" }] }
              : { product: { id: "2", ...data }, problems: [] },
          deleteProduct: ({ id }: { id: string }) => ({ erased: id, problems: [] }),
        },
      });
      return Response.json(response);
    },
  });
  const resource = result.config.resources[0];
  if (!resource) throw new Error("Resource was not discovered");
  expect(
    await adapter.list(resource, {
      page: { kind: "cursor", first: 10 },
      filters: [{ field: "name", op: "eq", value: "Chair" }],
      sort: [{ field: "name", dir: "asc" }],
    }),
  ).toEqual({ items: [{ id: "1", name: "Chair" }], total: 1 });
  expect(await adapter.create(resource, { name: "Desk" })).toEqual({ id: "2", name: "Desk" });
  await expect(adapter.create(resource, { name: "bad" })).rejects.toMatchObject({
    kind: "validation",
    fieldErrors: { name: ["Invalid name"] },
  });
  await expect(adapter.delete(resource, "2")).resolves.toBeUndefined();
});

it("should_keep_relay_names_when_a_convention_is_left_undefined", () => {
  const source = `
    type Product { id: ID!, name: String! }
    type ProductEdge { node: Product! }
    type PageInfo { hasNextPage: Boolean!, endCursor: String }
    type ProductConnection { edges: [ProductEdge!]!, pageInfo: PageInfo! }
    type Query { products(first: Int, after: String): ProductConnection! }
  `;

  const result = introspectGraphql(source, {
    endpoint: "https://example.test/graphql",
    conventions: { edges: undefined },
  });

  expect(result.config.resources.map((resource) => resource.name)).toEqual(["products"]);
});
