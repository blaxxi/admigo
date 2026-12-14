import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createQuery } from "../../src/query/create.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { defineConfig } from "../../src/config/define.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import { toAdminError } from "../../src/openapi/errors.js";
import type { RestAdapterOptions } from "../../src/openapi/index.js";
import type { DataAdapter } from "../../src/adapter/index.js";
import { fakeFetch, jsonResponse } from "./../fake-fetch.js";
import type { Route } from "./../fake-fetch.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";
import lumenSpec from "../fixtures/lumen.openapi.json" with { type: "json" };

const BASE = "https://api.test";
const PRODUCTS = `${BASE}/api/products`;
const products = makeResource({ path: "/api/products" });

function adapterFor(routes: Record<string, Route>, opts: Partial<RestAdapterOptions> = {}) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: fake.fetch,
    ...opts,
  });
  return { adapter, requests: fake.requests };
}

function cyclic(): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  data["self"] = data;
  return data;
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

describe("createRestAdapter", () => {
  it("should_call_list_url_with_mapped_params_when_list_called", async () => {
    const url = `${PRODUCTS}?filter%5Bstatus%5D=active&page=1&per_page=25`;
    const { adapter, requests } = adapterFor({
      [`GET ${url}`]: () => jsonResponse({ data: [{ id: 1 }], meta: { total: 1 } }),
    });
    const query = createQuery({ filters: [{ field: "status", op: "eq", value: "active" }] });

    const result = await adapter.list(products, query);

    expect(requests[0]?.url).toBe(url);
    expect(requests[0]?.method).toBe("GET");
    expect(result).toEqual({ items: [{ id: 1 }], total: 1 });
  });

  it("should_return_empty_items_when_list_is_empty", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}?page=1&per_page=25`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });

    const result = await adapter.list(products, createQuery());

    expect(result.items).toEqual([]);
  });

  it("should_encode_id_when_get_called_with_string_id", async () => {
    const { adapter, requests } = adapterFor({
      [`GET ${PRODUCTS}/a%2Fb`]: () => jsonResponse({ id: "a/b" }),
    });

    const item = await adapter.get(products, "a/b");

    expect(requests[0]?.url).toBe(`${PRODUCTS}/a%2Fb`);
    expect(item).toEqual({ id: "a/b" });
  });

  it("should_reject_without_a_request_when_a_record_id_is_a_dot_segment", async () => {
    const { adapter, requests } = adapterFor({});

    for (const id of [".", ".."]) {
      await expect(adapter.get(products, id)).rejects.toMatchObject({
        kind: "server",
        delivery: "notSent",
      });
      await expect(adapter.delete(products, id)).rejects.toMatchObject({ delivery: "notSent" });
      await expect(adapter.update(products, id, { title: "x" })).rejects.toMatchObject({
        delivery: "notSent",
      });
    }
    expect(requests).toEqual([]);
  });

  it("should_unwrap_data_when_get_response_wrapped", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/7`]: () => jsonResponse({ data: { id: 7 } }),
    });

    expect(await adapter.get(products, 7)).toEqual({ id: 7 });
  });

  it("should_not_unwrap_data_when_resource_has_data_field_and_other_keys", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/7`]: () => jsonResponse({ id: 7, data: { x: 1 } }),
    });

    expect(await adapter.get(products, 7)).toEqual({ id: 7, data: { x: 1 } });
  });

  it("should_send_json_body_when_create_called", async () => {
    const input = { title: "Lamp" };
    const { adapter, requests } = adapterFor({
      [`POST ${PRODUCTS}`]: () => jsonResponse({ data: { id: 3, title: "Lamp" } }, 201),
    });

    const created = await adapter.create(products, input);

    expect(requests[0]?.method).toBe("POST");
    expect(JSON.parse(requests[0]?.body ?? "")).toEqual(input);
    expect(requests[0]?.headers.get("Content-Type")).toBe("application/json");
    expect(created).toEqual({ id: 3, title: "Lamp" });
  });

  it("should_use_put_when_update_called", async () => {
    const { adapter, requests } = adapterFor({
      [`PUT ${PRODUCTS}/5`]: () => jsonResponse({ id: 5, title: "New" }),
    });

    await adapter.update(products, 5, { title: "New" });

    expect(requests[0]?.method).toBe("PUT");
  });

  it("should_merge_custom_headers_when_headers_option_given", async () => {
    const { adapter, requests } = adapterFor(
      { [`GET ${PRODUCTS}/1`]: () => jsonResponse({ id: 1 }) },
      { headers: async () => ({ Authorization: "Bearer t" }) },
    );

    await adapter.get(products, 1);

    expect(requests[0]?.headers.get("Authorization")).toBe("Bearer t");
    expect(requests[0]?.headers.get("Accept")).toBe("application/json");
  });

  it("should_send_credentials_include_when_not_configured", async () => {
    let seen: RequestInit["credentials"];
    const impl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      seen = init?.credentials;
      return jsonResponse({ id: 1 });
    }) as typeof fetch;
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: impl });

    await adapter.get(products, 1);

    expect(seen).toBe("include");
  });

  it("should_throw_validation_with_field_errors_when_laravel_422", async () => {
    const { adapter } = adapterFor({
      [`POST ${PRODUCTS}`]: () =>
        jsonResponse(
          {
            message: "The given data was invalid.",
            errors: { email: ["The email has already been taken."] },
          },
          422,
        ),
    });

    const error = await catchError(adapter.create(products, {}));

    expect(error.kind).toBe("validation");
    expect(error.status).toBe(422);
    expect(error.message).toBe("The given data was invalid.");
    expect(error.fieldErrors?.["email"]).toEqual(["The email has already been taken."]);
  });

  it("should_throw_server_error_with_status_when_html_500", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response("<html>Bad gateway</html>", { status: 500 }),
    });

    const error = await catchError(adapter.get(products, 1));

    expect(error.kind).toBe("server");
    expect(error.status).toBe(500);
    expect(error.message).toBe("HTTP 500");
  });

  it("should_throw_unauthorized_when_401", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response(null, { status: 401 }),
    });

    expect((await catchError(adapter.get(products, 1))).kind).toBe("unauthorized");
  });

  it("should_throw_forbidden_when_403", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response(null, { status: 403 }),
    });

    expect((await catchError(adapter.get(products, 1))).kind).toBe("forbidden");
  });

  it("should_throw_network_error_when_fetch_rejects", async () => {
    const adapter = createRestAdapter(restConfig(), {
      mapping: "laravel",
      fetch: (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch,
    });

    const error = await catchError(adapter.get(products, 1));

    expect(error.kind).toBe("network");
    expect(error.cause).toBeInstanceOf(TypeError);
  });

  it("should_throw_server_error_when_success_body_is_not_json", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response("<html></html>", { status: 200 }),
    });

    expect((await catchError(adapter.get(products, 1))).kind).toBe("server");
  });

  it("should_return_submitted_data_when_create_returns_empty_201", async () => {
    const input = { title: "Lamp" };
    const { adapter } = adapterFor({
      [`POST ${PRODUCTS}`]: () => new Response(null, { status: 201, headers: { Location: "/x" } }),
    });

    expect(await adapter.create(products, input)).toEqual(input);
  });

  it("should_return_merged_data_when_update_returns_204", async () => {
    const { adapter } = adapterFor({
      [`PUT ${PRODUCTS}/5`]: () => new Response(null, { status: 204 }),
    });

    expect(await adapter.update(products, 5, { title: "New" })).toEqual({ title: "New", id: 5 });
  });

  it("should_throw_server_error_when_get_returns_empty_body", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response(null, { status: 200 }),
    });

    expect((await catchError(adapter.get(products, 1))).kind).toBe("server");
  });

  it("should_throw_network_error_when_success_body_stream_errors", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new Error("reset"));
      },
    });
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response(body, { status: 200 }),
    });

    expect((await catchError(adapter.get(products, 1))).kind).toBe("network");
  });

  it("should_override_default_accept_when_caller_passes_lowercase_accept", async () => {
    const { adapter, requests } = adapterFor(
      { [`GET ${PRODUCTS}/1`]: () => jsonResponse({ id: 1 }) },
      { headers: () => ({ accept: "application/vnd.api+json" }) },
    );

    await adapter.get(products, 1);

    expect(requests[0]?.headers.get("Accept")).toBe("application/vnd.api+json");
  });

  it("should_throw_not_found_when_delete_returns_404", async () => {
    const { adapter } = adapterFor({
      [`DELETE ${PRODUCTS}/1`]: () => new Response(null, { status: 404 }),
    });

    expect((await catchError(adapter.delete(products, 1))).kind).toBe("notFound");
  });

  it("should_throw_server_error_when_delete_returns_500", async () => {
    const { adapter } = adapterFor({
      [`DELETE ${PRODUCTS}/1`]: () => new Response("oops", { status: 500 }),
    });

    expect((await catchError(adapter.delete(products, 1))).kind).toBe("server");
  });

  it("should_throw_server_error_with_status_when_unlisted_4xx_returned", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response(null, { status: 418 }),
    });

    const error = await catchError(adapter.get(products, 1));

    expect(error.kind).toBe("server");
    expect(error.status).toBe(418);
  });

  it("should_resolve_when_delete_returns_204_empty", async () => {
    const { adapter, requests } = adapterFor({
      [`DELETE ${PRODUCTS}/1`]: () => new Response(null, { status: 204 }),
    });

    await expect(adapter.delete(products, 1)).resolves.toBeUndefined();
    expect(requests[0]?.method).toBe("DELETE");
  });

  it("should_keep_numeric_ids_when_list_items_have_numbers", async () => {
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}?page=1&per_page=25`]: () =>
        jsonResponse({ data: [{ id: 1 }, { id: "2" }], meta: { total: 2 } }),
    });

    const result = await adapter.list(products, createQuery());

    expect(result.items[0]?.["id"]).toBe(1);
    expect(result.items[1]?.["id"]).toBe("2");
  });
});

