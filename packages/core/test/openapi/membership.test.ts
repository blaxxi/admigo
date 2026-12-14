import { describe, expect, it } from "vitest";
import { listRelated } from "../../src/admin/related.js";
import { createQuery } from "../../src/query/create.js";
import type { RelationDef } from "../../src/model/index.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { buildSearchParams } from "../../src/openapi/mapping.js";
import { presets } from "../../src/openapi/presets.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeField, makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const TAG = 7;
const OTHER_TAG = 9;
const ENDPOINTS = { specUrl: `${BASE}/openapi.json`, baseUrl: BASE };
const OPERATOR_MAPPING: RestQueryMapping = {
  ...presets.laravel,
  filter: {
    param: "filter[{field}][{op}]",
    ops: { eq: "", in: "", hasAny: "in" },
    opStyle: "param-template",
    arraySeparator: ",",
  },
};
const tagsField = makeField({
  name: "tags",
  type: "list",
  items: makeField({ name: "tag", type: "object" }),
});

function json(schema: unknown) {
  return { description: "OK", content: { "application/json": { schema } } };
}

function collection(item: unknown, parameters: readonly unknown[] = []) {
  return { get: { parameters, responses: { "200": json({ type: "array", items: item }) } } };
}

const tagItem = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "integer" }, name: { type: "string" } },
};
const productItem = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "integer" },
    status: { type: "string" },
    tags: { type: "array", items: tagItem },
  },
};

function storeSpec(parameters: readonly unknown[]) {
  return {
    openapi: "3.1.0",
    paths: {
      "/products": collection(productItem, parameters),
      "/products/{id}": { get: { responses: { "200": json(productItem) } } },
      "/tags": collection(tagItem),
      "/tags/{id}": { get: { responses: { "200": json(tagItem) } } },
    },
  };
}

function query(name: string) {
  return { name, in: "query", schema: { type: "string" } };
}

function resourceOf(spec: unknown, name: string, mapping: string | RestQueryMapping) {
  const resource = introspectOpenApi(spec, { ...ENDPOINTS, mapping }).resources.find(
    (candidate) => candidate.name === name,
  );
  if (resource === undefined) throw new Error(`missing resource ${name}`);
  return resource;
}

describe("membership filters over REST", () => {
  it("should_encode_has_any_with_the_mapped_operator_token", () => {
    const params = buildSearchParams(
      createQuery({ filters: [{ field: "tags", op: "hasAny", value: [TAG, OTHER_TAG] }] }),
      OPERATOR_MAPPING,
    );

    expect(params.get("filter[tags][in]")).toBe(`${TAG},${OTHER_TAG}`);
  });

  it("should_encode_has_any_as_the_plain_filter_in_the_laravel_preset", () => {
    const params = buildSearchParams(
      createQuery({ filters: [{ field: "tags", op: "hasAny", value: [TAG] }] }),
      presets.laravel,
    );

    expect(params.get("filter[tags]")).toBe(String(TAG));
  });

  it("should_refuse_membership_operators_the_mapping_does_not_encode", () => {
    const adapter = createRestAdapter(restConfig(), { mapping: OPERATOR_MAPPING });

    expect(adapter.capabilities(makeResource()).filterOps).toContain("hasAny");
    expect(adapter.capabilities(makeResource()).filterOps).not.toContain("hasAll");
    expect(() =>
      buildSearchParams(
        createQuery({ filters: [{ field: "tags", op: "hasNone", value: [TAG] }] }),
        OPERATOR_MAPPING,
      ),
    ).toThrow(/hasNone/);
  });

  it("should_offer_membership_only_on_list_fields_with_a_declared_filter", () => {
    const spec = storeSpec([query("filter[tags][in]"), query("filter[status]")]);

    const products = resourceOf(spec, "products", OPERATOR_MAPPING);

    expect(
      Object.fromEntries(products.fields.map((field) => [field.name, field.filterOps])),
    ).toEqual({ id: [], status: ["eq", "in"], tags: ["hasAny"] });
  });

  it("should_keep_scalar_and_membership_operators_apart_when_they_share_a_parameter", () => {
    const spec = storeSpec([query("filter[tags]"), query("filter[status]")]);

    const products = resourceOf(spec, "products", "laravel");

    expect(
      Object.fromEntries(products.fields.map((field) => [field.name, field.filterOps])),
    ).toEqual({ id: [], status: ["eq", "in"], tags: ["hasAny"] });
  });

  it("should_relate_the_linked_resource_back_through_the_list_field", () => {
    const spec = storeSpec([query("filter[tags][in]")]);

    const tags = resourceOf(spec, "tags", OPERATOR_MAPPING);

    expect(tags.relations).toEqual([
      {
        name: "products",
        label: "Products",
        resource: "products",
        foreignKey: "tags",
        kind: "manyToMany",
      },
    ]);
  });

  it("should_not_relate_back_when_the_list_field_cannot_be_filtered", () => {
    const spec = storeSpec([query("filter[status]")]);

    expect(resourceOf(spec, "tags", OPERATOR_MAPPING).relations).toBeUndefined();
  });

  it("should_list_related_records_through_the_membership_filter", async () => {
    const products = makeResource({ name: "products", path: "/products", fields: [tagsField] });
    const tags = makeResource({ name: "tags", path: "/tags" });
    const relation: RelationDef = {
      name: "products",
      label: "Products",
      resource: "products",
      foreignKey: "tags",
      kind: "manyToMany",
    };
    const url = `${BASE}/products?filter%5Btags%5D%5Bin%5D=${TAG}&page=1&per_page=25`;
    const backend = fakeFetch({ [`GET ${url}`]: () => jsonResponse({ data: [{ id: 1 }] }) });
    const adapter = createRestAdapter(restConfig({ resources: [products, tags] }), {
      mapping: OPERATOR_MAPPING,
      fetch: backend.fetch,
    });

    const result = await listRelated(adapter, {
      parent: tags,
      parentId: TAG,
      relation,
      child: products,
      query: createQuery(),
    });

    expect(result.items).toEqual([{ id: 1 }]);
    expect(backend.requests).toHaveLength(1);
  });
});
