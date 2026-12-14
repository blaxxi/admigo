import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AdapterCapabilities,
  AdapterRequestOptions,
  DataAdapter,
} from "../../src/adapter/index.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { parseConfigOverrides } from "../../src/config/parse.js";
import { AdminError } from "../../src/errors.js";
import {
  GLOBAL_SEARCH_DEADLINE_MS,
  GLOBAL_SEARCH_LIMIT,
  MAX_GLOBAL_SEARCH_LIMIT,
} from "../../src/internal/limits.js";
import type { ListResult, Query, ResourceDef } from "../../src/model/index.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { globalSearch } from "../../src/admin/search.js";
import type { GlobalSearchEntry } from "../../src/admin/search.js";
import { createAdmin } from "../../src/index.js";
import { makeCatalog, makeField, makeGenerated, makeResource } from "../factories.js";

const TERM = "ann";
const CUSTOM_LIMIT = 8;
const SHORT_DEADLINE_MS = 100;
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;
const PRODUCTS = makeResource({ name: "products", path: "/products" });
const CUSTOMERS = makeResource({ name: "customers", path: "/customers" });
const ORDERS = makeResource({ name: "orders", path: "/orders" });
const SEARCHABLE: AdapterCapabilities = {
  getMany: "filterIn",
  bulk: "fanout",
  selectAllMatching: false,
  search: true,
  cursor: false,
  total: false,
};

type Lister = (query: Query, opts: AdapterRequestOptions | undefined) => Promise<ListResult>;

interface StubAdapter {
  readonly adapter: DataAdapter;
  readonly calls: { readonly resource: string; readonly query: Query }[];
}

function rows(...records: Record<string, unknown>[]): ListResult {
  return { items: records, total: records.length };
}

function stubAdapter(
  listers: Record<string, Lister>,
  capabilities: Record<string, Partial<AdapterCapabilities>> = {},
): StubAdapter {
  const calls: { resource: string; query: Query }[] = [];
  const adapter: DataAdapter = {
    capabilities: (r) => ({ ...SEARCHABLE, ...capabilities[r.name] }),
    list(r, query, opts) {
      calls.push({ resource: r.name, query });
      return listers[r.name]!(query, opts);
    },
  } as DataAdapter;
  return { adapter, calls };
}

function entry(
  resource: ResourceDef,
  overrides: Partial<GlobalSearchEntry> = {},
): GlobalSearchEntry {
  return { resource, title: "name", limit: GLOBAL_SEARCH_LIMIT, ...overrides };
}

function hangsUntilAborted(_query: Query, opts: AdapterRequestOptions | undefined) {
  return new Promise<ListResult>((_resolve, reject) => {
    opts?.signal?.addEventListener("abort", () => reject(opts.signal?.reason), { once: true });
  });
}

