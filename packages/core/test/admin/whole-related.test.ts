import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig, validateConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { createQuery } from "../../src/query/create.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const BASE = "https://api.example.com";
const STORE_ID = 4;
const PRODUCT_ID = 7;
const LISTING_ID = 30;
const PRODUCTS_URL = `${BASE}/stores/${STORE_ID}/products`;
const PRODUCTS = [
  { id: PRODUCT_ID, name: "Oak table", listing_id: null },
  { id: 8, name: "Pine shelf", listing_id: 31 },
  { id: 9, name: "Oak chair", listing_id: null },
];
const LISTINGS = [
  { id: LISTING_ID, title: "Table listing" },
  { id: 31, title: "Shelf listing" },
];

const stores = makeResource({
  name: "stores",
  label: "Stores",
  path: "/stores",
  listing: { paginated: false },
  fields: [makeField({ name: "id", type: "integer", readOnly: true }), makeField({ name: "name" })],
  operations: { list: true, get: false, create: false, update: false, delete: false },
  relations: [
    {
      name: "products",
      label: "Products",
      resource: "store-products",
      foreignKey: "store",
      kind: "hasMany",
      operationId: "list_store_products",
    },
  ],
});

const storeProducts = makeResource({
  name: "store-products",
  label: "Products",
  path: "/stores/{store}/products",
  listing: { paginated: false },
  fields: [
    makeField({ name: "id", type: "integer", readOnly: true }),
    makeField({ name: "name" }),
    makeField({ name: "listing_id", type: "integer", nullable: true }),
  ],
  operations: { list: false, get: false, create: false, update: false, delete: false },
});

const OPERATIONS = [
  makeOperation({
    id: "list_store_products",
    method: "get",
    path: "/stores/{store}/products",
    resource: "store-products",
    scope: "collection",
    params: [{ name: "store", in: "path", required: true, field: makeField({ name: "store" }) }],
  }),
  makeOperation({
    id: "link_product",
    method: "post",
    path: "/products/{product}",
    resource: undefined,
    scope: "other",
    params: [
      {
        name: "product",
        in: "path",
        required: true,
        field: makeField({ name: "product", type: "integer" }),
      },
    ],
  }),
];

const LINKED: ConfigOverrides = {
  resources: {
    "store-products": {
      writes: { update: { operation: "link_product", partial: true } },
      fields: {
        listing_id: { options: { kind: "meta", path: "listings", labelField: "title" } },
      },
    },
  },
};

function setup(overrides: ConfigOverrides = LINKED) {
  const config = resolveConfig(
    makeGenerated({ resources: [stores, storeProducts], operations: OPERATIONS }),
    overrides,
  );
  const fake = fakeFetch({
    [`GET ${PRODUCTS_URL}`]: () => jsonResponse({ data: PRODUCTS, listings: LISTINGS }),
    [`POST ${BASE}/products/${PRODUCT_ID}`]: () =>
      jsonResponse({ data: { ...PRODUCTS[0], listing_id: LISTING_ID } }),
  });
  const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });
  return { admin: createAdmin(config, { adapter }), requests: fake.requests };
}

describe("whole related lists", () => {
  it("should_search_a_whole_sub_collection_in_memory", async () => {
    const { admin } = setup();

    const found = await admin
      .resource("stores")
      .related("products", STORE_ID, createQuery({ search: "oak" }));

    expect(found.items.map((row) => row.id)).toEqual([PRODUCT_ID, 9]);
    expect(found.total).toBe(2);
  });

  it("should_keep_the_sibling_arrays_an_option_source_reads", async () => {
    const { admin } = setup();

    const found = await admin.resource("stores").related("products", STORE_ID, createQuery());

    expect(found.meta).toEqual({ listings: LISTINGS });
  });
});

describe("options from the list response", () => {
  it("should_read_the_sibling_array_of_a_meta_source_with_the_list", () => {
    const { admin } = setup();

    expect(admin.resource("store-products").def.listing?.meta).toEqual({ listings: "listings" });
  });
});

describe("update routes outside the resource", () => {
  it("should_save_a_nested_row_through_an_operation_of_another_scope", async () => {
    const { admin, requests } = setup();

    await admin.resource("store-products").update(PRODUCT_ID, { listing_id: LISTING_ID });

    expect(requests.at(-1)).toMatchObject({
      method: "POST",
      url: `${BASE}/products/${PRODUCT_ID}`,
    });
    expect(JSON.parse(requests.at(-1)?.body ?? "")).toEqual({ listing_id: LISTING_ID });
    expect(admin.resource("store-products").def.operations.update).toBe(true);
  });
});

describe("related list settings", () => {
  it("should_keep_inline_edits_on_the_relation_when_the_override_asks", () => {
    const { admin } = setup({
      ...LINKED,
      resources: { ...LINKED.resources, stores: { relations: { products: { inline: true } } } },
    });

    expect(admin.resource("stores").def.relations?.[0]).toMatchObject({ inline: true });
  });
});

describe("rules on the parent record", () => {
  it("should_accept_a_field_rule_that_reads_the_parent_record", () => {
    const { admin } = setup({
      resources: {
        "store-products": {
          fields: { listing_id: { disabledWhen: { field: "$parent.catalog_id", op: "empty" } } },
        },
      },
    });

    expect(validateConfig(admin.config)).not.toContainEqual(
      expect.objectContaining({ code: "rule.unknownField" }),
    );
  });
});
