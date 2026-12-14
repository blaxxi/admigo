import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createQuery } from "../../src/query/create.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PRODUCTS = `${BASE}/api/products`;
const PRODUCT_URL = `${PRODUCTS}/7`;
const LOCALE = "de-CH";
const META_PAGE = 2;
const products = makeResource({ path: "/api/products" });
const LARAVEL_OPS = ["eq", "in", "hasAny"];
const GENERIC_OPS = ["eq", "neq", "lt", "lte", "gt", "gte", "in", "contains"];

function adapterFor(routes: Record<string, Route>, mapping: RestQueryMapping = presets.laravel) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), { mapping, fetch: fake.fetch });
  return { adapter, requests: fake.requests };
}

function productRoute(): Record<string, Route> {
  return { [`GET ${PRODUCT_URL}?include=category%2Ctags`]: () => jsonResponse({ id: 7 }) };
}

describe("request meta", () => {
  it("should_append_extra_query_when_meta_query_given", async () => {
    const { adapter, requests } = adapterFor(productRoute());

    await adapter.get(products, 7, { meta: { query: { include: ["category", "tags"] } } });

    expect(requests[0]?.url).toBe(`${PRODUCT_URL}?include=category%2Ctags`);
  });

  it("should_append_meta_query_after_mapped_params_when_listing", async () => {
    const url = `${PRODUCTS}?page=1&per_page=25&include=category`;
    const { adapter, requests } = adapterFor({
      [`GET ${url}`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });

    await adapter.list(products, createQuery(), { meta: { query: { include: "category" } } });

    expect(requests[0]?.url).toBe(url);
  });

  it("should_replace_mapped_params_when_meta_query_uses_the_same_name", async () => {
    const url = `${PRODUCTS}?filter%5Bstatus%5D=active&per_page=25&page=2`;
    const { adapter, requests } = adapterFor({
      [`GET ${url}`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });
    const query = createQuery({ filters: [{ field: "status", op: "eq", value: "active" }] });

    await adapter.list(products, query, { meta: { query: { page: META_PAGE } } });

    expect(requests[0]?.url).toBe(url);
  });

  it("should_skip_absent_values_when_meta_query_has_them", async () => {
    const { adapter, requests } = adapterFor({
      [`GET ${PRODUCT_URL}`]: () => jsonResponse({ id: 7 }),
    });

    await adapter.get(products, 7, { meta: { query: { include: undefined, tags: [] } } });

    expect(requests[0]?.url).toBe(PRODUCT_URL);
  });

  it("should_send_meta_headers_last_when_they_collide_with_configured_ones", async () => {
    const fake = fakeFetch({ [`GET ${PRODUCT_URL}`]: () => jsonResponse({ id: 7 }) });
    const adapter = createRestAdapter(restConfig(), {
      mapping: "laravel",
      fetch: fake.fetch,
      headers: () => ({ "X-Tenant": "configured" }),
    });

    await adapter.get(products, 7, { meta: { headers: { "X-Tenant": "meta" } } });

    expect(fake.requests[0]?.headers.get("X-Tenant")).toBe("meta");
  });

  it("should_send_accept_language_when_meta_locale_given", async () => {
    const { adapter, requests } = adapterFor({
      [`GET ${PRODUCT_URL}`]: () => jsonResponse({ id: 7 }),
    });

    await adapter.get(products, 7, { meta: { locale: LOCALE } });

    expect(requests[0]?.headers.get("Accept-Language")).toBe(LOCALE);
  });

  it("should_keep_caller_accept_language_when_meta_headers_set_it", async () => {
    const { adapter, requests } = adapterFor({
      [`GET ${PRODUCT_URL}`]: () => jsonResponse({ id: 7 }),
    });

    await adapter.get(products, 7, {
      meta: { locale: LOCALE, headers: { "accept-language": "fr" } },
    });

    expect(requests[0]?.headers.get("Accept-Language")).toBe("fr");
  });

  it("should_ignore_unknown_meta_keys_when_present", async () => {
    const { adapter, requests } = adapterFor({
      [`GET ${PRODUCT_URL}`]: () => jsonResponse({ id: 7 }),
    });

    await adapter.get(products, 7, { meta: { audit: { by: "ui" } }, previousData: { id: 7 } });

    expect(requests[0]?.url).toBe(PRODUCT_URL);
  });

  it("should_reject_when_meta_headers_are_not_strings", async () => {
    const { adapter } = adapterFor({});

    const act = adapter.get(products, 7, { meta: { headers: { "X-Id": 7 } } });

    await expect(act).rejects.toBeInstanceOf(AdminError);
  });

  it("should_reject_when_meta_query_value_is_an_object", async () => {
    const { adapter } = adapterFor({});

    const act = adapter.get(products, 7, { meta: { query: { include: { a: 1 } } } });

    await expect(act).rejects.toThrow(/include/);
  });
});

describe("capabilities", () => {
  const expected = {
    laravel: {
      getMany: "filterIn",
      bulk: "fanout",
      selectAllMatching: false,
      search: true,
      cursor: false,
      total: true,
      validateOnly: false,
      filterOps: LARAVEL_OPS,
    },
    generic: {
      getMany: "filterIn",
      bulk: "fanout",
      selectAllMatching: false,
      search: true,
      cursor: false,
      total: true,
      validateOnly: false,
      filterOps: GENERIC_OPS,
    },
  } as const;

  it.each(Object.entries(expected))(
    "should_describe_%s_preset_when_capabilities_asked",
    (name, caps) => {
      const mapping = presets[name as keyof typeof presets];
      const { adapter } = adapterFor({}, mapping);

      expect(adapter.capabilities(products)).toEqual(caps);
    },
  );

  it("should_report_eq_in_and_has_any_when_mapping_is_laravel", () => {
    const { adapter } = adapterFor({}, presets.laravel);

    expect(adapter.capabilities(products).filterOps).toEqual(LARAVEL_OPS);
  });

  it("should_report_all_generic_ops_when_mapping_is_generic", () => {
    const { adapter } = adapterFor({}, presets.generic);

    expect(adapter.capabilities(products).filterOps).toEqual(GENERIC_OPS);
  });

  it("should_report_ops_in_filter_op_order_when_mapping_lists_them_out_of_order", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      filter: { ...presets.generic.filter, ops: { isNull: "_null", contains: "_like", eq: "" } },
    };
    const { adapter } = adapterFor({}, mapping);

    expect(adapter.capabilities(products).filterOps).toEqual(["eq", "contains", "isNull"]);
  });

  it("should_report_fanout_cursor_without_total_when_mapping_lacks_in_and_total", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      filter: { ...presets.generic.filter, ops: { eq: "" } },
      page: { kind: "cursor", afterParam: "after", firstParam: "first" },
      response: { itemsPath: "data", nextCursorPath: "next" },
    };
    const { adapter } = adapterFor({}, mapping);

    expect(adapter.capabilities(products)).toMatchObject({
      getMany: "fanout",
      cursor: true,
      total: false,
    });
  });

  it("should_encode_in_filter_as_comma_list_when_laravel_preset_used", async () => {
    const url = `${PRODUCTS}?filter%5Bid%5D=1%2C2%2C3&page=1&per_page=25`;
    const { adapter, requests } = adapterFor({
      [`GET ${url}`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });
    const query = createQuery({ filters: [{ field: "id", op: "in", value: [1, 2, 3] }] });

    await adapter.list(products, query);

    expect(requests[0]?.url).toBe(url);
  });
});
