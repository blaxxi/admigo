import { describe, expect, it } from "vitest";
import { createAdmin } from "../../src/admin/create-admin.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { createQuery } from "../../src/query/create.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import camelSpec from "../fixtures/camel-paging.openapi.json" with { type: "json" };

const BASE = "http://127.0.0.1:8000";
const PARENT_ID = "m1";
const PAGE_SIZE = 25;
const CURSOR_SIZE = 10;
const NEXT = "opaque-2";

const generated = introspectOpenApi(camelSpec, { specUrl: BASE, baseUrl: BASE });
const config = resolveConfig(generated);

function resourceOf(name: string) {
  const found = generated.resources.find((resource) => resource.name === name);
  if (found === undefined) throw new Error(`missing resource ${name}`);
  return found;
}

function fieldNames(name: string): readonly string[] {
  return resourceOf(name).fields.map((field) => field.name);
}

function setup(routes: Record<string, Route>) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(config, { fetch: fake.fetch });
  return { fake, adapter, admin: createAdmin(config, { adapter }) };
}

function pagedList(params: Readonly<Record<string, unknown>>, response: Record<string, unknown>) {
  return {
    get: {
      operationId: "listThings",
      parameters: Object.entries(params).map(([name, schema]) => ({ name, in: "query", schema })),
      responses: {
        "200": {
          description: "OK",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  items: {
                    type: "array",
                    items: { type: "object", properties: { id: { type: "string" } } },
                  },
                  ...response,
                },
              },
            },
          },
        },
      },
    },
  };
}

function listingOf(params: Readonly<Record<string, unknown>>, response: Record<string, unknown>) {
  const spec = { openapi: "3.1.0", paths: { "/things": pagedList(params, response) } };
  const [resource] = introspectOpenApi(spec, { specUrl: BASE, baseUrl: BASE }).resources;
  return { listing: resource?.listing, fields: resource?.fields.map((field) => field.name) };
}

const INTEGER = { type: "integer" };
const STRING = { type: "string" };

describe("page-number lists with a camelCase page size", () => {
  it("should_bind_pageSize_as_the_page_size_param", () => {
    expect(resourceOf("members").listing).toMatchObject({
      page: { kind: "offset", pageParam: "page", perPageParam: "pageSize" },
      maxPageSize: 100,
    });
    expect(resourceOf("members").listing?.pageSize).toBeUndefined();
  });

  it("should_not_turn_paging_params_into_filter_fields", () => {
    for (const name of ["members", "audit", "members-invoices"]) {
      expect(fieldNames(name)).not.toContain("pageSize");
      expect(fieldNames(name)).not.toContain("page");
    }
  });

  it("should_send_the_view_page_size_in_the_declared_param", async () => {
    const url = `${BASE}/v1/members?page=2&pageSize=${PAGE_SIZE}`;
    const { adapter, fake } = setup({
      [`GET ${url}`]: () => jsonResponse({ items: [], total: 0, page: 2, pageSize: PAGE_SIZE }),
    });
    await adapter.list(
      resourceOf("members"),
      createQuery({ page: { kind: "offset", page: 2, perPage: PAGE_SIZE } }),
    );
    expect(fake.requests.map((request) => request.url)).toEqual([url]);
  });

  it.each(["perPage", "page_size", "limit"])(
    "should_read_%s_with_page_as_the_page_size",
    (size) => {
      const read = listingOf({ page: INTEGER, [size]: INTEGER }, { total: INTEGER });
      expect(read.listing?.page).toEqual({ kind: "offset", pageParam: "page", perPageParam: size });
      expect(read.fields).toEqual(["id"]);
    },
  );

  it("should_keep_the_mapping_page_when_its_params_are_declared", () => {
    const read = listingOf({ page: INTEGER, per_page: INTEGER }, { total: INTEGER });
    expect(read.listing?.page).toBeUndefined();
  });
});

describe("cursor lists", () => {
  it("should_map_cursor_and_limit_to_cursor_paging", () => {
    const listing = resourceOf("members-events").listing;
    expect(listing).toMatchObject({
      page: { kind: "cursor", afterParam: "cursor", firstParam: "limit" },
      nextCursor: "nextCursor",
    });
    expect(listing?.paginated).toBeUndefined();
    expect(listing?.ignored).toBeUndefined();
    expect(fieldNames("members-events")).not.toContain("limit");
  });

  it("should_read_after_and_next_cursor_in_snake_case", () => {
    const read = listingOf(
      { after: STRING, limit: INTEGER },
      { next_cursor: { type: "string", nullable: true } },
    );
    expect(read.listing).toMatchObject({
      page: { kind: "cursor", afterParam: "after", firstParam: "limit" },
      nextCursor: "next_cursor",
    });
  });

  it("should_page_a_related_cursor_list_by_its_next_cursor", async () => {
    const first = `${BASE}/v1/members/${PARENT_ID}/events?limit=${CURSOR_SIZE}`;
    const second = `${BASE}/v1/members/${PARENT_ID}/events?cursor=${NEXT}&limit=${CURSOR_SIZE}`;
    const { admin, fake } = setup({
      [`GET ${first}`]: () => jsonResponse({ items: [{ id: "r1" }], nextCursor: NEXT }),
      [`GET ${second}`]: () => jsonResponse({ items: [{ id: "r2" }], nextCursor: null }),
    });
    const members = admin.resource("members");
    const opened = await members.related(
      "events",
      PARENT_ID,
      createQuery({ page: { kind: "cursor", first: CURSOR_SIZE } }),
    );
    const next = await members.related(
      "events",
      PARENT_ID,
      createQuery({ page: { kind: "cursor", first: CURSOR_SIZE, after: NEXT } }),
    );
    expect(admin.resource("members-events").capabilities().cursor).toBe(true);
    expect(opened.nextCursor).toBe(NEXT);
    expect(next.nextCursor).toBeUndefined();
    expect(fake.requests.map((request) => new URL(request.url).search)).toEqual([
      new URL(first).search,
      new URL(second).search,
    ]);
  });

  it("should_read_a_first_offset_page_as_the_first_cursor_page", async () => {
    const first = `${BASE}/v1/members/${PARENT_ID}/events?limit=${CURSOR_SIZE}`;
    const { admin } = setup({
      [`GET ${first}`]: () => jsonResponse({ items: [{ id: "r1" }], nextCursor: NEXT }),
    });
    const result = await admin
      .resource("members")
      .related(
        "events",
        PARENT_ID,
        createQuery({ page: { kind: "offset", page: 1, perPage: CURSOR_SIZE } }),
      );
    expect(result.nextCursor).toBe(NEXT);
  });
});
