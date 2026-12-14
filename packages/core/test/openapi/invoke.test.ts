import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter, presets } from "../../src/openapi/index.js";
import type { RestAdapterOptions, RestQueryMapping } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeField, makeOperation, restConfig } from "../factories.js";
import type { OperationDef, OperationParam } from "../../src/model/index.js";

const BASE = "https://api.test";
const REFUND_PATH = "/api/orders/{order}/refund";
const REFUND_URL = `${BASE}/api/orders/A%2F1/refund`;
const ARCHIVE_PATH = "/api/products/archive";
const ARCHIVE_URL = `${BASE}/api/products/archive`;
const ORDER_ID = "A/1";
const HTTP_UNPROCESSABLE = 422;
const HTTP_NO_CONTENT = 204;

function adapterFor(routes: Record<string, Route>, opts: Partial<RestAdapterOptions> = {}) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: fake.fetch,
    ...opts,
  });
  return { adapter, requests: fake.requests };
}

async function catchError(promise: Promise<unknown>): Promise<AdminError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof AdminError) return e;
    throw e;
  }
  throw new Error("expected rejection");
}

const refund = makeOperation({
  id: "orders.refund",
  method: "post",
  path: REFUND_PATH,
  params: [{ name: "order", in: "path", required: true, field: makeField({ name: "order" }) }],
});
const archive = makeOperation({ method: "post", path: ARCHIVE_PATH });
const okRoute: Route = () => jsonResponse({ ok: true });