describe("createRestAdapter edge cases", () => {
  it("should_resolve_when_delete_body_cancel_rejects", async () => {
    const body = new ReadableStream({
      cancel() {
        throw new Error("cancel failed");
      },
    });
    const { adapter } = adapterFor({
      [`DELETE ${PRODUCTS}/1`]: () => new Response(body, { status: 200 }),
    });

    await expect(adapter.delete(products, 1)).resolves.toBeUndefined();
  });

  it.each([
    ["get", (adapter: Required<Omit<DataAdapter, "permissions">>) => adapter.get(products, "")],
    [
      "update",
      (adapter: Required<Omit<DataAdapter, "permissions">>) =>
        adapter.update(products, "", { title: "x" }),
    ],
    [
      "delete",
      (adapter: Required<Omit<DataAdapter, "permissions">>) => adapter.delete(products, ""),
    ],
  ])("should_reject_without_request_when_%s_called_with_empty_id", async (_name, call) => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(call(adapter));

    expect(error.kind).toBe("server");
    expect(error.message).toBe("Record id must not be empty");
    expect(requests).toHaveLength(0);
  });

  it.each([
    [
      "list",
      (adapter: Required<Omit<DataAdapter, "permissions">>, signal: AbortSignal) =>
        adapter.list(products, createQuery(), { signal }),
    ],
    [
      "get",
      (adapter: Required<Omit<DataAdapter, "permissions">>, signal: AbortSignal) =>
        adapter.get(products, 1, { signal }),
    ],
    [
      "create",
      (adapter: Required<Omit<DataAdapter, "permissions">>, signal: AbortSignal) =>
        adapter.create(products, {}, { signal }),
    ],
    [
      "update",
      (adapter: Required<Omit<DataAdapter, "permissions">>, signal: AbortSignal) =>
        adapter.update(products, 1, {}, { signal }),
    ],
    [
      "delete",
      (adapter: Required<Omit<DataAdapter, "permissions">>, signal: AbortSignal) =>
        adapter.delete(products, 1, { signal }),
    ],
  ])("should_forward_signal_to_fetch_when_%s_called_with_signal", async (_name, call) => {
    const controller = new AbortController();
    let seen: AbortSignal | null | undefined;
    const impl = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      seen = init?.signal;
      return jsonResponse({ data: [], id: 1 });
    }) as typeof fetch;
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: impl });

    await call(adapter, controller.signal);

    expect(seen).toBe(controller.signal);
  });

  it("should_skip_headers_and_fetch_when_signal_already_aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    let headerCalls = 0;
    const { adapter, requests } = adapterFor(
      {},
      {
        headers: () => {
          headerCalls += 1;
          return {};
        },
      },
    );

    const error = await catchError(adapter.get(products, 1, { signal: controller.signal }));

    expect(error.kind).toBe("network");
    expect(error.cause).toBe(controller.signal.reason);
    expect(headerCalls).toBe(0);
    expect(requests).toHaveLength(0);
  });

  it("should_skip_fetch_when_signal_aborts_while_headers_resolve", async () => {
    const controller = new AbortController();
    const { adapter, requests } = adapterFor(
      {},
      {
        headers: () => {
          controller.abort();
          return {};
        },
      },
    );

    const error = await catchError(adapter.get(products, 1, { signal: controller.signal }));

    expect(error.kind).toBe("network");
    expect(error.cause).toBe(controller.signal.reason);
    expect(requests).toHaveLength(0);
  });

  it("should_throw_network_error_when_error_body_read_is_aborted", async () => {
    const controller = new AbortController();
    const body = new ReadableStream({
      pull(stream) {
        controller.abort();
        stream.error(controller.signal.reason);
      },
    });
    const { adapter } = adapterFor({
      [`GET ${PRODUCTS}/1`]: () => new Response(body, { status: 500 }),
    });

    const error = await catchError(adapter.get(products, 1, { signal: controller.signal }));

    expect(error.kind).toBe("network");
    expect(error.cause).toBe(controller.signal.reason);
  });

  it("should_throw_network_error_with_cause_when_request_aborted", async () => {
    const controller = new AbortController();
    const impl = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return jsonResponse({ id: 1 });
    }) as typeof fetch;
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: impl });
    controller.abort();

    const error = await catchError(adapter.get(products, 1, { signal: controller.signal }));

    expect(error.kind).toBe("network");
    expect(error.cause).toBe(controller.signal.reason);
  });
});

