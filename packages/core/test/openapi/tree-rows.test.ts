import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/index.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";

const BASE = "http://api.test";
const node = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    slug: { type: "string" },
    children: { type: "array", items: { $ref: "#/components/schemas/Category" } },
  },
};
const spec = {
  openapi: "3.1.0",
  info: { title: "t", version: "1" },
  components: { schemas: { Category: node } },
  paths: {
    "/categories": {
      get: {
        responses: {
          "200": {
            description: "ok",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: { type: "array", items: { $ref: "#/components/schemas/Category" } },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};
const TREE = [
  {
    id: 1,
    name: "Guides",
    slug: "guides",
    children: [{ id: 2, name: "Setup", slug: "setup", children: [] }],
  },
  { id: 3, name: "News", slug: "news", children: [] },
];

describe("nested trees", () => {
  it("should_import_a_children_tree_as_rows_with_a_parent", async () => {
    const generated = introspectOpenApi(spec, {
      baseUrl: BASE,
      specUrl: `${BASE}/spec.json`,
      mapping: "laravel",
    });
    const config = resolveConfig(generated);
    const categories = config.resources.find((resource) => resource.name === "categories");
    if (categories === undefined) throw new Error("No categories.");
    const fake = fakeFetch({ [`GET ${BASE}/categories`]: () => jsonResponse({ data: TREE }) });
    const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });

    const list = await adapter.list(categories, {
      filters: [],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 50 },
    });

    expect(categories.listing?.tree).toEqual({ children: "children", parent: "parent_id" });
    expect(categories.fields.find((field) => field.name === "parent_id")?.relation).toEqual({
      resource: "categories",
      kind: "belongsTo",
    });
    expect(list.items.map((row) => [row["id"], row["parent_id"] ?? null])).toEqual([
      [1, null],
      [2, 1],
      [3, null],
    ]);
  });
});