describe("invoke", () => {
  it("should_substitute_encoded_path_params_when_invoked", async () => {
    const { adapter, requests } = adapterFor({ [`POST ${REFUND_URL}`]: okRoute });

    await adapter.invoke(refund, { path: { order: ORDER_ID } });

    expect(requests.map((r) => r.url)).toEqual([REFUND_URL]);
  });

  it("should_stringify_numeric_path_params_when_given", async () => {
    const { adapter, requests } = adapterFor({ [`POST ${BASE}/api/orders/7/refund`]: okRoute });

    await adapter.invoke(refund, { path: { order: 7 } });

    expect(requests).toHaveLength(1);
  });

  it("should_throw_before_request_when_required_path_param_missing", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(refund, { path: { order: "" } }));

    expect(error.message).toBe("Missing path parameter: order");
    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_throw_when_path_param_absent_from_input", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(refund));

    expect(error.message).toBe("Missing path parameter: order");
    expect(requests).toHaveLength(0);
  });

  it("should_send_json_body_when_operation_has_body", async () => {
    const { adapter, requests } = adapterFor({ [`POST ${ARCHIVE_URL}`]: okRoute });

    await adapter.invoke(archive, { body: { ids: [1, 2] } });

    expect(requests[0]?.body).toBe(JSON.stringify({ ids: [1, 2] }));
    expect(requests[0]?.headers.get("Content-Type")).toBe("application/json");
  });

  it("should_throw_when_get_operation_has_body", async () => {
    const { adapter, requests } = adapterFor({});
    const op = makeOperation({ method: "get", path: ARCHIVE_PATH });

    const error = await catchError(adapter.invoke(op, { body: { a: 1 } }));

    expect(error.message).toBe("GET operations cannot have a body");
    expect(requests).toHaveLength(0);
  });

  it("should_throw_when_delete_operation_has_body", async () => {
    const { adapter } = adapterFor({});
    const op = makeOperation({ method: "delete", path: ARCHIVE_PATH });

    const error = await catchError(adapter.invoke(op, { body: { a: 1 } }));

    expect(error.message).toBe("DELETE operations cannot have a body");
  });

  it("should_serialize_query_values_when_given", async () => {
    const when = new Date("2026-01-02T03:04:05.000Z");
    const url = `${ARCHIVE_URL}?ids%5B%5D=1&ids%5B%5D=2&at=2026-01-02T03%3A04%3A05.000Z&all=true&n=0`;
    const { adapter, requests } = adapterFor({ [`GET ${url}`]: okRoute });
    const op = makeOperation({ method: "get", path: ARCHIVE_PATH });

    await adapter.invoke(op, {
      query: { ids: [1, 2], at: when, all: true, n: 0, skip: undefined, none: null },
    });

    expect(requests[0]?.url).toBe(url);
  });

  it("should_throw_when_query_value_is_plain_object", async () => {
    const { adapter, requests } = adapterFor({});
    const op = makeOperation({ method: "get", path: ARCHIVE_PATH });

    const error = await catchError(adapter.invoke(op, { query: { filter: { a: 1 } } }));

    expect(error.message).toBe("Query parameter filter must not be an object");
    expect(requests).toHaveLength(0);
  });

  it("should_throw_before_request_when_required_query_param_missing", async () => {
    const { adapter, requests } = adapterFor({});
    const op = makeOperation({
      method: "get",
      path: ARCHIVE_PATH,
      params: [{ name: "q", in: "query", required: true, field: makeField({ name: "q" }) }],
    });

    const error = await catchError(adapter.invoke(op, { query: { q: null } }));

    expect(error.message).toBe("Missing query parameter: q");
    expect(requests).toHaveLength(0);
  });

  it("should_merge_call_headers_after_defaults_when_given", async () => {
    const { adapter, requests } = adapterFor(
      { [`POST ${ARCHIVE_URL}`]: okRoute },
      { headers: () => ({ "X-Tenant": "default", "X-Keep": "yes" }) },
    );

    await adapter.invoke(archive, { headers: { "X-Tenant": "call" } });

    expect(requests[0]?.headers.get("X-Tenant")).toBe("call");
    expect(requests[0]?.headers.get("X-Keep")).toBe("yes");
  });

  it("should_return_parsed_json_when_response_ok", async () => {
    const { adapter } = adapterFor({ [`POST ${ARCHIVE_URL}`]: okRoute });

    const result = await adapter.invoke(archive);

    expect(result).toEqual({ ok: true });
  });

  it("should_return_undefined_when_empty_2xx", async () => {
    const { adapter } = adapterFor({
      [`POST ${ARCHIVE_URL}`]: () => new Response(null, { status: HTTP_NO_CONTENT }),
    });

    const result = await adapter.invoke(archive);

    expect(result).toBeUndefined();
  });

  it("should_map_422_to_validation_when_invoke_fails", async () => {
    const { adapter } = adapterFor({
      [`POST ${ARCHIVE_URL}`]: () =>
        jsonResponse({ message: "Bad", errors: { ids: ["required"] } }, HTTP_UNPROCESSABLE),
    });

    const error = await catchError(adapter.invoke(archive));

    expect(error.kind).toBe("validation");
  });

  it("should_abort_when_signal_aborted", async () => {
    const { adapter, requests } = adapterFor({});
    const controller = new AbortController();
    controller.abort();

    const error = await catchError(adapter.invoke(archive, {}, { signal: controller.signal }));

    expect(error.kind).toBe("network");
    expect(requests).toHaveLength(0);
  });

  it.each([".", ".."])("should_throw_when_path_value_is_dot_segment_%s", async (value) => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(refund, { path: { order: value } }));

    expect(error.message).toBe("Invalid path parameter: order");
    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_encode_query_and_fragment_chars_when_in_path_value", async () => {
    const url = `${BASE}/api/orders/a%3Fb%23c/refund`;
    const { adapter, requests } = adapterFor({ [`POST ${url}`]: okRoute });

    await adapter.invoke(refund, { path: { order: "a?b#c" } });

    expect(requests[0]?.url).toBe(url);
  });

  it("should_substitute_template_param_when_it_is_not_declared", async () => {
    const op = makeOperation({ method: "post", path: "/api/shops/{shop}/close", params: [] });
    const url = `${BASE}/api/shops/s1/close`;
    const { adapter, requests } = adapterFor({ [`POST ${url}`]: okRoute });

    await adapter.invoke(op, { path: { shop: "s1" } });

    expect(requests[0]?.url).toBe(url);
  });

  it("should_ignore_extra_path_keys_when_template_does_not_use_them", async () => {
    const { adapter, requests } = adapterFor({ [`POST ${REFUND_URL}`]: okRoute });

    await adapter.invoke(refund, { path: { order: ORDER_ID, unused: "x" } });

    expect(requests[0]?.url).toBe(REFUND_URL);
  });

  it.each([
    ["null", [1, null]],
    ["undefined", [undefined, 1]],
  ])("should_throw_when_query_array_contains_%s", async (_label, value) => {
    const { adapter, requests } = adapterFor({});
    const op = makeOperation({ method: "get", path: ARCHIVE_PATH });

    const error = await catchError(adapter.invoke(op, { query: { ids: value } }));

    expect(error.message).toBe("Query parameter ids must not contain null or undefined");
    expect(requests).toHaveLength(0);
  });

  it.each([
    ["map", new Map()],
    ["class instance", new (class Thing {})()],
    ["function", () => 1],
    ["symbol", Symbol("s")],
  ])("should_throw_when_query_value_is_%s", async (_label, value) => {
    const { adapter } = adapterFor({});
    const op = makeOperation({ method: "get", path: ARCHIVE_PATH });

    const error = await catchError(adapter.invoke(op, { query: { v: value } }));

    expect(error.message).toBe("Query parameter v must not be an object");
  });
});