describe("createRestAdapter request hardening", () => {
  const archive = makeOperation({ method: "post", path: "/api/products/archive" });

  it.each([
    ["a bigint", { price: BigInt(1) }],
    ["a cycle", cyclic()],
  ])("should_throw_server_error_before_request_when_json_body_has_%s", async (_label, data) => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.create(products, data));

    expect(error.kind).toBe("server");
    expect(error.message).toBe("Request body is not JSON serializable");
    expect(error.cause).toBeInstanceOf(TypeError);
    expect(requests).toHaveLength(0);
  });

  it("should_throw_server_error_when_invoke_json_body_is_cyclic", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(archive, { body: cyclic() }));

    expect(error.message).toBe("Request body is not JSON serializable");
    expect(requests).toHaveLength(0);
  });

  it("should_throw_server_error_before_request_when_call_header_name_is_invalid", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await catchError(adapter.invoke(archive, { headers: { "bad name": "x" } }));

    expect(error.kind).toBe("server");
    expect(error.message).toBe("Invalid request header: bad name");
    expect(error.cause).toBeInstanceOf(TypeError);
    expect(requests).toHaveLength(0);
  });

  it("should_throw_server_error_when_configured_header_value_is_invalid", async () => {
    const { adapter, requests } = adapterFor({}, { headers: () => ({ "X-Token": "a\nb" }) });

    const error = await catchError(adapter.get(products, 1));

    expect(error.message).toBe("Invalid request header: X-Token");
    expect(requests).toHaveLength(0);
  });

  it("should_not_leak_value_when_configured_header_value_is_invalid", async () => {
    const secret = "top\nsecret";
    const { adapter } = adapterFor({}, { headers: () => ({ "X-Token": secret }) });

    const error = await catchError(adapter.get(products, 1));

    expect(error.message).not.toContain(secret);
    expect(error.cause).toBeUndefined();
  });
});

