import { describe, expect, it } from "vitest";
import { createRestAdapter, presets } from "../../src/openapi/index.js";
import { createQuery } from "../../src/query/create.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";

const PRODUCTS = "https://api.test/products";
const COUNT_URL = `${PRODUCTS}?status=draft&page=1&per_page=1`;
const UPDATE_URL = `${PRODUCTS}/bulk-update`;
const selectionField = makeField({ name: "selection", type: "object" });
const bulkUpdate = makeOperation({
  id: "products.bulkUpdate",
  path: "/products/bulk-update",
  body: {
    contentTypes: ["application/json"],
    fields: [selectionField],
    fieldsByContentType: { "application/json": [selectionField] },
    required: true,
  },
});
const limited = makeResource({ bulk: { maxSelectable: 2 } });
const selection = {
  kind: "query",
  query: createQuery({ filters: [{ field: "status", op: "eq", value: "draft" }] }),
  except: [1],
} as const;
const headerMapping = {
  ...presets.generic,
  response: { itemsPath: "data", totalHeader: "X-Total-Count" },
} as const;

describe("pagination headers across adapter operations", () => {
  it("should_fetch_unresolved_ids_when_only_link_reveals_a_truncated_get_many_page", async () => {
    const listUrl = `${PRODUCTS}?id_in=9%2C7%2C8&page=1&per_page=3`;
    const fake = fakeFetch({
      [`GET ${listUrl}`]: () =>
        new Response('{"data":[{"id":9}]}', {
          headers: { Link: `</products?page=2&per_page=1&token=${"a".repeat(3000)}>; rel="next"` },
        }),
      [`GET ${PRODUCTS}/7`]: () => jsonResponse({ message: "Not found" }, 404),
      [`GET ${PRODUCTS}/8`]: () => jsonResponse({ id: 8 }),
    });
    const adapter = createRestAdapter(restConfig(), {
      fetch: fake.fetch,
      mapping: { ...presets.generic, response: { itemsPath: "data", linksHeader: "Link" } },
    });

    const result = await adapter.getMany(makeResource(), [9, 7, 8, 7]);

    expect(result).toEqual({ records: [{ id: 9 }, { id: 8 }], missing: [7] });
    expect(fake.requests.map((request) => request.url)).toEqual([
      listUrl,
      `${PRODUCTS}/7`,
      `${PRODUCTS}/8`,
    ]);
  });

  it("should_refuse_native_query_bulk_before_writing_when_header_total_exceeds_limit", async () => {
    const fake = fakeFetch({
      [`GET ${COUNT_URL}`]: () =>
        new Response('{"data":[{"id":1}]}', { headers: { "X-Total-Count": "4" } }),
      [`POST ${UPDATE_URL}`]: () => jsonResponse({ succeeded: [2, 3, 4], failed: [] }),
    });
    const adapter = createRestAdapter(restConfig({ operations: [bulkUpdate] }), {
      fetch: fake.fetch,
      mapping: headerMapping,
    });

    await expect(
      adapter.updateMany(limited, selection, { status: "archived" }),
    ).rejects.toMatchObject({
      kind: "validation",
      message: "Select at most 2 records",
    });
    expect(fake.requests.map((request) => [request.method, request.url])).toEqual([
      ["GET", COUNT_URL],
    ]);
  });

  it("should_allow_native_query_bulk_when_exclusions_reach_the_header_limit", async () => {
    const fake = fakeFetch({
      [`GET ${COUNT_URL}`]: () =>
        new Response('{"data":[{"id":1}]}', { headers: { "X-Total-Count": "3" } }),
      [`POST ${UPDATE_URL}`]: () => jsonResponse({ succeeded: [2, 3], failed: [] }),
    });
    const adapter = createRestAdapter(restConfig({ operations: [bulkUpdate] }), {
      fetch: fake.fetch,
      mapping: headerMapping,
    });

    const result = await adapter.updateMany(limited, selection, { status: "archived" });

    expect(result).toEqual({ succeeded: [2, 3], failed: [], unconfirmed: [] });
    expect(fake.requests.map((request) => request.method)).toEqual(["GET", "POST"]);
    expect(JSON.parse(fake.requests[1]?.body ?? "null")).toEqual({
      selection: { filter: { status: "draft" }, except: [1] },
      data: { status: "archived" },
    });
  });
});
