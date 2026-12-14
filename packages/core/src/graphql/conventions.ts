export interface GraphqlConventions {
  readonly nodes: string;
  readonly edges: string;
  readonly node: string;
  readonly pageInfo: string;
  readonly hasNextPage: string;
  readonly endCursor: string;
  readonly totalCount: string;
  readonly input: string;
  readonly deletedId: string;
  readonly filter: string;
  readonly order: string;
  readonly userErrors: string;
  readonly first: string;
  readonly after: string;
  readonly pageSize: number;
}

export const relay: GraphqlConventions = Object.freeze({
  nodes: "nodes",
  edges: "edges",
  node: "node",
  pageInfo: "pageInfo",
  hasNextPage: "hasNextPage",
  endCursor: "endCursor",
  totalCount: "totalCount",
  input: "input",
  deletedId: "deletedId",
  filter: "filter",
  order: "order",
  userErrors: "userErrors",
  first: "first",
  after: "after",
  pageSize: 100,
});
