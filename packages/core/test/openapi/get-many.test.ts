import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeField, makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PRODUCTS = `${BASE}/api/products`;
const MISSING_ID = 999;
const MAX_IDS_PER_REQUEST = 100;
const FANOUT_CONCURRENCY = 6;
const FANOUT_IDS = 20;
const FAILING_ID = 1;
const CHUNKED_IDS = 7 * MAX_IDS_PER_REQUEST + 1;
const SEPARATED_ID = "a,b";
const products = makeResource({ path: "/api/products" });

const withoutInFilter: RestQueryMapping = {
  ...presets.laravel,
  filter: { ...presets.laravel.filter, ops: { eq: "" } },
};

const cursorMapping: RestQueryMapping = {
  ...presets.laravel,
  page: { kind: "cursor", afterParam: "after", firstParam: "first" },
  response: { itemsPath: "data", nextCursorPath: "meta.next_cursor" },
};

function filterUrl(ids: readonly (string | number)[]): string {
  const params = new URLSearchParams({
    "filter[id]": ids.join(","),
    page: "1",
    per_page: String(ids.length),
  });
  return `${PRODUCTS}?${params.toString()}`;
}

function sequence(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

function rowsFor(url: URL): { id: number }[] {
  const ids = url.searchParams.get("filter[id]") ?? "";
  return ids.split(",").map((id) => ({ id: Number(id) }));
}

function nextMacrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function memberId(url: URL): number {
  return Number(url.pathname.split("/").pop());
}

function instrumentedFetch(respond: (url: URL) => Response, immediateId?: number) {
  const state = { inFlight: 0, peak: 0, started: 0 };
  const impl = async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
    const url = new URL(String(input));
    state.started += 1;
    state.inFlight += 1;
    state.peak = Math.max(state.peak, state.inFlight);
    if (memberId(url) !== immediateId) await nextMacrotask();
    state.inFlight -= 1;
    return respond(url);
  };
  return { fetch: impl as typeof fetch, state };
}

describe("getMany with an in filter", () => {
  it("should_return_records_in_request_order_when_ids_repeat_and_mix_types", async () => {
    const url = filterUrl([3, "1", MISSING_ID]);
    const fake = fakeFetch({
      [`GET ${url}`]: () => jsonResponse({ data: [{ id: "1" }, { id: 3 }] }),
    });
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.getMany(products, [3, "1", 3, "3", MISSING_ID]);

    expect(result).toEqual({ records: [{ id: 3 }, { id: "1" }], missing: [MISSING_ID] });
    expect(fake.requests.map((r) => r.url)).toEqual([url]);
  });

  it("should_split_requests_when_ids_exceed_the_per_request_limit", async () => {
    const ids = sequence(MAX_IDS_PER_REQUEST + 1);
    const firstChunk = filterUrl(ids.slice(0, MAX_IDS_PER_REQUEST));
    const secondChunk = filterUrl(ids.slice(MAX_IDS_PER_REQUEST));
    const fake = fakeFetch({
      [`GET ${firstChunk}`]: (req) => jsonResponse({ data: rowsFor(new URL(req.url)) }),
      [`GET ${secondChunk}`]: (req) => jsonResponse({ data: rowsFor(new URL(req.url)) }),
    });
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.getMany(products, ids);

    expect(fake.requests.map((r) => r.url).sort()).toEqual([firstChunk, secondChunk].sort());
    expect(result.records.map((r) => r["id"])).toEqual(ids);
    expect(result.missing).toEqual([]);
  });

  it("should_resolve_empty_result_without_requests_when_ids_are_empty", async () => {
    const fake = fakeFetch({});
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.getMany(products, []);

    expect(result).toEqual({ records: [], missing: [] });
    expect(fake.requests).toEqual([]);
  });

  it("should_request_first_cursor_page_when_mapping_pages_by_cursor", async () => {
    const params = new URLSearchParams({ "filter[id]": "2,5", first: "2" });
    const url = `${PRODUCTS}?${params.toString()}`;
    const fake = fakeFetch({ [`GET ${url}`]: () => jsonResponse({ data: [{ id: 5 }] }) });
    const adapter = createRestAdapter(restConfig(), { mapping: cursorMapping, fetch: fake.fetch });

    const result = await adapter.getMany(products, [2, 5]);

    expect(result).toEqual({ records: [{ id: 5 }], missing: [2] });
  });

  it("should_reject_without_requests_when_an_id_is_empty", async () => {
    const fake = fakeFetch({});
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const error = await adapter.getMany(products, [1, ""]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AdminError);
    expect(error).toMatchObject({ kind: "server" });
    expect(fake.requests).toEqual([]);
  });
});