describe("globalSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should_return_hits_in_entry_order_then_backend_order_when_all_resources_answer", async () => {
    const { adapter } = stubAdapter({
      products: async () => rows({ id: 1, name: "P1" }, { id: 2, name: "P2" }),
      customers: async () => rows({ id: 3, name: "C1" }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS), entry(CUSTOMERS)], TERM, {});

    expect(result.hits.map((h) => [h.resource, h.id, h.title])).toEqual([
      ["products", 1, "P1"],
      ["products", 2, "P2"],
      ["customers", 3, "C1"],
    ]);
    expect(result.failed).toEqual([]);
  });

  it("should_leave_out_a_record_without_an_id", async () => {
    const { adapter } = stubAdapter({
      products: () => Promise.resolve(rows({ id: "", name: "Anna" }, { id: 2, name: "Ann" })),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM);

    expect(result.hits.map((hit) => hit.id)).toEqual([2]);
  });

  it("should_title_a_hit_with_the_first_filled_translation_when_the_title_is_localized", async () => {
    const { adapter } = stubAdapter({
      products: async () => rows({ id: 1, name: { en: " ", de: "Tischleuchte", ru: "Лампа" } }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(result.hits.map((hit) => hit.title)).toEqual(["Tischleuchte"]);
  });

  it("should_keep_entry_order_when_a_later_resource_answers_first", async () => {
    const { adapter } = stubAdapter({
      products: () =>
        new Promise((resolve) => setTimeout(() => resolve(rows({ id: 1, name: "P1" })), 50)),
      customers: async () => rows({ id: 2, name: "C1" }),
    });

    const pending = globalSearch(adapter, [entry(PRODUCTS), entry(CUSTOMERS)], TERM, {});
    await vi.advanceTimersByTimeAsync(50);
    const result = await pending;

    expect(result.hits.map((h) => h.resource)).toEqual(["products", "customers"]);
  });

  it("should_send_the_search_term_with_an_offset_page_of_the_entry_limit", async () => {
    const { adapter, calls } = stubAdapter({ products: async () => rows() });

    await globalSearch(adapter, [entry(PRODUCTS, { limit: CUSTOM_LIMIT })], `  ${TERM}  `, {});

    expect(calls).toHaveLength(1);
    expect(calls[0]!.query).toEqual({
      filters: [],
      sort: [],
      search: TERM,
      page: { kind: "offset", page: 1, perPage: CUSTOM_LIMIT },
    });
  });

  it("should_filter_the_title_field_when_the_adapter_cannot_search", async () => {
    const titled = makeResource({
      name: "tasks",
      fields: [
        makeField({ name: "id" }),
        makeField({ name: "name", filterOps: ["eq", "contains"] }),
      ],
    });
    const { adapter, calls } = stubAdapter(
      { tasks: async () => rows({ id: 1, name: "Gradebook export" }) },
      { tasks: { search: false } },
    );

    const result = await globalSearch(adapter, [entry(titled)], TERM, {});

    expect(calls[0]!.query).toEqual({
      filters: [{ field: "name", op: "contains", value: TERM }],
      sort: [],
      page: { kind: "offset", page: 1, perPage: GLOBAL_SEARCH_LIMIT },
    });
    expect(result.hits.map((hit) => hit.title)).toEqual(["Gradebook export"]);
  });

  it("should_match_the_title_exactly_when_the_field_allows_only_equality", async () => {
    const coded = makeResource({
      name: "trips",
      fields: [makeField({ name: "id" }), makeField({ name: "reference", filterOps: ["eq"] })],
    });
    const { adapter, calls } = stubAdapter(
      { trips: async () => rows() },
      { trips: { search: false } },
    );

    await globalSearch(adapter, [entry(coded, { title: "reference" })], "TR-19976", {});

    expect(calls[0]!.query.filters).toEqual([{ field: "reference", op: "eq", value: "TR-19976" }]);
  });

  it("should_skip_a_resource_when_it_can_neither_search_nor_filter_its_title", async () => {
    const { adapter, calls } = stubAdapter({}, { products: { search: false } });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(result).toEqual({ hits: [], failed: [] });
    expect(calls).toEqual([]);
  });

  it("should_request_a_cursor_page_when_the_adapter_paginates_by_cursor", async () => {
    const { adapter, calls } = stubAdapter(
      { products: async () => rows() },
      { products: { cursor: true } },
    );

    await globalSearch(adapter, [entry(PRODUCTS, { limit: CUSTOM_LIMIT })], TERM, {});

    expect(calls[0]!.query.page).toEqual({ kind: "cursor", first: CUSTOM_LIMIT });
  });

  it("should_truncate_hits_to_the_limit_when_the_backend_ignores_the_page_size", async () => {
    const { adapter } = stubAdapter({
      products: async () => rows({ id: 1, name: "A" }, { id: 2, name: "B" }, { id: 3, name: "C" }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS, { limit: 2 })], TERM, {});

    expect(result.hits.map((h) => h.id)).toEqual([1, 2]);
  });

  it("should_use_the_configured_id_field_when_it_is_not_id", async () => {
    const keyed = makeResource({ name: "keyed", idField: "uuid" });
    const { adapter } = stubAdapter({ keyed: async () => rows({ uuid: "u-1", name: "K" }) });

    const result = await globalSearch(adapter, [entry(keyed)], TERM, {});

    expect(result.hits).toEqual([{ resource: "keyed", id: "u-1", title: "K" }]);
  });

  it("should_add_the_subtitle_when_it_is_configured_and_not_empty", async () => {
    const { adapter } = stubAdapter({
      products: async () => rows({ id: 1, name: "A", sku: "SKU-1" }, { id: 2, name: "B", sku: "" }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS, { subtitle: "sku" })], TERM, {});

    expect(result.hits).toEqual([
      { resource: "products", id: 1, title: "A", subtitle: "SKU-1" },
      { resource: "products", id: 2, title: "B" },
    ]);
  });

  it("should_use_the_record_id_as_title_when_the_title_field_is_empty", async () => {
    const { adapter } = stubAdapter({
      products: async () => rows({ id: 1, name: "" }, { id: 2, name: null }, { id: 3 }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(result.hits.map((h) => h.title)).toEqual(["1", "2", "3"]);
  });

  it("should_stringify_non_string_titles", async () => {
    const { adapter } = stubAdapter({ products: async () => rows({ id: 1, name: 42 }) });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(result.hits[0]!.title).toBe("42");
  });

  it("should_skip_records_without_a_usable_id", async () => {
    const { adapter } = stubAdapter({
      products: async () =>
        rows({ name: "no id" }, { id: null, name: "null id" }, { id: 4, name: "ok" }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(result.hits.map((h) => h.id)).toEqual([4]);
  });

  it("should_collect_a_failure_and_keep_other_hits_when_one_resource_errors", async () => {
    const failure = new AdminError("server", "Boom", { status: 500, delivery: "answered" });
    const { adapter } = stubAdapter({
      products: async () => {
        throw failure;
      },
      customers: async () => rows({ id: 1, name: "C1" }),
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS), entry(CUSTOMERS)], TERM, {});

    expect(result.hits.map((h) => h.resource)).toEqual(["customers"]);
    expect(result.failed).toEqual([{ resource: "products", error: failure }]);
  });

  it("should_wrap_a_non_admin_error_with_its_cause_when_a_resource_throws_it", async () => {
    const cause = new TypeError("bad");
    const { adapter } = stubAdapter({
      products: async () => {
        throw cause;
      },
    });

    const result = await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(result.failed[0]!.error).toBeInstanceOf(AdminError);
    expect(result.failed[0]!.error.cause).toBe(cause);
  });

  it("should_fail_only_the_slow_resource_when_it_exceeds_the_default_deadline", async () => {
    const { adapter } = stubAdapter({
      products: hangsUntilAborted,
      customers: async () => rows({ id: 1, name: "C1" }),
    });

    const pending = globalSearch(adapter, [entry(PRODUCTS), entry(CUSTOMERS)], TERM, {});
    await vi.advanceTimersByTimeAsync(GLOBAL_SEARCH_DEADLINE_MS);
    const result = await pending;

    expect(result.hits.map((h) => h.resource)).toEqual(["customers"]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]!.resource).toBe("products");
    expect(result.failed[0]!.error.kind).toBe("network");
    expect(result.failed[0]!.error.message).toBe("Search timed out");
    expect(result.failed[0]!.error.delivery).toBe("sent");
  });

  it("should_use_the_given_deadline_when_deadlineMs_is_set", async () => {
    const { adapter } = stubAdapter({ products: hangsUntilAborted });

    const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, {
      deadlineMs: SHORT_DEADLINE_MS,
    });
    await vi.advanceTimersByTimeAsync(SHORT_DEADLINE_MS);
    const result = await pending;

    expect(result.failed.map((f) => f.resource)).toEqual(["products"]);
  });

  it("should_time_out_when_the_adapter_ignores_the_abort_signal", async () => {
    const { adapter } = stubAdapter({ products: () => new Promise<ListResult>(() => undefined) });

    const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, {});
    await vi.advanceTimersByTimeAsync(GLOBAL_SEARCH_DEADLINE_MS);
    const result = await pending;

    expect(result.failed[0]!.error.message).toBe("Search timed out");
  });

  it("should_pass_an_abortable_signal_to_every_list_call", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const { adapter } = stubAdapter({
      products: async (_q, opts) => {
        signals.push(opts?.signal);
        return rows();
      },
    });

    await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });

  it("should_reject_with_the_abort_error_when_the_caller_aborts", async () => {
    const controller = new AbortController();
    const { adapter } = stubAdapter({
      products: hangsUntilAborted,
      customers: async () => rows({ id: 1, name: "C1" }),
    });

    const pending = globalSearch(adapter, [entry(PRODUCTS), entry(CUSTOMERS)], TERM, {
      signal: controller.signal,
    });
    const assertion = expect(pending).rejects.toMatchObject({
      name: "AdminError",
      kind: "network",
      message: "Request aborted",
    });
    controller.abort();

    await assertion;
  });

  it("should_reject_without_requests_when_the_signal_is_already_aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { adapter, calls } = stubAdapter({ products: async () => rows() });

    const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, { signal: controller.signal });

    await expect(pending).rejects.toMatchObject({ kind: "network", delivery: "notSent" });
    expect(calls).toEqual([]);
  });

  it("should_not_leave_pending_timers_when_all_resources_answer", async () => {
    const { adapter } = stubAdapter({ products: async () => rows() });

    await globalSearch(adapter, [entry(PRODUCTS)], TERM, {});

    expect(vi.getTimerCount()).toBe(0);
  });

  it("should_fail_only_that_resource_when_its_capabilities_throw", async () => {
    const broken = new AdminError("server", "Broken capabilities");
    const { adapter } = stubAdapter({ customers: async () => rows({ id: 1, name: "C1" }) });
    const capabilities = adapter.capabilities;
    adapter.capabilities = (r) => {
      if (r.name === PRODUCTS.name) throw broken;
      return capabilities(r);
    };

    const result = await globalSearch(adapter, [entry(PRODUCTS), entry(CUSTOMERS)], TERM, {});

    expect(result).toEqual({
      hits: [{ resource: "customers", id: 1, title: "C1" }],
      failed: [{ resource: "products", error: broken }],
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("should_not_leave_pending_timers_when_a_resource_times_out", async () => {
    const { adapter } = stubAdapter({ products: hangsUntilAborted });

    const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, {});
    await vi.advanceTimersByTimeAsync(GLOBAL_SEARCH_DEADLINE_MS);
    await pending;

    expect(vi.getTimerCount()).toBe(0);
  });

  it("should_remove_its_abort_listener_and_timers_when_the_caller_aborts", async () => {
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, "removeEventListener");
    const { adapter } = stubAdapter({ products: hangsUntilAborted });

    const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, { signal: controller.signal });
    const assertion = expect(pending).rejects.toMatchObject({ kind: "network" });
    controller.abort();
    await assertion;

    expect(removed).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("should_ignore_a_late_answer_after_the_deadline", async () => {
    let answer: (result: ListResult) => void = () => undefined;
    const { adapter } = stubAdapter({
      products: () => new Promise<ListResult>((resolve) => (answer = resolve)),
    });

    const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, {});
    await vi.advanceTimersByTimeAsync(GLOBAL_SEARCH_DEADLINE_MS);
    answer(rows({ id: 1, name: "Late" }));
    const result = await pending;

    expect(result.hits).toEqual([]);
    expect(result.failed).toEqual([
      { resource: "products", error: expect.objectContaining({ message: "Search timed out" }) },
    ]);
  });

  it.each([Number.POSITIVE_INFINITY, Number.NaN, 0, -1, MAX_TIMER_DELAY_MS + 1, 1.5])(
    "should_reject_without_requests_when_deadlineMs_is_%s",
    async (deadlineMs) => {
      const { adapter, calls } = stubAdapter({ products: async () => rows() });

      const pending = globalSearch(adapter, [entry(PRODUCTS)], TERM, { deadlineMs });

      await expect(pending).rejects.toMatchObject({ kind: "validation", delivery: "notSent" });
      expect(calls).toEqual([]);
    },
  );

  it.each([
    [0, 1],
    [-3, 1],
    [Number.NaN, GLOBAL_SEARCH_LIMIT],
    [2.7, 2],
  ])("should_request_a_valid_page_size_when_a_hand_built_limit_is_%s", async (limit, perPage) => {
    const { adapter, calls } = stubAdapter({ products: async () => rows() });

    await globalSearch(adapter, [entry(PRODUCTS, { limit })], TERM);

    expect(calls[0]?.query.page).toEqual({ kind: "offset", page: 1, perPage });
  });

  it("should_cap_the_page_size_at_the_maximum_when_a_hand_built_entry_exceeds_it", async () => {
    const { adapter, calls } = stubAdapter({ products: async () => rows() });

    await globalSearch(adapter, [entry(PRODUCTS, { limit: MAX_GLOBAL_SEARCH_LIMIT + 1 })], TERM);

    expect(calls[0]?.query.page).toEqual({
      kind: "offset",
      page: 1,
      perPage: MAX_GLOBAL_SEARCH_LIMIT,
    });
  });

  it.each(["", "a", " a ", "  "])(
    "should_return_nothing_without_requests_when_the_term_is_%j",
    async (term) => {
      const { adapter, calls } = stubAdapter({ products: async () => rows() });

      const result = await globalSearch(adapter, [entry(PRODUCTS)], term, {});

      expect(result).toEqual({ hits: [], failed: [] });
      expect(calls).toEqual([]);
    },
  );
});

describe("Admin.search", () => {
  function searchAdmin(
    settings: Record<string, unknown>,
    listers: Record<string, Lister>,
    capabilities: Record<string, Partial<AdapterCapabilities>> = {},
  ) {
    const generated = makeGenerated({ resources: [PRODUCTS, CUSTOMERS, ORDERS] });
    const config = resolveConfig(generated, { resources: settings });
    const stub = stubAdapter(listers, capabilities);
    return { admin: createAdmin(config, { adapter: stub.adapter }), ...stub };
  }

  it("should_search_only_capable_opted_in_resources_when_searching", async () => {
    const { admin, calls } = searchAdmin(
      {
        customers: { globalSearch: { title: "name", subtitle: "email" } },
        products: { globalSearch: { title: "name", limit: CUSTOM_LIMIT } },
        orders: { globalSearch: { title: "number" } },
      },
      {
        products: async () => rows({ id: 1, name: "P1" }),
        customers: async () => rows({ id: 2, name: "C1", email: "c@example.com" }),
      },
      { orders: { search: false } },
    );

    const result = await admin.search(TERM);

    expect(calls.map((call) => [call.resource, call.query.page])).toEqual([
      ["products", { kind: "offset", page: 1, perPage: CUSTOM_LIMIT }],
      ["customers", { kind: "offset", page: 1, perPage: GLOBAL_SEARCH_LIMIT }],
    ]);
    expect(result).toEqual({
      hits: [
        { resource: "products", id: 1, title: "P1" },
        { resource: "customers", id: 2, title: "C1", subtitle: "c@example.com" },
      ],
      failed: [],
    });
  });

  it("should_skip_resource_whose_list_operation_lacks_search", async () => {
    const { admin, calls } = searchAdmin(
      {
        products: { globalSearch: { title: "name" } },
        orders: { globalSearch: { title: "number" }, search: false },
      },
      { products: async () => rows({ id: 1, name: "P1" }) },
    );

    const result = await admin.search(TERM);

    expect(calls.map((call) => call.resource)).toEqual(["products"]);
    expect(result.failed).toEqual([]);
    expect(admin.resource("orders").capabilities().search).toBe(false);
    expect(admin.resource("products").capabilities().search).toBe(true);
  });

  it("should_search_a_resource_without_search_by_its_title_filter_when_the_title_allows_it", async () => {
    const generated = makeGenerated({
      resources: [
        makeResource({
          name: "routes",
          search: false,
          fields: [makeField({ name: "id" }), makeField({ name: "name", filterOps: ["contains"] })],
        }),
      ],
    });
    const config = resolveConfig(generated, {
      resources: { routes: { globalSearch: { title: "name" } } },
    });
    const stub = stubAdapter({ routes: async () => rows({ id: 1, name: "Munich to Lisbon" }) });

    const result = await createAdmin(config, { adapter: stub.adapter }).search("Lisbon");

    expect(result.hits.map((hit) => hit.title)).toEqual(["Munich to Lisbon"]);
  });

  it("should_report_unsupported_global_search_when_resource_lacks_search", () => {
    const resource = makeResource({ name: "orders", search: false, globalSearch: { title: "id" } });

    const issues = validateConfig(makeCatalog([resource]));

    expect(issues.map((issue) => issue.code)).toEqual(["globalSearch.unsupported"]);
  });

  it("should_skip_resources_that_did_not_opt_in", async () => {
    const { admin, calls } = searchAdmin({}, {});

    const result = await admin.search(TERM);

    expect(result).toEqual({ hits: [], failed: [] });
    expect(calls).toEqual([]);
  });

  it("should_keep_other_hits_when_one_resource_fails", async () => {
    const failure = new AdminError("server", "Boom", { status: 500, delivery: "answered" });
    const { admin } = searchAdmin(
      {
        products: { globalSearch: { title: "name" } },
        customers: { globalSearch: { title: "name" } },
      },
      {
        products: async () => {
          throw failure;
        },
        customers: async () => rows({ id: 1, name: "C1" }),
      },
    );

    const result = await admin.search(TERM);

    expect(result).toEqual({
      hits: [{ resource: "customers", id: 1, title: "C1" }],
      failed: [{ resource: "products", error: failure }],
    });
  });

  it("should_keep_other_hits_when_capabilities_of_one_resource_throw", async () => {
    const broken = new AdminError("server", "Broken capabilities");
    const { admin, adapter } = searchAdmin(
      {
        products: { globalSearch: { title: "name" } },
        customers: { globalSearch: { title: "name" } },
      },
      { customers: async () => rows({ id: 1, name: "C1" }) },
    );
    const capabilities = adapter.capabilities;
    adapter.capabilities = (r) => {
      if (r.name === PRODUCTS.name) throw broken;
      return capabilities(r);
    };

    const result = await admin.search(TERM);

    expect(result).toEqual({
      hits: [{ resource: "customers", id: 1, title: "C1" }],
      failed: [{ resource: "products", error: broken }],
    });
  });

  it("should_fail_not_sent_when_capabilities_throw_a_plain_error", async () => {
    const cause = new TypeError("no capabilities");
    const { admin, adapter, calls } = searchAdmin(
      { products: { globalSearch: { title: "name" } } },
      { products: async () => rows() },
    );
    adapter.capabilities = () => {
      throw cause;
    };

    const result = await admin.search(TERM);

    expect(result.hits).toEqual([]);
    expect(result.failed).toEqual([{ resource: "products", error: expect.any(AdminError) }]);
    expect(result.failed[0]?.error).toMatchObject({
      kind: "server",
      message: "Search failed",
      delivery: "notSent",
      cause,
    });
    expect(calls).toEqual([]);
  });

  it("should_reject_validation_not_sent_when_deadline_is_invalid", async () => {
    const { admin, calls } = searchAdmin(
      { products: { globalSearch: { title: "name" } } },
      { products: async () => rows() },
    );

    const pending = admin.search(TERM, { deadlineMs: 0 });

    await expect(pending).rejects.toMatchObject({ kind: "validation", delivery: "notSent" });
    expect(calls).toEqual([]);
  });

  it("should_return_empty_when_term_is_shorter_than_minimum", async () => {
    const { admin, calls } = searchAdmin(
      { products: { globalSearch: { title: "name" } } },
      { products: async () => rows() },
    );

    const result = await admin.search(" a ");

    expect(result).toEqual({ hits: [], failed: [] });
    expect(calls).toEqual([]);
  });
});

describe("globalSearch settings", () => {
  it.each([
    { title: "" },
    { title: "name", limit: 0 },
    { title: "name", limit: MAX_GLOBAL_SEARCH_LIMIT + 1 },
    { title: "name", limit: 1.5 },
    { title: "name", extra: true },
  ])("should_reject_settings_%j", (settings) => {
    expect(() =>
      resolveConfig(makeGenerated(), { resources: { products: { globalSearch: settings } } }),
    ).toThrow(AdminError);
  });

  it("should_accept_the_maximum_limit", () => {
    const settings = { title: "name", limit: MAX_GLOBAL_SEARCH_LIMIT };

    const parsed = parseConfigOverrides({ resources: { products: { globalSearch: settings } } });

    expect(parsed.resources?.products?.globalSearch).toEqual(settings);
  });
});

describe("validateConfig globalSearch", () => {
  const withFields = makeResource({
    name: "products",
    fields: [makeField({ name: "id" }), makeField({ name: "name" })],
    globalSearch: { title: "name" },
  });

  it("should_report_nothing_when_fields_exist_and_search_is_supported", () => {
    const { adapter } = stubAdapter({});

    expect(validateConfig(makeCatalog([withFields]), { adapter: adapter })).toEqual([]);
  });

  it("should_accept_a_resource_without_search_when_its_title_can_be_filtered", () => {
    const filterable = makeResource({
      ...withFields,
      search: false,
      fields: [makeField({ name: "id" }), makeField({ name: "name", filterOps: ["contains"] })],
    });

    expect(validateConfig(makeCatalog([filterable]))).toEqual([]);
  });

  it("should_report_the_resource_when_the_adapter_has_no_search", () => {
    const { adapter } = stubAdapter({}, { products: { search: false } });

    const issues = validateConfig(makeCatalog([withFields]), { adapter: adapter });

    expect(issues.map((i) => i.path)).toEqual(["resources.products.globalSearch"]);
  });

  it("should_report_unknown_title_and_subtitle_fields", () => {
    const resource = { ...withFields, globalSearch: { title: "nope", subtitle: "missing" } };

    const issues = validateConfig(makeCatalog([resource]));

    expect(issues.map((i) => i.path)).toEqual([
      "resources.products.globalSearch.title",
      "resources.products.globalSearch.subtitle",
    ]);
  });
});
