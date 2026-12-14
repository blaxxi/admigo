import { createQuery } from "@admigo/core";
import type { AdminResource, ListResult } from "@admigo/core";
import { InfiniteQueryObserver, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { recordQuery, relatedQuery, infiniteListQuery } from "../../../src/entities/resource";
import { createQueryClient, keys } from "../../../src/shared/api";
import { createTestAdmin, product } from "../../factories";
import { LUMEN_BASE_URL } from "../../msw/lumen";

const PRODUCTS = "products";
const CATEGORIES = "categories";
const RELATION = "products";
const ID = 1;
const PER_PAGE = 2;
const NEXT_CURSOR = "page-2";
const CELLS = 10;
const ID_FILTER = "filter[id]";

function page(nextCursor?: string): ListResult {
  return nextCursor === undefined ? { items: [product(ID)] } : { items: [product(ID)], nextCursor };
}

function Cell({ resource, id }: { readonly resource: AdminResource; readonly id: number }) {
  const { data } = useQuery(recordQuery(resource, id, { batched: true }));
  return <li>{data === undefined ? "" : String(data.name)}</li>;
}

function Name({ resource }: { readonly resource: AdminResource }) {
  const { data } = useQuery(recordQuery(resource, ID));
  return <p>{data === undefined ? "" : String(data.name)}</p>;
}

describe("infinite list query", () => {
  it("should_chain_cursors_from_offset_query_and_stop_without_next_cursor", async () => {
    const resource = createTestAdmin().resource(PRODUCTS);
    const list = vi
      .spyOn(resource, "list")
      .mockResolvedValueOnce(page(NEXT_CURSOR))
      .mockResolvedValueOnce(page());
    const query = createQuery({ page: { kind: "offset", page: 1, perPage: PER_PAGE } });
    const observer = new InfiniteQueryObserver(
      createQueryClient({ onUnauthorized: vi.fn() }),
      infiniteListQuery(resource, query),
    );

    await observer.refetch();
    const result = await observer.fetchNextPage();

    const pages = list.mock.calls.map(([sent]) => sent.page);
    expect(pages).toEqual([
      { kind: "cursor", first: PER_PAGE },
      { kind: "cursor", first: PER_PAGE, after: NEXT_CURSOR },
    ]);
    expect(result.hasNextPage).toBe(false);
  });
});

describe("related query", () => {
  it("should_invalidate_related_list_when_parent_record_is_invalidated", async () => {
    const parent = createTestAdmin().resource(CATEGORIES);
    vi.spyOn(parent, "related").mockResolvedValue(page());
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    const options = relatedQuery(parent, ID, RELATION, createQuery());
    await client.fetchQuery(options);

    await client.invalidateQueries({ queryKey: keys.record(CATEGORIES, ID) });

    expect(client.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  });
});

describe("record query", () => {
  it("should_abort_request_when_reader_unmounts", async () => {
    const aborted = vi.fn();
    const received = Promise.withResolvers<void>();
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/${PRODUCTS}/:id`, async ({ request }) => {
        request.signal.addEventListener("abort", aborted);
        received.resolve();
        await new Promise(() => undefined);
        return HttpResponse.json({ data: product(ID) });
      }),
    ]);
    const screen = await render(
      <QueryClientProvider client={createQueryClient({ onUnauthorized: vi.fn() })}>
        <Name resource={admin.resource(PRODUCTS)} />
      </QueryClientProvider>,
    );
    await received.promise;

    await screen.unmount();

    await expect.poll(() => aborted.mock.calls.length).toBe(1);
  });

  it("should_load_ten_relation_cells_with_one_request_when_batched", async () => {
    const request = vi.fn();
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/${CATEGORIES}`, ({ request: sent }) => {
        request();
        const ids = (new URL(sent.url).searchParams.get(ID_FILTER) ?? "").split(",");
        const data = ids.map((id) => ({ id: Number(id), name: `Category ${id}` }));
        return HttpResponse.json({ data, meta: { total: data.length } });
      }),
    ]);
    const resource = admin.resource(CATEGORIES);
    const ids = Array.from({ length: CELLS }, (_, index) => index + 1);

    const screen = await render(
      <QueryClientProvider client={createQueryClient({ onUnauthorized: vi.fn() })}>
        <ul>
          {ids.map((id) => (
            <Cell key={id} resource={resource} id={id} />
          ))}
        </ul>
      </QueryClientProvider>,
    );

    await expect.element(screen.getByText(`Category ${CELLS}`)).toBeVisible();
    expect(request).toHaveBeenCalledOnce();
  });

  it("should_fail_not_found_when_batched_record_is_missing", async () => {
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/${CATEGORIES}`, () =>
        HttpResponse.json({ data: [], meta: { total: 0 } }),
      ),
    ]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });

    const result = client.fetchQuery(
      recordQuery(admin.resource(CATEGORIES), ID, { batched: true }),
    );

    await expect(result).rejects.toMatchObject({ kind: "notFound" });
  });
});