describe("toAdminError", () => {
  it.each([
    [404, "notFound"],
    [409, "conflict"],
    [418, "server"],
    [400, "server"],
  ])("should_map_status_%i_to_%s_when_body_empty", async (status, kind) => {
    const error = await toAdminError(new Response(null, { status }));

    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
    expect(error.message).toBe(`HTTP ${status}`);
  });

  it("should_return_validation_when_400_has_errors_object", async () => {
    const res = jsonResponse({ errors: { name: ["Required"] } }, 400);

    const error = await toAdminError(res);

    expect(error.kind).toBe("validation");
    expect(error.message).toBe("Validation failed");
  });

  it("should_use_title_and_coerce_values_when_rfc7807_body", async () => {
    const res = jsonResponse({ title: "Invalid", errors: { age: "Too low" } }, 422);

    const error = await toAdminError(res);

    expect(error.message).toBe("Invalid");
    expect(error.fieldErrors).toEqual({ age: ["Too low"] });
  });

  it("should_return_validation_without_field_errors_when_422_body_is_malformed_json", async () => {
    const error = await toAdminError(new Response("{oops", { status: 422 }));

    expect(error.kind).toBe("validation");
    expect(error.status).toBe(422);
    expect(error.message).toBe("Validation failed");
    expect(error.fieldErrors).toBeUndefined();
  });

  it("should_return_validation_when_422_has_no_errors", async () => {
    const error = await toAdminError(jsonResponse({ message: "Unprocessable" }, 422));

    expect(error.kind).toBe("validation");
    expect(error.message).toBe("Unprocessable");
    expect(error.fieldErrors).toBeUndefined();
  });

  it("should_keep_prototype_when_field_errors_contain_proto_key", async () => {
    const body = '{"errors":{"__proto__":["Polluted"],"name":["Required"]}}';

    const error = await toAdminError(new Response(body, { status: 422 }));

    expect(Object.getPrototypeOf(error.fieldErrors)).toBe(Object.prototype);
    expect(Object.hasOwn(error.fieldErrors ?? {}, "__proto__")).toBe(true);
    expect(error.fieldErrors?.["name"]).toEqual(["Required"]);
  });

  it("should_read_field_errors_when_body_uses_json_api_source_pointers", async () => {
    const res = jsonResponse(
      {
        errors: [
          { source: { pointer: "/data/attributes/title" }, detail: "is required" },
          { source: { pointer: "/data/relationships/author" }, title: "must exist" },
          { source: { pointer: "/data/attributes/address/city" }, detail: "is blank" },
        ],
      },
      422,
    );

    const error = await toAdminError(res, {
      entryPointerPaths: [["pointer"], ["source", "pointer"]],
      pointerPrefixes: [
        ["data", "attributes"],
        ["data", "relationships"],
      ],
    });

    expect(error.fieldErrors).toEqual({
      title: ["is required"],
      author: ["must exist"],
      "address.city": ["is blank"],
    });
  });

  it.each(["#/title", "/title"])(
    "should_map_rfc9457_pointer_to_field_when_pointer_is_%s",
    async (pointer) => {
      const res = jsonResponse({ errors: [{ pointer, detail: "is required" }] }, 422);

      const error = await toAdminError(res);

      expect(error.fieldErrors).toEqual({ title: ["is required"] });
    },
  );

  it("should_read_field_errors_when_body_uses_rfc9457_error_array", async () => {
    const res = jsonResponse(
      {
        title: "Your request is not valid.",
        errors: [
          { pointer: "#/age", detail: "must be a positive integer" },
          { pointer: "/address/city", detail: "is required" },
          { field: "email", message: "is taken" },
          { field: "email", message: "is invalid" },
          { detail: "no target" },
        ],
      },
      422,
    );

    const error = await toAdminError(res);

    expect(error.kind).toBe("validation");
    expect(error.fieldErrors).toEqual({
      age: ["must be a positive integer"],
      "address.city": ["is required"],
      email: ["is taken", "is invalid"],
    });
  });

  it("should_use_message_from_json_body_when_server_error", async () => {
    const error = await toAdminError(jsonResponse({ message: "Boom" }, 503));

    expect(error.message).toBe("Boom");
  });
});

