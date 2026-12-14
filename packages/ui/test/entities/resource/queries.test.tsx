import { createQuery } from "@admigo/core";
import type { AdminResource, Query } from "@admigo/core";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import {
  infiniteListQuery,
  listQuery,
  optionsQuery,
  pagedListQuery,
} from "../../../src/entities/resource";
import { createQueryClient } from "../../../src/shared/api";
import { createTestAdmin, products, productName } from "../../factories";
import { lumen } from "../../msw/lumen";

const RESOURCE = "products";
const PER_PAGE = 2;
const FIRST_PAGE = createQuery({ page: { kind: "offset", page: 1, perPage: PER_PAGE } });
const SECOND_PAGE = createQuery({ page: { kind: "offset", page: 2, perPage: PER_PAGE } });
const NEXT_PAGE = "Next page";
const CURSOR_PAGE = 100;

function Rows({
  resource,
  initial,
}: {
  readonly resource: AdminResource;
  readonly initial: Query;
}) {
  const [query, setQuery] = useState(initial);
  const { data, isPlaceholderData } = useQuery(listQuery(resource, query));
  return (
    <div>
      <button type="button" onClick={() => setQuery(SECOND_PAGE)}>
        {NEXT_PAGE}
      </button>
      <ul aria-busy={isPlaceholderData}>
        {data?.items.map((row) => (
          <li key={String(row.id)}>{productName(row)}</li>
        ))}
      </ul>
    </div>
  );
}

describe("list queries", () => {
  it("should_keep_previous_rows_when_query_changes", async () => {
    const secondPage = Promise.withResolvers<void>();
    const hold = (page: number) => (page === 2 ? secondPage.promise : Promise.resolve());
    const admin = createTestAdmin([lumen.list(RESOURCE, products(PER_PAGE * 2), hold)]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    const screen = await render(
      <QueryClientProvider client={client}>
        <Rows resource={admin.resource(RESOURCE)} initial={FIRST_PAGE} />
      </QueryClientProvider>,
    );
    await expect.element(screen.getByText("Product 1")).toBeVisible();

    await screen.getByRole("button", { name: NEXT_PAGE }).click();

    await expect.element(screen.getByRole("list")).toHaveAttribute("aria-busy", "true");
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    secondPage.resolve();
    await expect.element(screen.getByText("Product 3")).toBeVisible();
  });
});

it("should_follow_link_page_and_size_when_offset_response_is_short", async () => {
  const seen: Query[] = [];
  const resource: AdminResource = {
    ...createTestAdmin().resource(RESOURCE),
    list: async (query) => {
      seen.push(query);
      return seen.length === 1
        ? { items: [{ id: 1 }], pagination: { next: { kind: "offset", page: 4, perPage: 3 } } }
        : { items: [{ id: 2 }] };
    },
  };
  const client = createQueryClient({ onUnauthorized: vi.fn() });
  const options = pagedListQuery(resource, FIRST_PAGE);
  await client.fetchInfiniteQuery({ ...options, pages: 2 });
  expect(seen.map((query) => query.page)).toEqual([
    { kind: "offset", page: 1, perPage: 2 },
    { kind: "offset", page: 4, perPage: 3 },
  ]);
});

it.each([undefined, "next"])(
  "should_follow_cursor_link_size_when_response_cursor_is_%s",
  async (nextCursor) => {
    const seen: Query[] = [];
    const resource: AdminResource = {
      ...createTestAdmin().resource(RESOURCE),
      list: async (query) => {
        seen.push(query);
        return seen.length === 1
          ? {
              items: [{ id: 1 }],
              nextCursor,
              pagination: { next: { kind: "cursor", first: 3, after: "next" } },
            }
          : { items: [{ id: 2 }] };
      },
    };
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    const query = createQuery({ page: { kind: "cursor", first: 2 } });
    await client.fetchInfiniteQuery({ ...infiniteListQuery(resource, query), pages: 2 });
    expect(seen.map((request) => request.page)).toEqual([
      { kind: "cursor", first: 2 },
      { kind: "cursor", first: 3, after: "next" },
    ]);
  },
);

it("should_page_a_cursor_resource_by_cursor_when_views_load_pages", async () => {
  const seen: Query[] = [];
  const base = createTestAdmin().resource(RESOURCE);
  const resource: AdminResource = {
    ...base,
    capabilities: () => ({ ...base.capabilities(), cursor: true, total: true }),
    list: async (query) => {
      seen.push(query);
      return seen.length === 1
        ? { items: [{ id: 1 }, { id: 2 }], total: 3, nextCursor: "second" }
        : { items: [{ id: 3 }], total: 3 };
    },
  };
  const client = createQueryClient({ onUnauthorized: vi.fn() });
  const query = createQuery({ page: { kind: "cursor", first: 2 } });
  await client.fetchInfiniteQuery({ ...pagedListQuery(resource, query), pages: 2 });
  expect(seen.map((request) => request.page)).toEqual([
    { kind: "cursor", first: 2 },
    { kind: "cursor", first: 2, after: "second" },
  ]);
});

it("should_load_a_cursor_resource_options_in_pages_a_relay_server_accepts", async () => {
  const seen: Query[] = [];
  const base = createTestAdmin().resource(RESOURCE);
  const resource: AdminResource = {
    ...base,
    capabilities: () => ({ ...base.capabilities(), cursor: true }),
    list: async (query) => {
      seen.push(query);
      return seen.length === 1
        ? {
            items: [{ id: 1 }],
            pagination: { next: { kind: "cursor", first: CURSOR_PAGE, after: "one" } },
          }
        : { items: [{ id: 2 }] };
    },
  };
  const client = createQueryClient({ onUnauthorized: vi.fn() });

  const options = await client.fetchQuery(optionsQuery(resource));

  expect(seen.map((query) => query.page)).toEqual([
    { kind: "cursor", first: CURSOR_PAGE },
    { kind: "cursor", first: CURSOR_PAGE, after: "one" },
  ]);
  expect(options.items).toEqual([{ id: 1 }, { id: 2 }]);
});

it("should_follow_a_relay_end_cursor_when_loading_cursor_options", async () => {
  const seen: Query[] = [];
  const base = createTestAdmin().resource(RESOURCE);
  const resource: AdminResource = {
    ...base,
    capabilities: () => ({ ...base.capabilities(), cursor: true }),
    list: async (query) => {
      seen.push(query);
      return seen.length === 1 ? { items: [{ id: 1 }], nextCursor: "one" } : { items: [{ id: 2 }] };
    },
  };
  const client = createQueryClient({ onUnauthorized: vi.fn() });

  const options = await client.fetchQuery(optionsQuery(resource));

  expect(options.items).toEqual([{ id: 1 }, { id: 2 }]);
});
