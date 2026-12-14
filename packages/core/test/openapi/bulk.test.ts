import { describe, expect, it } from "vitest";
import type {
  Id,
  BulkSelection,
  OperationDef,
  Filter,
  Query,
  FieldDef,
  ResourceDef,
} from "../../src/model/index.js";
import type { DataAdapter } from "../../src/adapter/index.js";
import { AdminError } from "../../src/errors.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { deleteMany } from "../../src/openapi/bulk.js";
import type { BulkContext } from "../../src/openapi/bulk.js";
import { createQuery } from "../../src/query/create.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeField, makeOperation, makeResource, restConfig } from "../factories.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const BASE = "https://api.test";
const PRODUCTS = `${BASE}/products`;
const BULK_UPDATE_URL = `${PRODUCTS}/bulk-update`;
const BULK_DELETE_URL = `${PRODUCTS}/bulk-delete`;
const MASS_EDIT_URL = `${PRODUCTS}/mass-edit`;
const SELECT_ALL_REFUSAL = "Selecting all matching records is not supported by this API";
const MAX_IDS_PER_REQUEST = 100;
const FANOUT_CONCURRENCY = 6;
const FANOUT_IDS = 20;
const CATEGORY_ID = 3;
const EXCLUDED_ID = 5;
const MAX_SELECTABLE = 2;
const MATCHING_TOTAL = 4;
const CONFLICT = 409;
const UNPROCESSABLE = 422;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;
const NOT_SENT = "Request was not sent";
const NOT_REPORTED = "Not reported by the server";
const UNSENT_ID = 99;
const ABORTED = "Request aborted";
const ARCHIVED = { status: "archived" };

const SELECTION_FIELD = makeField({ name: "selection", type: "json" });
const DATA_FIELD = makeField({ name: "data", type: "json" });
const IDS_FIELD = makeField({ name: "ids", type: "list", items: makeField({ type: "integer" }) });

function bodyOf(...fields: FieldDef[]): OperationDef["body"] {
  return {
    contentTypes: ["application/json"],
    fields,
    fieldsByContentType: { "application/json": fields },
    required: true,
  };
}

const bulkUpdate = makeOperation({
  id: "products.bulkUpdate",
  path: "/products/bulk-update",
  label: "Bulk update",
  body: bodyOf(SELECTION_FIELD, DATA_FIELD),
});

const bulkDelete = makeOperation({
  id: "products.bulkDelete",
  path: "/products/bulk-delete",
  label: "Bulk delete",
  body: bodyOf(SELECTION_FIELD),
});

const nativeOperations = [bulkUpdate, bulkDelete];
const products = makeResource();

function adapterFor(
  routes: Record<string, Route>,
  operations: readonly OperationDef[] = nativeOperations,
  mapping: RestQueryMapping = presets.laravel,
) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig({ operations }), { mapping, fetch: fake.fetch });
  return { adapter, requests: fake.requests };
}

function ids(...values: number[]): BulkSelection {
  return { kind: "ids", ids: values };
}

function matching(query: Partial<Query>, except: readonly number[] = []): BulkSelection {
  return { kind: "query", query: createQuery(query), except };
}

function sequence(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

function postedBody(requests: { body: string }[], index = 0): unknown {
  return JSON.parse(requests[index]?.body ?? "null");
}

function echoSucceeded(): Route {
  return async (req) => {
    const body: { selection: { ids: number[] } } = await req.json();
    return jsonResponse({ succeeded: body.selection.ids, failed: [] });
  };
}

async function rejection(promise: Promise<unknown>): Promise<AdminError> {
  const outcome = await promise.then(
    () => new Error("Expected an AdminError, but the call succeeded"),
    (error: unknown) => error,
  );
  if (!(outcome instanceof AdminError)) throw outcome;
  return outcome;
}

function memberId(url: string): number {
  return Number(new URL(url).pathname.split("/").pop());
}

function nextMacrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function chunkRoute(respond: (ids: number[], index: number) => Response): Route {
  let index = 0;
  return async (req) => {
    const body: { selection: { ids: number[] } } = await req.json();
    const response = respond(body.selection.ids, index);
    index += 1;
    return response;
  };
}

function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}

function failuresOf(failures: readonly { id: Id; error: AdminError }[]) {
  return failures.map(({ id, error }) => [id, error.kind, error.message]);
}

function abortingAdapter(controller: AbortController, abortingId: number) {
  const impl = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (memberId(String(input)) === abortingId) {
      controller.abort();
      return new Response(null, { status: 204 });
    }
    await nextMacrotask();
    if (init?.signal?.aborted === true) throw abortError();
    return new Response(null, { status: 204 });
  };
  return createRestAdapter(restConfig(), { mapping: "laravel", fetch: impl as typeof fetch });
}

