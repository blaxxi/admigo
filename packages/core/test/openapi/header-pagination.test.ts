import { expect, it } from "vitest";
import { createRestAdapter, presets } from "../../src/openapi/index.js";
import { createQuery } from "../../src/query/create.js";
import { makeResource } from "../factories.js";

const resource = makeResource();
const config = {
  dataSource: { kind: "rest", baseUrl: "https://api.test" },
  operations: [],
  resources: [resource],
};

it("should_read_pages_and_total_when_standard_headers_are_present", async () => {
  const adapter = createRestAdapter(config, {
    mapping: {
      ...presets.generic,
      response: { itemsPath: "data", totalHeader: "X-Total-Count", linksHeader: "Link" },
    },
    fetch: async () =>
      new Response(JSON.stringify({ data: [{ id: 3 }] }), {
        headers: {
          "X-Total-Count": "42",
          Link: '</products?page=3&per_page=2>; rel="next"; title="next, page", </products?page=1&per_page=2>; rel="prev", </products?page=21&per_page=2>; rel="last"',
        },
      }),
  });
  expect(await adapter.list(resource, createQuery())).toEqual({
    items: [{ id: 3 }],
    total: 42,
    pagination: {
      next: { kind: "offset", page: 3, perPage: 2 },
      prev: { kind: "offset", page: 1, perPage: 2 },
      last: { kind: "offset", page: 21, perPage: 2 },
    },
  });
  expect(adapter.capabilities(resource).total).toBe(true);
});

it("should_read_opaque_cursor_when_link_uses_mapped_query_names", async () => {
  const adapter = createRestAdapter(config, {
    mapping: {
      ...presets.generic,
      page: { kind: "cursor", afterParam: "after", firstParam: "limit" },
      response: { itemsPath: "data", linksHeader: "Link" },
    },
    fetch: async () =>
      new Response('{"data":[]}', {
        headers: { Link: '<https://api.test/products?after=a%2Bb&limit=5>; rel="next"' },
      }),
  });
  expect(
    await adapter.list(resource, createQuery({ page: { kind: "cursor", first: 5 } })),
  ).toMatchObject({
    nextCursor: "a+b",
    pagination: { next: { kind: "cursor", after: "a+b", first: 5 } },
  });
});

it.each(["", "NaN", "-1", "1.2", "Infinity"])(
  "should_ignore_total_when_header_is_invalid_%s",
  async (total) => {
    const adapter = createRestAdapter(config, {
      mapping: {
        ...presets.generic,
        response: { itemsPath: "data", totalHeader: "X-Total-Count", linksHeader: "Link" },
      },
      fetch: async () =>
        new Response('{"data":[]}', {
          headers: {
            "X-Total-Count": total,
            Link: '<bad>; rel="next", </products?page=-1&per_page=2>; rel="last"',
          },
        }),
    });
    expect(await adapter.list(resource, createQuery())).toEqual({ items: [] });
  },
);

it("should_retain_page_size_when_link_only_changes_the_page", async () => {
  const adapter = createRestAdapter(config, {
    mapping: { ...presets.generic, response: { itemsPath: "data", linksHeader: "Link" } },
    fetch: async () =>
      new Response('{"data":[]}', {
        headers: {
          Link: '</products?page=3>; rel="next", </products?page=1>; rel="prev", </products?page=9>; rel="last"',
        },
      }),
  });
  expect(
    await adapter.list(resource, createQuery({ page: { kind: "offset", page: 2, perPage: 10 } })),
  ).toMatchObject({
    pagination: {
      next: { kind: "offset", page: 3, perPage: 10 },
      prev: { kind: "offset", page: 1, perPage: 10 },
      last: { kind: "offset", page: 9, perPage: 10 },
    },
  });
});

it("should_keep_opaque_cursors_when_link_header_exceeds_two_thousand_characters", async () => {
  const cursor = "a".repeat(3000);
  const adapter = createRestAdapter(config, {
    mapping: {
      ...presets.generic,
      page: { kind: "cursor", afterParam: "after", firstParam: "limit" },
      response: { itemsPath: "data", linksHeader: "Link" },
    },
    fetch: async () =>
      new Response('{"data":[]}', {
        headers: { Link: `<https://api.test/products?after=${cursor}&limit=5>; rel="next"` },
      }),
  });
  expect(
    await adapter.list(resource, createQuery({ page: { kind: "cursor", first: 5 } })),
  ).toMatchObject({ nextCursor: cursor });
});

it("should_reject_response_when_link_header_exceeds_the_safety_limit", async () => {
  const adapter = createRestAdapter(config, {
    mapping: { ...presets.generic, response: { itemsPath: "data", linksHeader: "Link" } },
    fetch: async () =>
      new Response('{"data":[]}', {
        headers: { Link: `</products?page=2&per_page=1&token=${"x".repeat(65536)}>; rel="next"` },
      }),
  });
  await expect(adapter.list(resource, createQuery())).rejects.toMatchObject({ delivery: "sent" });
});