describe("invoke query styles", () => {
  const IDS = [1, 2];

  function queryOp(param: Partial<OperationParam> & { name: string }) {
    return makeOperation({
      method: "get",
      path: ARCHIVE_PATH,
      params: [{ in: "query", required: false, field: makeField({ name: param.name }), ...param }],
    });
  }

  function mappingWith(arrayParams: RestQueryMapping["filter"]["arrayParams"]): RestQueryMapping {
    return {
      ...presets.generic,
      filter: { ...presets.generic.filter, arraySeparator: "|", arrayParams },
    };
  }

  async function urlFor(
    op: OperationDef,
    query: Record<string, unknown>,
    mapping: RestAdapterOptions["mapping"] = "laravel",
  ): Promise<string> {
    const requests: string[] = [];
    const adapter = createRestAdapter(restConfig(), {
      mapping,
      fetch: async (input) => {
        requests.push(new Request(input).url);
        return jsonResponse({ ok: true });
      },
    });
    await adapter.invoke(op, { query });
    return requests[0] ?? "";
  }

  it("should_repeat_name_when_form_style_explodes_by_default", async () => {
    const url = await urlFor(queryOp({ name: "ids" }), { ids: IDS }, "generic");

    expect(url).toBe(`${ARCHIVE_URL}?ids=1&ids=2`);
  });

  it("should_bracket_name_when_the_mapping_brackets_array_params", async () => {
    const url = await urlFor(queryOp({ name: "ids" }), { ids: IDS }, mappingWith("brackets"));

    expect(url).toBe(`${ARCHIVE_URL}?ids%5B%5D=1&ids%5B%5D=2`);
  });

  it("should_bracket_an_undeclared_param_when_the_mapping_brackets_array_params", async () => {
    const op = makeOperation({ method: "get", path: ARCHIVE_PATH });

    expect(await urlFor(op, { ids: IDS })).toBe(`${ARCHIVE_URL}?ids%5B%5D=1&ids%5B%5D=2`);
  });

  it("should_repeat_name_when_the_mapping_repeats_array_params", async () => {
    const url = await urlFor(queryOp({ name: "ids" }), { ids: IDS }, mappingWith("repeat"));

    expect(url).toBe(`${ARCHIVE_URL}?ids=1&ids=2`);
  });

  it("should_join_with_the_mapping_separator_when_the_mapping_joins_array_params", async () => {
    const url = await urlFor(queryOp({ name: "ids" }), { ids: IDS }, mappingWith("join"));

    expect(url).toBe(`${ARCHIVE_URL}?ids=1%7C2`);
  });

  it("should_keep_the_declared_style_when_the_mapping_brackets_array_params", async () => {
    const op = queryOp({ name: "ids", explode: false });

    expect(await urlFor(op, { ids: IDS })).toBe(`${ARCHIVE_URL}?ids=1,2`);
  });

  it("should_keep_scalars_unbracketed_when_the_mapping_brackets_array_params", async () => {
    expect(await urlFor(queryOp({ name: "ids" }), { ids: 1 })).toBe(`${ARCHIVE_URL}?ids=1`);
  });

  it("should_throw_when_a_bracketed_array_holds_null", async () => {
    const error = await catchError(urlFor(queryOp({ name: "ids" }), { ids: [1, null] }));

    expect(error.message).toBe("Query parameter ids must not contain null or undefined");
  });

  it("should_join_with_commas_when_form_style_does_not_explode", async () => {
    const op = queryOp({ name: "ids", style: "form", explode: false });

    expect(await urlFor(op, { ids: IDS })).toBe(`${ARCHIVE_URL}?ids=1,2`);
  });

  it("should_join_with_encoded_spaces_when_space_delimited", async () => {
    const op = queryOp({ name: "ids", style: "spaceDelimited" });

    expect(await urlFor(op, { ids: IDS })).toBe(`${ARCHIVE_URL}?ids=1%202`);
  });

  it("should_join_with_pipes_when_pipe_delimited", async () => {
    const op = queryOp({ name: "ids", style: "pipeDelimited" });

    expect(await urlFor(op, { ids: IDS })).toBe(`${ARCHIVE_URL}?ids=1|2`);
  });

  it("should_encode_delimiter_inside_item_when_joining", async () => {
    const op = queryOp({ name: "tags", style: "form", explode: false });

    expect(await urlFor(op, { tags: ["a,b", "c"] })).toBe(`${ARCHIVE_URL}?tags=a%2Cb,c`);
  });

  it.each([
    ["form with explode", { style: "form", explode: true }],
    ["form without explode", { style: "form", explode: false }],
    ["space delimited", { style: "spaceDelimited" }],
    ["pipe delimited", { style: "pipeDelimited" }],
  ] as const)("should_omit_empty_array_when_style_is_%s", async (_label, style) => {
    const op = queryOp({ name: "ids", ...style });

    expect(await urlFor(op, { ids: [], n: 1 })).toBe(`${ARCHIVE_URL}?n=1`);
  });

  it("should_throw_missing_param_when_required_query_param_is_empty_array", async () => {
    const op = queryOp({ name: "ids", required: true });

    const error = await catchError(urlFor(op, { ids: [] }));

    expect(error.message).toBe("Missing query parameter: ids");
  });

  it("should_bracket_keys_when_deep_object_style", async () => {
    const op = queryOp({ name: "filter", style: "deepObject" });

    const url = await urlFor(op, { filter: { status: "active", qty: 2 } });

    expect(url).toBe(`${ARCHIVE_URL}?filter%5Bstatus%5D=active&filter%5Bqty%5D=2`);
  });

  it("should_throw_when_deep_object_value_is_nested", async () => {
    const op = queryOp({ name: "filter", style: "deepObject" });

    const error = await catchError(urlFor(op, { filter: { range: { min: 1 } } }));

    expect(error.message).toBe("Query parameter filter must not be an object");
  });

  it("should_use_spec_name_verbatim_when_name_has_brackets", async () => {
    const op = queryOp({ name: "ids[]" });

    expect(await urlFor(op, { "ids[]": IDS })).toBe(`${ARCHIVE_URL}?ids%5B%5D=1&ids%5B%5D=2`);
  });

  it("should_throw_admin_error_when_query_date_is_invalid", async () => {
    const op = queryOp({ name: "at" });

    const error = await catchError(urlFor(op, { at: new Date(Number.NaN) }));

    expect(error.message).toBe("Query parameter at must be a valid date");
  });
});