describe("createRestAdapter from config", () => {
  const OTHER_BASE = "https://other.test";
  const SLASHED_BASE = "https://api.test//";
  const FIRST_PAGE = "page=1&per_page=25";
  const UNKNOWN_PRESET = "nope";
  const selectionField = makeField({ name: "selection", type: "json" });
  const selectionBody = {
    contentTypes: ["application/json"],
    fields: [selectionField],
    fieldsByContentType: { "application/json": [selectionField] },
    required: true,
  };
  const deletableOnly = makeResource({
    path: "/api/products",
    operations: { list: true, get: true, create: false, update: false, delete: true },
  });
  const bulkDelete = makeOperation({
    id: "products.bulkDelete",
    path: "/api/products/bulk-delete",
    body: selectionBody,
  });

  async function thrownBy(act: () => unknown): Promise<AdminError> {
    return catchError(Promise.resolve().then(act));
  }

  it("should_list_products_when_introspected_lumen_config_used", async () => {
    const generated = introspectOpenApi(lumenSpec, {
      specUrl: "https://api.test/openapi.json",
      baseUrl: BASE,
    });
    const config = resolveConfig(generated, defineConfig({}));
    const resource = config.resources.find((r) => r.name === "products");
    if (!resource) throw new Error("products missing");
    const fake = fakeFetch({
      [`GET ${BASE}${resource.path}?${FIRST_PAGE}`]: () =>
        jsonResponse({ data: [{ id: 1 }, { id: 2 }], meta: { total: 2 } }),
    });
    const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });

    const result = await adapter.list(resource, createQuery());

    expect(result.items).toHaveLength(2);
    expect(result.total).toBe(2);
  });

  it("should_read_base_url_mapping_and_operations_from_config_when_created", async () => {
    const config = restConfig({ baseUrl: OTHER_BASE, operations: [bulkDelete] });
    const fake = fakeFetch({
      [`GET ${OTHER_BASE}/api/products?${FIRST_PAGE}`]: () =>
        jsonResponse({ data: [{ id: 1 }], meta: { total: 1 } }),
    });

    const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });

    expect(await adapter.list(deletableOnly, createQuery())).toEqual({
      items: [{ id: 1 }],
      total: 1,
    });
    expect(adapter.capabilities(deletableOnly).bulk).toBe("native");
  });

  it("should_resolve_preset_by_name_when_mapping_is_string", async () => {
    const config = restConfig();
    const fake = fakeFetch({
      [`GET ${PRODUCTS}?${FIRST_PAGE}`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });

    const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });

    expect(await adapter.list(products, createQuery())).toEqual({ items: [], total: 0 });
    expect(adapter.capabilities(products).search).toBe(true);
  });

  it("should_throw_server_error_when_preset_is_unknown", async () => {
    const config = restConfig();

    const error = await thrownBy(() => createRestAdapter(config, { mapping: UNKNOWN_PRESET }));

    expect(error.kind).toBe("server");
    expect(error.message).toBe(`Unknown REST mapping preset "${UNKNOWN_PRESET}"`);
  });

  it("should_throw_server_error_when_mapping_object_is_invalid", async () => {
    const mapping = { ...presets.generic, serach: { param: "q" } };
    const config = restConfig();

    const error = await thrownBy(() => createRestAdapter(config, { mapping }));

    expect(error.kind).toBe("server");
    expect(error.message).toMatch(/^Invalid REST mapping: .*serach/s);
  });

  it("should_keep_trailing_slash_trimming_when_base_url_ends_with_slash", async () => {
    const config = restConfig({ baseUrl: SLASHED_BASE });
    const fake = fakeFetch({
      [`GET ${PRODUCTS}?${FIRST_PAGE}`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });

    const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });
    await adapter.list(products, createQuery());

    expect(fake.requests.map((request) => request.url)).toEqual([`${PRODUCTS}?${FIRST_PAGE}`]);
  });
});
