import { readFileSync } from "node:fs";
import { buildSchema, graphql as execute } from "graphql";
import { HttpResponse } from "msw";
import { graphql } from "msw/graphql";
import { fixtureFetch } from "../testing/fixture-server.js";
import type { Id, PlainRecord, Query } from "../../src/model/index.js";

export const SDL = readFileSync(new URL("../fixtures/fleetwatch.graphql", import.meta.url), "utf8");
export const ENDPOINT = "https://fleetwatch.test/graphql";
export const QUERY: Query = { filters: [], sort: [], page: { kind: "cursor", first: 100 } };
export const REGION_RECORDS = [
  { id: "r1", name: "Lisbon", kind: "REGION", parentId: null },
  { id: "r2", name: "Porto", kind: "REGION", parentId: "r1" },
  { id: "r3", name: "Madrid", kind: "COUNTRY", parentId: null },
  { id: "r4", name: "Berlin", kind: "DEPOT", parentId: "r3" },
];

export function graphqlFixture(sdl = SDL) {
  const schema = buildSchema(sdl);
  const records: PlainRecord[] = structuredClone(REGION_RECORDS);
  const requests: { query: string; variables: Record<string, unknown> }[] = [];
  const typed = (record: PlainRecord | undefined) =>
    record ? { ...record, __typename: "Region" } : null;
  const node = ({ id }: { id: string }) =>
    id === "t1"
      ? { __typename: "Trip", id, stops: () => connection([], {}) }
      : typed(records.find((r) => r["id"] === id));
  function connection(
    items: PlainRecord[],
    { first = 100, after }: { first?: number; after?: string },
  ) {
    const start = Number(after ?? 0);
    const page = items.slice(start, start + first);
    return {
      edges: page.map((item, i) => ({ node: item, cursor: String(start + i + 1) })),
      totalCount: items.length,
      pageInfo: {
        hasNextPage: start + first < items.length,
        endCursor: page.length ? String(start + page.length) : null,
      },
    };
  }
  const root = {
    node,
    nodes: ({ ids }: { ids: string[] }) => ids.map((id) => node({ id })),
    regions: ({
      filter = {},
      order,
      first,
      after,
    }: {
      filter?: Record<string, Record<string, unknown>>;
      order?: { field: string; direction: string };
      first?: number;
      after?: string;
    }) => {
      const items = records.filter((r) =>
        Object.entries(filter ?? {})
          .filter(([, ops]) => ops != null)
          .every(([field, ops]) =>
            Object.entries(ops)
              .filter(([, value]) => value != null)
              .every(([op, value]) => {
                const actual = r[field];
                if (op === "eq") return actual === value;
                if (op === "in") return Array.isArray(value) && value.includes(actual);
                if (op === "contains") return String(actual).includes(String(value));
                throw new Error(`Unsupported fixture operator ${op}`);
              }),
          ),
      );
      if (order)
        items.sort(
          (a, b) =>
            String(a[order.field.toLowerCase()]).localeCompare(
              String(b[order.field.toLowerCase()]),
            ) * (order.direction === "DESC" ? -1 : 1),
        );
      return connection(items, { first, after });
    },
    createRegion: ({ input }: { input: PlainRecord }) => {
      const record = {
        ...input,
        id: `created-${records.length}`,
        parentId: input["parentId"] ?? null,
      };
      records.push(record);
      return { node: typed(record), errors: [] };
    },
    updateRegion: ({ id, input }: { id: string; input: PlainRecord }) => {
      if (input["name"] === "invalid")
        return {
          node: null,
          errors: [{ code: "VALIDATION", field: "name", message: "Name is reserved" }],
        };
      const record = records.find((r) => r["id"] === id);
      if (!record) return { node: null, errors: [{ code: "NOT_FOUND", message: "Missing" }] };
      Object.assign(record, input);
      return { node: typed(record), errors: [] };
    },
    deleteRegion: ({ id }: { id: string }) => {
      const index = records.findIndex((r) => r["id"] === id);
      if (index === -1) return { errors: [{ code: "NOT_FOUND", message: "Missing" }] };
      records.splice(index, 1);
      return { deletedId: id, errors: [] };
    },
  };
  const handler = graphql.link(ENDPOINT).operation(async ({ query, variables }) => {
    requests.push({ query, variables });
    const result = await execute({
      schema,
      source: query,
      variableValues: variables,
      rootValue: root,
    });
    return HttpResponse.json(result);
  });
  return { fetch: fixtureFetch(() => [handler]), requests, records, root, schema };
}

export function required<T>(value: T | null | undefined): T {
  if (value === undefined || value === null) throw new Error("Missing fixture value");
  return value;
}

export function recordId(value: unknown): Id {
  if (typeof value !== "string" && typeof value !== "number") throw new Error("Invalid record id");
  return value;
}