describe("getMany with partial support for an in filter", () => {
  it("should_fetch_unmatched_ids_one_by_one_when_total_exceeds_returned_rows", async () => {
    const fake = fakeFetch({
      [`GET ${filterUrl([1, 2, 3])}`]: () =>
        jsonResponse({ data: [{ id: 1 }], meta: { total: 3 } }),
      [`GET ${PRODUCTS}/2`]: () => jsonResponse({ id: 2 }),
      [`GET ${PRODUCTS}/3`]: () => jsonResponse({ message: "Not found" }, 404),
    });
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.getMany(products, [1, 2, 3]);

    expect(result).toEqual({ records: [{ id: 1 }, { id: 2 }], missing: [3] });
  });

  it("should_fetch_unmatched_ids_one_by_one_when_response_has_a_next_cursor", async () => {
    const params = new URLSearchParams({ "filter[id]": "1,2", first: "2" });
    const fake = fakeFetch({
      [`GET ${PRODUCTS}?${params.toString()}`]: () =>
        jsonResponse({ data: [{ id: 2 }], meta: { next_cursor: "next" } }),
      [`GET ${PRODUCTS}/1`]: () => jsonResponse({ id: 1 }),
    });
    const adapter = createRestAdapter(restConfig(), { mapping: cursorMapping, fetch: fake.fetch });

    const result = await adapter.getMany(products, [1, 2]);

    expect(result).toEqual({ records: [{ id: 1 }, { id: 2 }], missing: [] });
  });

  it("should_report_unmatched_ids_missing_without_more_requests_when_page_is_complete", async () => {
    const fake = fakeFetch({
      [`GET ${filterUrl([1, 2])}`]: () => jsonResponse({ data: [{ id: 1 }], meta: { total: 1 } }),
    });
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.getMany(products, [1, 2]);

    expect(result).toEqual({ records: [{ id: 1 }], missing: [2] });
    expect(fake.requests).toHaveLength(1);
  });

  it("should_fetch_ids_containing_the_separator_one_by_one_when_filtering", async () => {
    const fake = fakeFetch({
      [`GET ${filterUrl([1])}`]: () => jsonResponse({ data: [{ id: 1 }] }),
      [`GET ${PRODUCTS}/${encodeURIComponent(SEPARATED_ID)}`]: () =>
        jsonResponse({ id: SEPARATED_ID }),
    });
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.getMany(products, [SEPARATED_ID, 1]);

    expect(result).toEqual({ records: [{ id: SEPARATED_ID }, { id: 1 }], missing: [] });
    expect(fake.requests).toHaveLength(2);
  });

  it("should_never_exceed_the_concurrency_limit_when_filtering_many_chunks", async () => {
    const instrumented = instrumentedFetch((url) => jsonResponse({ data: rowsFor(url) }));
    const adapter = createRestAdapter(restConfig(), {
      mapping: "laravel",
      fetch: instrumented.fetch,
    });

    const result = await adapter.getMany(products, sequence(CHUNKED_IDS));

    expect(instrumented.state.peak).toBe(FANOUT_CONCURRENCY);
    expect(instrumented.state.started).toBe(Math.ceil(CHUNKED_IDS / MAX_IDS_PER_REQUEST));
    expect(result.records).toHaveLength(CHUNKED_IDS);
  });
});