describe("invoke header params", () => {
  const tenantOp = makeOperation({
    method: "post",
    path: ARCHIVE_PATH,
    params: [
      { name: "X-Tenant", in: "header", required: true, field: makeField({ name: "X-Tenant" }) },
    ],
  });

  it("should_throw_before_request_when_required_header_param_missing", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(tenantOp, { headers: {} }));

    expect(error.message).toBe("Missing header parameter: X-Tenant");
    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_send_request_when_required_header_given_in_other_case", async () => {
    const { adapter, requests } = adapterFor({ [`POST ${ARCHIVE_URL}`]: okRoute });

    await adapter.invoke(tenantOp, { headers: { "x-tenant": "acme" } });

    expect(requests[0]?.headers.get("X-Tenant")).toBe("acme");
  });
});

describe("invoke body encoding", () => {
  const JSON_API_TYPE = "application/vnd.api+json";
  const MULTIPART_TYPE = "multipart/form-data";
  const URLENCODED_TYPE = "application/x-www-form-urlencoded";
  const OCTET_STREAM_TYPE = "application/octet-stream";
  const photo = new File(["png"], "photo.png", { type: "image/png" });

  function bodyOp(contentTypes: string[]) {
    return makeOperation({
      method: "post",
      path: ARCHIVE_PATH,
      body: { contentTypes, fields: [], fieldsByContentType: {}, required: true },
    });
  }

  function capture(): { route: Route; seen: { contentType: string | null; text: string }[] } {
    const seen: { contentType: string | null; text: string }[] = [];
    const route: Route = async (req) => {
      seen.push({ contentType: req.headers.get("Content-Type"), text: await req.text() });
      return jsonResponse({ ok: true });
    };
    return { route, seen };
  }

  it("should_send_json_when_json_type_declared_and_no_binary", async () => {
    const { route, seen } = capture();
    const { adapter } = adapterFor({ [`POST ${ARCHIVE_URL}`]: route });

    await adapter.invoke(bodyOp([MULTIPART_TYPE, JSON_API_TYPE]), { body: { name: "Desk" } });

    expect(seen[0]).toEqual({ contentType: "application/json", text: '{"name":"Desk"}' });
  });

  it("should_send_form_data_when_binary_present_and_json_declared", async () => {
    const { route, seen } = capture();
    const { adapter } = adapterFor({ [`POST ${ARCHIVE_URL}`]: route });

    await adapter.invoke(bodyOp(["application/json"]), { body: { photo } });

    expect(seen[0]?.contentType).toContain(MULTIPART_TYPE);
  });

  it("should_send_form_data_when_only_multipart_declared", async () => {
    const { route, seen } = capture();
    const { adapter } = adapterFor({ [`POST ${ARCHIVE_URL}`]: route });

    await adapter.invoke(bodyOp([MULTIPART_TYPE]), { body: { name: "Desk" } });

    expect(seen[0]?.contentType).toContain(MULTIPART_TYPE);
    expect(seen[0]?.text).toContain('name="name"');
  });

  it("should_send_url_encoded_body_when_only_urlencoded_declared", async () => {
    const { route, seen } = capture();
    const { adapter } = adapterFor(
      { [`POST ${ARCHIVE_URL}`]: route },
      { headers: () => ({ "Content-Type": "application/json" }) },
    );

    await adapter.invoke(bodyOp([URLENCODED_TYPE]), {
      body: { name: "Desk", tags: ["a"], meta: { on: true } },
    });

    expect(seen[0]?.contentType).toContain(URLENCODED_TYPE);
    expect(seen[0]?.text).toBe("name=Desk&tags%5B0%5D=a&meta%5Bon%5D=1");
  });

  it("should_throw_before_request_when_urlencoded_body_has_file", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(bodyOp([URLENCODED_TYPE]), { body: { photo } }));

    expect(error.message).toBe("URL-encoded bodies cannot contain files: photo");
    expect(requests).toHaveLength(0);
  });

  it("should_send_blob_raw_when_only_octet_stream_declared", async () => {
    const { route, seen } = capture();
    const { adapter } = adapterFor({ [`POST ${ARCHIVE_URL}`]: route });

    await adapter.invoke(bodyOp([OCTET_STREAM_TYPE]), { body: new Blob(["raw-bytes"]) });

    expect(seen[0]).toEqual({ contentType: OCTET_STREAM_TYPE, text: "raw-bytes" });
  });

  it("should_throw_before_request_when_octet_stream_body_is_not_blob", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(
      adapter.invoke(bodyOp([OCTET_STREAM_TYPE]), { body: { name: "Desk" } }),
    );

    expect(error.kind).toBe("server");
    expect(error.message).toBe("This operation expects a binary body");
    expect(requests).toHaveLength(0);
  });

  it("should_send_json_array_when_body_is_array", async () => {
    const { route, seen } = capture();
    const { adapter } = adapterFor({ [`POST ${ARCHIVE_URL}`]: route });

    await adapter.invoke(archive, { body: [1, 2] });

    expect(seen[0]?.text).toBe("[1,2]");
  });

  it.each([
    ["multipart", MULTIPART_TYPE],
    ["urlencoded", URLENCODED_TYPE],
  ])("should_throw_before_request_when_%s_body_is_not_a_record", async (_label, type) => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(bodyOp([type]), { body: [1, 2] }));

    expect(error.message).toBe("Form bodies must be an object");
    expect(requests).toHaveLength(0);
  });
});