function instrumentedAdapter(respond: (id: number) => Response) {
  const state = { inFlight: 0, peak: 0 };
  const impl = async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
    state.inFlight += 1;
    state.peak = Math.max(state.peak, state.inFlight);
    await nextMacrotask();
    state.inFlight -= 1;
    return respond(memberId(String(input)));
  };
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: impl as typeof fetch,
  });
  return { adapter, state };
}

describe("native bulk operations", () => {
  it("should_use_the_bulk_endpoint_when_selection_is_a_typed_object", async () => {
    const selection = makeField({
      name: "selection",
      type: "object",
      fields: [makeField({ name: "ids", type: "list", items: makeField({ type: "integer" }) })],
    });
    const { adapter, requests } = adapterFor(
      {
        [`POST ${BULK_UPDATE_URL}`]: () => jsonResponse({ succeeded: [1, 2], failed: [] }),
      },
      [{ ...bulkUpdate, body: bodyOf(selection, DATA_FIELD) }],
    );

    const result = await adapter.updateMany(products, ids(1, 2), ARCHIVED);

    expect(postedBody(requests)).toEqual({ selection: { ids: [1, 2] }, data: ARCHIVED });
    expect(result).toEqual({ succeeded: [1, 2], failed: [], unconfirmed: [] });
  });

  it("should_post_ids_and_data_when_updating_selected_ids", async () => {
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_UPDATE_URL}`]: () => jsonResponse({ succeeded: [1, 2], failed: [] }),
    });

    const result = await adapter.updateMany(products, ids(1, 2), ARCHIVED);

    expect(postedBody(requests)).toEqual({ selection: { ids: [1, 2] }, data: ARCHIVED });
    expect(result).toEqual({ succeeded: [1, 2], failed: [], unconfirmed: [] });
  });

  it("should_report_sent_ids_missing_from_the_response_as_unconfirmed", async () => {
    const { adapter } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () =>
        jsonResponse({ succeeded: [1], failed: [{ id: 2, message: "Locked" }] }),
    });

    const result = await adapter.deleteMany(products, ids(1, 2, 3));

    expect(result.succeeded).toEqual([1]);
    expect(failuresOf(result.failed)).toEqual([[2, "validation", "Locked"]]);
    expect(result.unconfirmed.map(({ id, error }) => [id, error.kind, error.delivery])).toEqual([
      [3, "server", "answered"],
    ]);
    expect(result.unconfirmed[0]?.error.message).toBe(NOT_REPORTED);
  });

  it("should_ignore_ids_the_server_reports_but_were_not_sent", async () => {
    const { adapter } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () =>
        jsonResponse({ succeeded: ["1", UNSENT_ID], failed: [{ id: UNSENT_ID, message: "No" }] }),
    });

    const result = await adapter.deleteMany(products, ids(1));

    expect(result).toEqual({ succeeded: ["1"], failed: [], unconfirmed: [] });
  });

  it("should_post_filter_object_and_except_when_deleting_matching_records", async () => {
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ succeeded: [], failed: [] }),
    });
    const filters: Filter[] = [
      { field: "status", op: "eq", value: "active" },
      { field: "category_id", op: "eq", value: CATEGORY_ID },
    ];

    await adapter.deleteMany(products, matching({ filters, search: "café" }, [EXCLUDED_ID]));

    expect(postedBody(requests)).toEqual({
      selection: {
        filter: { status: "active", category_id: CATEGORY_ID, search: "café" },
        except: [EXCLUDED_ID],
      },
    });
  });

  it("should_send_each_excluded_id_once_when_except_repeats_ids", async () => {
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ succeeded: [], failed: [] }),
    });

    await adapter.deleteMany(products, {
      kind: "query",
      query: createQuery(),
      except: [EXCLUDED_ID, String(EXCLUDED_ID), CATEGORY_ID],
    });

    expect(postedBody(requests)).toEqual({
      selection: { filter: {}, except: [EXCLUDED_ID, CATEGORY_ID] },
    });
  });

  it("should_reject_before_request_when_except_has_an_empty_id", async () => {
    const { adapter, requests } = adapterFor({});

    const error = await rejection(
      adapter.deleteMany(products, { kind: "query", query: createQuery(), except: [""] }),
    );

    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_send_empty_filter_when_query_matches_everything", async () => {
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ succeeded: [], failed: [] }),
    });

    await adapter.deleteMany(products, matching({}));

    expect(postedBody(requests)).toEqual({ selection: { filter: {}, except: [] } });
  });

  it("should_encode_operator_keys_like_list_params_when_mapping_uses_suffixes", async () => {
    const { adapter, requests } = adapterFor(
      { [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ succeeded: [], failed: [] }) },
      nativeOperations,
      presets.generic,
    );
    const filters: Filter[] = [
      { field: "price", op: "gte", value: 10 },
      { field: "id", op: "in", value: [1, 2] },
    ];

    await adapter.deleteMany(products, matching({ filters, search: "tea" }));

    expect(postedBody(requests)).toEqual({
      selection: { filter: { price_gte: 10, id_in: "1,2", q: "tea" }, except: [] },
    });
  });

  it("should_map_failed_rows_to_typed_errors_when_response_reports_statuses", async () => {
    const { adapter } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () =>
        jsonResponse({
          succeeded: [1],
          failed: [
            { id: 2, message: "Product has orders.", status: CONFLICT },
            { id: 3, message: "Free products cannot be active.", status: UNPROCESSABLE },
            { id: 4, message: "Product not found.", status: NOT_FOUND },
            { id: 5, message: "Rejected." },
          ],
        }),
    });

    const result = await adapter.deleteMany(products, ids(1, 2, 3, 4, 5));

    expect(result.succeeded).toEqual([1]);
    expect(
      result.failed.map(({ id, error }) => [id, error.kind, error.status, error.message]),
    ).toEqual([
      [2, "conflict", CONFLICT, "Product has orders."],
      [3, "validation", UNPROCESSABLE, "Free products cannot be active."],
      [4, "notFound", NOT_FOUND, "Product not found."],
      [5, "validation", undefined, "Rejected."],
    ]);
    expect(result.failed.every(({ error }) => error instanceof AdminError)).toBe(true);
  });

  it("should_raise_server_error_when_bulk_response_is_malformed", async () => {
    const { adapter } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ deleted: 2 }),
    });

    const error = await rejection(adapter.deleteMany(products, ids(1, 2)));

    expect(error.kind).toBe("server");
  });

  it("should_raise_typed_error_when_bulk_request_is_refused", async () => {
    const { adapter } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ message: "Forbidden." }, 403),
    });

    const error = await rejection(adapter.deleteMany(products, ids(1)));

    expect(error.kind).toBe("forbidden");
  });

  it("should_split_ids_into_chunks_when_selection_exceeds_request_limit", async () => {
    const selected = sequence(MAX_IDS_PER_REQUEST + 1);
    const { adapter, requests } = adapterFor({ [`POST ${BULK_DELETE_URL}`]: echoSucceeded() });

    const result = await adapter.deleteMany(products, { kind: "ids", ids: selected });

    expect(requests).toHaveLength(2);
    expect(postedBody(requests, 1)).toEqual({ selection: { ids: [MAX_IDS_PER_REQUEST + 1] } });
    expect(result.succeeded).toEqual(selected);
  });

  it("should_fail_only_the_failed_chunk_and_mark_later_chunks_unsent", async () => {
    const lastId = 2 * MAX_IDS_PER_REQUEST + 1;
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: chunkRoute((chunkIds, index) =>
        index === 0
          ? jsonResponse({ succeeded: chunkIds, failed: [] })
          : jsonResponse({ message: "Server error." }, SERVER_ERROR),
      ),
    });

    const result = await adapter.deleteMany(products, { kind: "ids", ids: sequence(lastId) });

    expect(requests).toHaveLength(2);
    expect(result.succeeded).toEqual(sequence(MAX_IDS_PER_REQUEST));
    expect(result.unconfirmed).toEqual([]);
    const failed = result.failed.map(({ id, error }) => [id, error.status, error.message]);
    expect(failed.slice(0, MAX_IDS_PER_REQUEST)).toEqual(
      sequence(MAX_IDS_PER_REQUEST).map((id) => [
        id + MAX_IDS_PER_REQUEST,
        SERVER_ERROR,
        "Server error.",
      ]),
    );
    expect(failed.slice(MAX_IDS_PER_REQUEST)).toEqual([[lastId, undefined, NOT_SENT]]);
  });

  it("should_report_chunk_as_unconfirmed_when_gateway_gives_no_answer", async () => {
    const { adapter } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: chunkRoute((chunkIds, index) =>
        index === 0
          ? jsonResponse({ succeeded: chunkIds, failed: [] })
          : jsonResponse({ message: "Bad gateway." }, BAD_GATEWAY),
      ),
    });

    const result = await adapter.deleteMany(products, {
      kind: "ids",
      ids: sequence(MAX_IDS_PER_REQUEST + 1),
    });

    expect(result.failed).toEqual([]);
    expect(result.unconfirmed.map(({ id, error }) => [id, error.status])).toEqual([
      [MAX_IDS_PER_REQUEST + 1, BAD_GATEWAY],
    ]);
  });

  it("should_throw_without_sending_later_chunks_when_the_first_chunk_fails", async () => {
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ message: "Server error." }, SERVER_ERROR),
    });

    const error = await rejection(
      adapter.deleteMany(products, { kind: "ids", ids: sequence(MAX_IDS_PER_REQUEST + 1) }),
    );

    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(1);
  });

  it("should_report_unsent_ids_as_failures_when_aborted_between_chunks", async () => {
    const controller = new AbortController();
    const lastId = 2 * MAX_IDS_PER_REQUEST + 1;
    const { adapter, requests } = adapterFor({
      [`POST ${BULK_DELETE_URL}`]: chunkRoute((chunkIds) => {
        controller.abort();
        return jsonResponse({ succeeded: chunkIds, failed: [] });
      }),
    });

    const result = await adapter.deleteMany(
      products,
      { kind: "ids", ids: sequence(lastId) },
      { signal: controller.signal },
    );

    expect(requests).toHaveLength(1);
    expect(result.succeeded).toHaveLength(MAX_IDS_PER_REQUEST);
    expect(result.unconfirmed).toEqual([]);
    const failed = failuresOf(result.failed);
    expect(failed[0]).toEqual([MAX_IDS_PER_REQUEST + 1, "network", ABORTED]);
    expect(failed.at(-1)).toEqual([lastId, "network", NOT_SENT]);
    expect(failed).toHaveLength(MAX_IDS_PER_REQUEST + 1);
  });

  it.each([
    ["native", nativeOperations],
    ["fan-out", []],
  ])("should_reject_without_requests_when_%s_call_is_already_aborted", async (_, operations) => {
    const controller = new AbortController();
    controller.abort();
    const { adapter, requests } = adapterFor({}, operations);

    const error = await rejection(
      adapter.deleteMany(products, ids(1), { signal: controller.signal }),
    );

    expect([error.kind, error.message]).toEqual(["network", ABORTED]);
    expect(requests).toHaveLength(0);
  });

  it("should_send_each_id_once_when_selection_repeats_ids", async () => {
    const { adapter, requests } = adapterFor({ [`POST ${BULK_DELETE_URL}`]: echoSucceeded() });

    await adapter.deleteMany(products, { kind: "ids", ids: [1, "1", 2, 1] });

    expect(postedBody(requests)).toEqual({ selection: { ids: [1, 2] } });
  });

  it("should_send_nothing_when_selection_has_no_ids", async () => {
    const { adapter, requests } = adapterFor({});

    const result = await adapter.updateMany(products, ids(), ARCHIVED);

    expect(result).toEqual({ succeeded: [], failed: [], unconfirmed: [] });
    expect(requests).toHaveLength(0);
  });

  it.each([
    ["native", nativeOperations],
    ["fan-out", []],
  ])("should_reject_before_requests_when_%s_selection_has_an_empty_id", async (_, operations) => {
    const { adapter, requests } = adapterFor({}, operations);

    const error = await rejection(adapter.deleteMany(products, { kind: "ids", ids: [1, ""] }));

    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_use_named_operations_when_resource_overrides_detection", async () => {
    const massEdit = makeOperation({
      id: "products.massEdit",
      path: "/products/mass-edit",
      body: bodyOf(SELECTION_FIELD, DATA_FIELD),
    });
    const resource = makeResource({ bulk: { updateOperationId: massEdit.id } });
    const { adapter, requests } = adapterFor(
      { [`POST ${MASS_EDIT_URL}`]: () => jsonResponse({ succeeded: [1], failed: [] }) },
      [...nativeOperations, massEdit],
    );

    await adapter.updateMany(resource, ids(1), ARCHIVED);

    expect(requests[0]?.url).toBe(MASS_EDIT_URL);
  });

  it.each([
    ["is unknown", []],
    ["belongs to another resource", [{ ...bulkDelete, id: "orders.purge", resource: "orders" }]],
    ["is not a collection operation", [{ ...bulkDelete, id: "orders.purge", scope: "member" }]],
    ["has no selection body", [{ ...bulkDelete, id: "orders.purge", body: bodyOf(IDS_FIELD) }]],
  ] satisfies [string, OperationDef[]][])(
    "should_raise_server_error_without_requests_when_named_operation_%s",
    async (_, operations) => {
      const resource = makeResource({ bulk: { deleteOperationId: "orders.purge" } });
      const { adapter, requests } = adapterFor({}, operations);

      const error = await rejection(adapter.deleteMany(resource, ids(1)));

      expect(error.kind).toBe("server");
      expect(requests).toHaveLength(0);
    },
  );

  it("should_refuse_before_request_when_filter_operator_has_no_object_key", async () => {
    const nested: RestQueryMapping = {
      ...presets.laravel,
      filter: {
        param: "filter[{field}][{op}]",
        ops: { eq: "eq", gte: "gte" },
        opStyle: "param-template",
        arraySeparator: ",",
      },
    };
    const { adapter, requests } = adapterFor({}, nativeOperations, nested);
    const filters: Filter[] = [{ field: "price", op: "gte", value: 1 }];

    const error = await rejection(adapter.deleteMany(products, matching({ filters })));

    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_refuse_before_request_when_two_filters_share_a_key", async () => {
    const { adapter, requests } = adapterFor({});
    const filters: Filter[] = [
      { field: "status", op: "eq", value: "active" },
      { field: "status", op: "in", value: ["draft"] },
    ];

    const error = await rejection(adapter.deleteMany(products, matching({ filters })));

    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });

  it("should_post_search_in_filter_object_when_filter_param_brackets_operators", async () => {
    const mapping: RestQueryMapping = {
      ...presets.laravel,
      filter: {
        ...presets.laravel.filter,
        ops: { eq: "", in: "", gt: "gt" },
        opStyle: "param-template",
        param: "filter[{field}][{op}]",
      },
    };
    const { adapter, requests } = adapterFor(
      { [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ succeeded: [], failed: [] }) },
      nativeOperations,
      mapping,
    );
    const filters: Filter[] = [{ field: "status", op: "eq", value: "active" }];

    await adapter.deleteMany(products, matching({ filters, search: "tea" }));

    expect(postedBody(requests)).toEqual({
      selection: { filter: { status: "active", search: "tea" }, except: [] },
    });
  });

  it("should_refuse_before_request_when_search_param_is_not_a_filter", async () => {
    const mapping: RestQueryMapping = { ...presets.laravel, search: { param: "search" } };
    const { adapter, requests } = adapterFor({}, nativeOperations, mapping);

    const error = await rejection(adapter.deleteMany(products, matching({ search: "tea" })));

    expect(error.kind).toBe("server");
    expect(requests).toHaveLength(0);
  });
});

describe("bulk operation detection", () => {
  it("should_report_native_bulk_when_update_and_delete_operations_exist", () => {
    const { adapter } = adapterFor({});

    expect(adapter.capabilities(products)).toMatchObject({
      bulk: "native",
      selectAllMatching: true,
    });
  });

  it("should_detect_native_bulk_only_for_products_when_config_comes_from_lumen_export", () => {
    const generated = introspectOpenApi(lumenStoreSpec, { specUrl: BASE, baseUrl: BASE });
    const config = resolveConfig(generated);
    const adapter = createRestAdapter(config, { mapping: "laravel" });

    const modes = config.resources.map((r) => [r.name, adapter.capabilities(r).bulk]);

    expect(modes).toEqual([
      ["api-keys", "fanout"],
      ["categories", "fanout"],
      ["customers", "fanout"],
      ["orders", "fanout"],
      ["products", "native"],
      ["tags", "fanout"],
      ["users", "fanout"],
    ]);
  });

  it.each([
    ["bulk-update", "/products/bulk-update"],
    ["updateMany", "/products/update-many"],
  ])("should_detect_update_when_operation_is_named_%s", async (id, path) => {
    const named = makeOperation({ id, path, body: bodyOf(SELECTION_FIELD, DATA_FIELD) });
    const { adapter, requests } = adapterFor(
      { [`POST ${BASE}${path}`]: () => jsonResponse({ succeeded: [1], failed: [] }) },
      [named],
    );

    await adapter.updateMany(products, ids(1), ARCHIVED);

    expect(requests[0]?.url).toBe(`${BASE}${path}`);
  });

  it("should_detect_delete_from_path_when_operation_id_is_synthesized", async () => {
    const synthesized = makeOperation({
      id: "post /products/bulk_delete",
      path: "/products/bulk_delete",
      body: bodyOf(SELECTION_FIELD),
    });
    const { adapter, requests } = adapterFor(
      { [`POST ${PRODUCTS}/bulk_delete`]: () => jsonResponse({ succeeded: [1], failed: [] }) },
      [synthesized],
    );

    await adapter.deleteMany(products, ids(1));

    expect(requests[0]?.url).toBe(`${PRODUCTS}/bulk_delete`);
  });

  it("should_report_fanout_when_an_enabled_kind_has_no_native_operation", () => {
    const { adapter } = adapterFor({}, [bulkUpdate]);

    expect(adapter.capabilities(products)).toMatchObject({
      bulk: "fanout",
      selectAllMatching: false,
    });
  });

  it("should_report_native_when_missing_kind_is_disabled_on_resource", () => {
    const resource = makeResource({
      operations: { list: true, get: true, create: true, update: true, delete: false },
    });
    const { adapter } = adapterFor({}, [bulkUpdate]);

    expect(adapter.capabilities(resource).bulk).toBe("native");
  });

  it("should_report_fanout_when_a_named_bulk_operation_is_invalid", () => {
    const resource = makeResource({ bulk: { deleteOperationId: "products.missing" } });
    const { adapter } = adapterFor({});

    expect(adapter.capabilities(resource)).toMatchObject({
      bulk: "fanout",
      selectAllMatching: false,
    });
  });

  it.each([
    ["an ids array instead of a selection", { body: bodyOf(IDS_FIELD) }],
    ["another resource", { resource: "orders" }],
    ["member scope", { scope: "member" as const }],
  ])("should_ignore_bulk_delete_when_it_has_%s", (_, overrides) => {
    const candidate = makeOperation({ ...bulkDelete, ...overrides });
    const resource = makeResource({
      operations: { list: true, get: true, create: true, update: false, delete: true },
    });
    const { adapter } = adapterFor({}, [candidate]);

    expect(adapter.capabilities(resource).bulk).toBe("fanout");
  });
});

describe("fan-out bulk operations", () => {
  it("should_update_each_id_and_collect_row_errors_when_no_native_operation", async () => {
    const { adapter, requests } = adapterFor(
      {
        [`PUT ${PRODUCTS}/1`]: () => jsonResponse({ id: 1, ...ARCHIVED }),
        [`PUT ${PRODUCTS}/2`]: () =>
          jsonResponse({ message: "Invalid.", errors: { status: ["Bad."] } }, UNPROCESSABLE),
        [`PUT ${PRODUCTS}/3`]: () => jsonResponse({ message: "Gone." }, NOT_FOUND),
      },
      [],
    );

    const result = await adapter.updateMany(products, ids(1, 2, 3), ARCHIVED);

    expect(requests.map((r) => r.body)).toEqual(Array(3).fill(JSON.stringify(ARCHIVED)));
    expect(result.succeeded).toEqual([1]);
    expect(result.failed.map(({ id, error }) => [id, error.kind])).toEqual([
      [2, "validation"],
      [3, "notFound"],
    ]);
    expect(result.failed[0]?.error.fieldErrors).toEqual({ status: ["Bad."] });
  });

  it("should_send_the_stored_record_with_the_change_when_the_update_route_replaces", async () => {
    const memberUpdate = makeOperation({
      id: "products.update",
      path: "/products/{product}",
      label: "Update product",
      scope: "member",
      params: [
        {
          name: "product",
          in: "path",
          required: true,
          field: makeField({ name: "product", type: "integer" }),
        },
      ],
    });
    const replaced = makeResource({
      writes: { update: { operation: memberUpdate.id } },
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true }),
        makeField({ name: "title" }),
        makeField({ name: "status" }),
        makeField({ name: "category", type: "relation" }),
        makeField({ name: "created_at", type: "datetime", readOnly: true }),
        makeField({ name: "stock", type: "integer", absentFrom: ["update"] }),
      ],
    });
    const stored = {
      id: 1,
      title: "Lamp",
      status: "draft",
      category: { id: CATEGORY_ID, name: "Lights" },
      created_at: "2026-01-01T00:00:00Z",
      stock: 4,
    };
    const { adapter, requests } = adapterFor(
      {
        [`GET ${PRODUCTS}/1`]: () => jsonResponse(stored),
        [`POST ${PRODUCTS}/1`]: () => jsonResponse({ ...stored, ...ARCHIVED }),
      },
      [memberUpdate],
      presets.generic,
    );

    const result = await adapter.updateMany(replaced, ids(1), ARCHIVED);

    expect(result.succeeded).toEqual([1]);
    const sent = requests.filter((request) => request.method === "POST");
    expect(sent.map((request) => JSON.parse(request.body))).toEqual([
      { title: "Lamp", status: "archived", category: CATEGORY_ID },
    ]);
  });

  it("should_send_only_the_change_when_the_update_route_is_partial", async () => {
    const partial = makeResource({
      writes: { update: { operation: "products.update", partial: true } },
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true }),
        makeField({ name: "status" }),
      ],
    });
    const { adapter, requests } = adapterFor(
      { [`PUT ${PRODUCTS}/1`]: () => jsonResponse({ id: 1, ...ARCHIVED }) },
      [],
    );

    await adapter.updateMany(partial, ids(1), ARCHIVED);

    expect(requests.map((request) => [request.method, JSON.parse(request.body)])).toEqual([
      ["PUT", ARCHIVED],
    ]);
  });

  it("should_delete_each_id_when_no_native_operation", async () => {
    const { adapter, requests } = adapterFor(
      {
        [`DELETE ${PRODUCTS}/1`]: () => new Response(null, { status: 204 }),
        [`DELETE ${PRODUCTS}/2`]: () => jsonResponse({ message: "In use." }, CONFLICT),
      },
      [],
    );

    const result = await adapter.deleteMany(products, ids(1, 2));

    expect(requests.map((r) => r.method)).toEqual(["DELETE", "DELETE"]);
    expect(result.succeeded).toEqual([1]);
    expect(result.failed.map(({ id, error }) => [id, error.kind])).toEqual([[2, "conflict"]]);
  });

  it("should_keep_at_most_six_requests_in_flight_when_fanning_out", async () => {
    const { adapter, state } = instrumentedAdapter(() => new Response(null, { status: 204 }));

    const result = await adapter.deleteMany(products, { kind: "ids", ids: sequence(FANOUT_IDS) });

    expect(result.succeeded).toHaveLength(FANOUT_IDS);
    expect(state.peak).toBe(FANOUT_CONCURRENCY);
  });

  it("should_separate_unconfirmed_from_unsent_ids_when_signal_aborts_during_fan_out", async () => {
    const controller = new AbortController();
    const abortingId = 3;
    const adapter = abortingAdapter(controller, abortingId);

    const result = await adapter.deleteMany(
      products,
      { kind: "ids", ids: sequence(FANOUT_IDS) },
      { signal: controller.signal },
    );

    expect(result.succeeded).toEqual([abortingId]);
    expect(result.unconfirmed.map(({ id, error }) => [id, error.delivery])).toEqual([
      [1, "sent"],
      [2, "sent"],
    ]);
    const abortedBeforeFetch = sequence(FANOUT_CONCURRENCY).slice(abortingId);
    const neverStarted = sequence(FANOUT_IDS).slice(FANOUT_CONCURRENCY);
    expect(result.failed.map(({ id, error }) => [id, error.message, error.delivery])).toEqual([
      ...abortedBeforeFetch.map((id) => [id, ABORTED, "notSent"]),
      ...neverStarted.map((id) => [id, NOT_SENT, "notSent"]),
    ]);
  });

  it("should_fail_only_that_id_when_its_headers_cannot_be_prepared", async () => {
    let headerCalls = 0;
    const others = sequence(FANOUT_IDS).slice(1);
    const routes = Object.fromEntries(
      others.map((id) => [`DELETE ${PRODUCTS}/${id}`, () => new Response(null, { status: 204 })]),
    );
    const adapter = createRestAdapter(restConfig(), {
      mapping: "laravel",
      fetch: fakeFetch(routes).fetch,
      headers: () => {
        headerCalls += 1;
        if (headerCalls === 1) throw new TypeError("headers unavailable");
        return {};
      },
    });

    const result = await adapter.deleteMany(products, { kind: "ids", ids: sequence(FANOUT_IDS) });

    expect(result.succeeded).toEqual(others);
    expect(result.unconfirmed).toEqual([]);
    expect(result.failed.map(({ id, error }) => [id, error.delivery])).toEqual([[1, "notSent"]]);
  });

  it("should_stop_and_mark_the_rest_unsent_when_an_unexpected_error_occurs", async () => {
    const failure = new TypeError("adapter bug");
    const fake = fakeFetch({});
    const reader = createRestAdapter(restConfig(), { mapping: "laravel", fetch: fake.fetch });
    const deleted: Id[] = [];
    const context: BulkContext = {
      adapter: {
        ...reader,
        delete: async (_r, id) => {
          if (id === 1) throw failure;
          await nextMacrotask();
          deleted.push(id);
        },
      },
      mapping: presets.laravel,
      operations: [],
    };

    const result = await deleteMany(context, products, ids(...sequence(FANOUT_IDS)), undefined);

    const started = sequence(FANOUT_CONCURRENCY).slice(1);
    expect(result.succeeded).toEqual(started);
    expect(deleted).toEqual(started);
    expect(result.failed.map(({ id, error }) => [id, error.kind, error.message])).toEqual([
      [1, "server", "Bulk request failed unexpectedly"],
      ...sequence(FANOUT_IDS)
        .slice(FANOUT_CONCURRENCY)
        .map((id) => [id, "network", NOT_SENT]),
    ]);
    expect(result.failed[0]?.error.cause).toBe(failure);
  });

  it("should_sort_rows_by_delivery_when_responses_differ", async () => {
    const { adapter } = adapterFor(
      {
        [`PUT ${PRODUCTS}/1`]: () => jsonResponse({ id: 1 }),
        [`PUT ${PRODUCTS}/2`]: () => jsonResponse({ message: "Server error." }, SERVER_ERROR),
        [`PUT ${PRODUCTS}/3`]: () => jsonResponse({ message: "Timeout." }, GATEWAY_TIMEOUT),
        [`PUT ${PRODUCTS}/4`]: () => new Response("<html>", { status: 200 }),
      },
      [],
    );

    const result = await adapter.updateMany(products, ids(1, 2, 3, 4), ARCHIVED);

    expect(result.succeeded).toEqual([1]);
    expect(result.failed.map(({ id }) => id)).toEqual([2]);
    expect(result.unconfirmed.map(({ id }) => id)).toEqual([3, 4]);
  });

  it.each([
    [
      "updateMany",
      (adapter: Required<Omit<DataAdapter, "permissions">>, s: BulkSelection) =>
        adapter.updateMany(products, s, {}),
    ],
    [
      "deleteMany",
      (adapter: Required<Omit<DataAdapter, "permissions">>, s: BulkSelection) =>
        adapter.deleteMany(products, s),
    ],
  ])(
    "should_refuse_select_all_without_requests_when_%s_has_no_native_operation",
    async (_, run) => {
      const { adapter, requests } = adapterFor({}, []);

      const error = await rejection(run(adapter, matching({}, [EXCLUDED_ID])));

      expect([error.kind, error.message]).toEqual(["server", SELECT_ALL_REFUSAL]);
      expect(requests).toHaveLength(0);
    },
  );
});

describe("maxSelectable", () => {
  const limited: ResourceDef = makeResource({ bulk: { maxSelectable: MAX_SELECTABLE } });

  it.each([
    ["native", nativeOperations],
    ["fan-out", []],
  ])("should_reject_before_requests_when_%s_ids_exceed_limit", async (_, operations) => {
    const { adapter, requests } = adapterFor({}, operations);

    const error = await rejection(adapter.deleteMany(limited, ids(1, 2, 3)));

    expect(error.kind).toBe("validation");
    expect(requests).toHaveLength(0);
  });

  it("should_allow_selection_when_repeated_ids_stay_within_limit", async () => {
    const { adapter } = adapterFor({ [`POST ${BULK_DELETE_URL}`]: echoSucceeded() });

    const result = await adapter.deleteMany(limited, ids(1, 2, 1));

    expect(result.succeeded).toEqual([1, 2]);
  });

  it("should_reject_select_all_when_reported_count_exceeds_limit", async () => {
    const countUrl = `${PRODUCTS}?filter%5Bstatus%5D=draft&page=1&per_page=1`;
    const { adapter, requests } = adapterFor({
      [`GET ${countUrl}`]: () =>
        jsonResponse({ data: [{ id: 1 }], meta: { total: MATCHING_TOTAL } }),
    });
    const filters: Filter[] = [{ field: "status", op: "eq", value: "draft" }];

    const error = await rejection(adapter.deleteMany(limited, matching({ filters }, [1])));

    expect(error.kind).toBe("validation");
    expect(requests.map((r) => r.method)).toEqual(["GET"]);
  });

  it("should_subtract_excluded_ids_when_counting_select_all", async () => {
    const countUrl = `${PRODUCTS}?page=1&per_page=1`;
    const { adapter, requests } = adapterFor({
      [`GET ${countUrl}`]: () =>
        jsonResponse({ data: [{ id: 1 }], meta: { total: MATCHING_TOTAL } }),
      [`POST ${BULK_DELETE_URL}`]: () => jsonResponse({ succeeded: [3, 4], failed: [] }),
    });

    await adapter.deleteMany(limited, matching({}, [1, 2]));

    expect(requests.map((r) => r.method)).toEqual(["GET", "POST"]);
  });

  it("should_refuse_select_all_without_requests_when_api_cannot_count", async () => {
    const mapping: RestQueryMapping = { ...presets.laravel, response: { itemsPath: "data" } };
    const { adapter, requests } = adapterFor({}, nativeOperations, mapping);

    const error = await rejection(adapter.deleteMany(limited, matching({})));

    expect(error.kind).toBe("validation");
    expect(requests).toHaveLength(0);
  });

  it("should_refuse_select_all_before_posting_when_count_response_lacks_total", async () => {
    const { adapter, requests } = adapterFor({
      [`GET ${PRODUCTS}?page=1&per_page=1`]: () => jsonResponse({ data: [], meta: {} }),
    });

    const error = await rejection(adapter.deleteMany(limited, matching({})));

    expect(error.kind).toBe("validation");
    expect(requests.map((r) => r.method)).toEqual(["GET"]);
  });
});