describe("getMany by fanout", () => {
  it("should_report_not_found_ids_as_missing_when_fetching_one_by_one", async () => {
    const fake = fakeFetch({
      [`GET ${PRODUCTS}/4`]: () => jsonResponse({ data: { id: 4 } }),
      [`GET ${PRODUCTS}/2`]: () => jsonResponse({ message: "Not found" }, 404),
      [`GET ${PRODUCTS}/9`]: () => jsonResponse({ id: 9 }),
    });
    const adapter = createRestAdapter(restConfig(), {
      mapping: withoutInFilter,
      fetch: fake.fetch,
    });

    const result = await adapter.getMany(products, [4, 2, "4", 9]);

    expect(result).toEqual({ records: [{ id: 4 }, { id: 9 }], missing: [2] });
    expect(fake.requests).toHaveLength(3);
  });

  it("should_never_exceed_the_concurrency_limit_when_fetching_many_ids", async () => {
    const instrumented = instrumentedFetch((url) => jsonResponse({ id: memberId(url) }));
    const adapter = createRestAdapter(restConfig(), {
      mapping: withoutInFilter,
      fetch: instrumented.fetch,
    });

    const result = await adapter.getMany(products, sequence(FANOUT_IDS));

    expect(instrumented.state.peak).toBe(FANOUT_CONCURRENCY);
    expect(result.records).toHaveLength(FANOUT_IDS);
  });

  it("should_reject_after_in_flight_requests_settle_when_a_request_fails", async () => {
    const instrumented = instrumentedFetch(
      (url) =>
        memberId(url) === FAILING_ID
          ? jsonResponse({ message: "Boom" }, 500)
          : jsonResponse({ id: memberId(url) }),
      FAILING_ID,
    );
    const adapter = createRestAdapter(restConfig(), {
      mapping: withoutInFilter,
      fetch: instrumented.fetch,
    });

    const error = await adapter.getMany(products, sequence(FANOUT_IDS)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AdminError);
    expect(error).toMatchObject({ kind: "server", status: 500 });
    expect(instrumented.state.inFlight).toBe(0);
    expect(instrumented.state.started).toBe(FANOUT_CONCURRENCY);
  });
});

describe("getMany with declared id filters", () => {
  const idOnlyEq = makeField({ name: "id", type: "integer", readOnly: true, filterOps: ["eq"] });

  it("should_read_each_record_when_the_id_field_declares_no_in_filter", async () => {
    const declared = makeResource({ path: "/api/products", fields: [idOnlyEq] });
    const fake = fakeFetch({
      [`GET ${PRODUCTS}/3`]: () => jsonResponse({ data: { id: 3 } }),
      [`GET ${PRODUCTS}/5`]: () => jsonResponse({ data: { id: 5 } }),
    });
    const adapter = createRestAdapter(restConfig({ resources: [declared] }), {
      mapping: "laravel",
      fetch: fake.fetch,
    });

    const result = await adapter.getMany(declared, [3, 5]);

    expect(result).toEqual({ records: [{ id: 3 }, { id: 5 }], missing: [] });
    expect(fake.requests.map((r) => r.url).sort()).toEqual([`${PRODUCTS}/3`, `${PRODUCTS}/5`]);
    expect(adapter.capabilities(declared).getMany).toBe("fanout");
  });

  it("should_filter_by_id_when_a_whole_list_has_only_client_side_filters", async () => {
    const whole = makeResource({
      path: "/api/products",
      fields: [idOnlyEq],
      listing: { paginated: false },
    });
    const url = `${PRODUCTS}?${new URLSearchParams({ "filter[id]": "3,5" }).toString()}`;
    const fake = fakeFetch({
      [`GET ${url}`]: () => jsonResponse({ data: [{ id: 3 }, { id: 5 }] }),
    });
    const adapter = createRestAdapter(restConfig({ resources: [whole] }), {
      mapping: "laravel",
      fetch: fake.fetch,
    });

    const result = await adapter.getMany(whole, [3, 5]);

    expect(result).toEqual({ records: [{ id: 3 }, { id: 5 }], missing: [] });
    expect(fake.requests.map((r) => r.url)).toEqual([url]);
  });
});
