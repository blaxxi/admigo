import { describe, expect, it, vi } from "vitest";
import type { AdapterCapabilities, DataAdapter } from "../../src/adapter/index.js";
import { AdminError, createAdmin, resolveConfig } from "../../src/index.js";
import type { AdminResource, ListResult, Query } from "../../src/index.js";
import { FAKE_CAPABILITIES, fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const STATUSES = ["pending", "paid", "shipped"];
const ORDERS = makeResource({
  name: "orders",
  path: "/orders",
  fields: [
    makeField({ name: "id", type: "integer" }),
    makeField({ name: "status", type: "enum", enumValues: STATUSES }),
    makeField({ name: "gift", type: "boolean" }),
    makeField({ name: "total", type: "money" }),
    makeField({ name: "placed_on", type: "date" }),
    makeField({ name: "note", type: "string" }),
  ],
});
const MANY_VALUES = Array.from({ length: 13 }, (_, index) => `step-${index}`);
const WIDE = makeResource({
  name: "orders",
  path: "/orders",
  fields: [makeField({ name: "stage", type: "enum", enumValues: MANY_VALUES })],
});
const TOTALS: Readonly<Record<string, number>> = { pending: 4, paid: 11, shipped: 7 };
const ALL_RECORDS = 22;
const PAID_FILTER = { field: "customer_id", op: "eq", value: 9 } as const;
const UNSUPPORTED_NOT_SENT: unknown = expect.objectContaining({
  kind: "unsupported",
  delivery: "notSent",
});

function statusOf(query: Query): string | undefined {
  const filter = query.filters.find((f) => f.field === "status");
  return filter === undefined ? undefined : String(filter.value);
}

function countingList(query: Query): Promise<ListResult> {
  const status = statusOf(query);
  return Promise.resolve({ items: [], total: status === undefined ? ALL_RECORDS : TOTALS[status] });
}

function ordersOf(adapter: DataAdapter, def = ORDERS): AdminResource {
  const config = resolveConfig(makeGenerated({ resources: [def] }));
  return createAdmin(config, { adapter }).resource(def.name);
}

function listQueries(calls: ReturnType<typeof fakeAdapter>["calls"]): Query[] {
  return calls.filter((call) => call.method === "list").map((call) => call.args[1] as Query);
}

describe("aggregate capability", () => {
  it("should_report_native_when_adapter_implements_aggregate", () => {
    const capabilities: AdapterCapabilities = { ...FAKE_CAPABILITIES, aggregate: "native" };
    const { adapter } = fakeAdapter({ capabilities: () => capabilities });
    const native: DataAdapter = { ...adapter, aggregate: () => Promise.resolve([]) };

    expect(ordersOf(native).capabilities().aggregate).toBe("native");
  });

  it("should_report_counts_when_adapter_lacks_aggregate_but_lists_have_totals", () => {
    const capabilities: AdapterCapabilities = { ...FAKE_CAPABILITIES, aggregate: "native" };
    const { adapter } = fakeAdapter({ capabilities: () => capabilities });

    expect(ordersOf(adapter).capabilities().aggregate).toBe("counts");
  });

  it("should_report_none_when_lists_have_no_totals", () => {
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, total: false }),
    });

    expect(ordersOf(adapter).capabilities().aggregate).toBe("none");
  });

  it("should_report_none_when_adapter_opts_out_of_aggregates", () => {
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "none" }),
    });

    expect(ordersOf(adapter).capabilities().aggregate).toBe("none");
  });
});

describe("native aggregate", () => {
  it("should_pass_request_and_signal_to_adapter_when_native", async () => {
    const buckets = [{ key: "2026-11-01", value: 3 }];
    const seen: unknown[] = [];
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
    });
    const native: DataAdapter = {
      ...adapter,
      aggregate: (_def, request, opts) => {
        seen.push(request, opts?.signal);
        return Promise.resolve(buckets);
      },
    };
    const request = {
      metric: { fn: "sum", field: "total" },
      groupBy: { field: "placed_on", bucket: "day" },
    } as const;
    const { signal } = new AbortController();

    const result = await ordersOf(native).aggregate(request, { signal });

    expect(result).toEqual(buckets);
    expect(seen).toEqual([request, signal]);
  });

  it("should_reject_not_found_without_calling_adapter_when_field_is_unknown", async () => {
    let called = false;
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
    });
    const native: DataAdapter = {
      ...adapter,
      aggregate: () => {
        called = true;
        return Promise.resolve([]);
      },
    };

    const pending = ordersOf(native).aggregate({ metric: { fn: "sum", field: "missing" } });

    await expect(pending).rejects.toEqual(
      expect.objectContaining({ kind: "notFound", delivery: "notSent" }),
    );
    expect(called).toBe(false);
  });

  it("should_report_no_hour_buckets_unless_the_adapter_offers_them", () => {
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native", hourBuckets: true }),
    });
    const native = { ...adapter, aggregate: () => Promise.resolve([]) };

    expect(ordersOf(native).capabilities().hourBuckets).toBe(true);
    expect(ordersOf(adapter).capabilities().hourBuckets).toBe(false);
  });

  it("should_reject_without_calling_adapter_when_bucket_is_on_a_non_date_field", async () => {
    let called = false;
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
    });
    const native: DataAdapter = {
      ...adapter,
      aggregate: () => {
        called = true;
        return Promise.resolve([]);
      },
    };

    const pending = ordersOf(native).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status", bucket: "day" },
    });

    await expect(pending).rejects.toBeInstanceOf(AdminError);
    expect(called).toBe(false);
  });

  it("should_reject_without_calling_adapter_when_sum_has_no_field", async () => {
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
    });
    const native: DataAdapter = { ...adapter, aggregate: () => Promise.resolve([]) };

    await expect(ordersOf(native).aggregate({ metric: { fn: "sum" } })).rejects.toBeInstanceOf(
      AdminError,
    );
  });
});

describe("aggregate fallback through list totals", () => {
  it("should_count_lists_when_native_count_is_unsupported_before_sending", async () => {
    const { adapter, calls } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
      list: (_def, query) => countingList(query),
    });
    const native: DataAdapter = {
      ...adapter,
      aggregate: async () => {
        throw new AdminError("unsupported", "Metric not declared", { delivery: "notSent" });
      },
    };
    const { signal } = new AbortController();
    const opts = { signal, meta: { tenant: "shop" } };
    expect(
      await ordersOf(native).aggregate({ metric: { fn: "count" }, filters: [PAID_FILTER] }, opts),
    ).toEqual([{ key: null, value: 22 }]);
    expect(listQueries(calls)).toEqual([
      { filters: [PAID_FILTER], sort: [], page: { kind: "offset", page: 1, perPage: 1 } },
    ]);
    expect(calls.find((call) => call.method === "list")?.args[2]).toMatchObject(opts);
  });

  it("should_count_groups_when_native_grouping_is_unsupported_before_sending", async () => {
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
      list: (_def, query) => countingList(query),
    });
    const native: DataAdapter = {
      ...adapter,
      aggregate: async () => {
        throw new AdminError("unsupported", "Grouping not declared", { delivery: "notSent" });
      },
    };
    expect(
      await ordersOf(native).aggregate({ metric: { fn: "count" }, groupBy: { field: "status" } }),
    ).toEqual([
      { key: "pending", value: 4 },
      { key: "paid", value: 11 },
      { key: "shipped", value: 7 },
    ]);
  });

  it.each([
    new AdminError("unsupported", "Sent", { delivery: "sent" }),
    new AdminError("unsupported", "Answered", { delivery: "answered" }),
    new AdminError("forbidden", "Denied", { delivery: "notSent" }),
    new Error("Unexpected failure"),
  ])("should_preserve_native_failure_when_count_cannot_safely_fall_back_%s", async (error) => {
    const { adapter, calls } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native" }),
    });
    const native: DataAdapter = {
      ...adapter,
      aggregate: async () => {
        throw error;
      },
    };
    await expect(ordersOf(native).aggregate({ metric: { fn: "count" } })).rejects.toBe(error);
    expect(listQueries(calls)).toEqual([]);
  });

  it.each([false, true])(
    "should_preserve_unsupported_when_count_fallback_is_ineligible_%s",
    async (total) => {
      const error = new AdminError("unsupported", "Metric not declared", { delivery: "notSent" });
      const { adapter, calls } = fakeAdapter({
        capabilities: () => ({ ...FAKE_CAPABILITIES, aggregate: "native", total }),
      });
      const native: DataAdapter = {
        ...adapter,
        aggregate: async () => {
          throw error;
        },
      };
      await expect(
        ordersOf(native).aggregate({
          metric: total ? { fn: "sum", field: "total" } : { fn: "count" },
        }),
      ).rejects.toBe(error);
      expect(listQueries(calls)).toEqual([]);
    },
  );

  it("should_count_each_enum_value_with_one_list_per_value_when_no_endpoint", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    const buckets = await ordersOf(adapter).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
      filters: [PAID_FILTER],
    });

    expect(buckets).toEqual(STATUSES.map((status) => ({ key: status, value: TOTALS[status] })));
    const queries = listQueries(calls);
    expect(queries).toHaveLength(STATUSES.length);
    expect(queries.map((query) => query.filters)).toEqual(
      STATUSES.map((status) => [PAID_FILTER, { field: "status", op: "eq", value: status }]),
    );
    expect(queries.every((query) => query.sort.length === 0)).toBe(true);
    expect(queries[0]?.page).toEqual({ kind: "offset", page: 1, perPage: 1 });
  });

  it("should_count_boolean_groups_as_true_and_false", async () => {
    const { adapter, calls } = fakeAdapter({
      list: () => Promise.resolve({ items: [], total: 1 }),
    });

    const buckets = await ordersOf(adapter).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "gift" },
    });

    expect(buckets.map((bucket) => bucket.key)).toEqual(["true", "false"]);
    expect(listQueries(calls).map((query) => query.filters[0]?.value)).toEqual([true, false]);
  });

  it("should_count_all_records_with_one_request_when_ungrouped", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    const buckets = await ordersOf(adapter).aggregate({ metric: { fn: "count" } });

    expect(buckets).toEqual([{ key: null, value: ALL_RECORDS }]);
    expect(listQueries(calls)).toHaveLength(1);
  });

  it("should_page_by_cursor_when_lists_use_cursors", async () => {
    const { adapter, calls } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, cursor: true }),
      list: (_def, query) => countingList(query),
    });

    await ordersOf(adapter).aggregate({ metric: { fn: "count" } });

    expect(listQueries(calls)[0]?.page).toEqual({ kind: "cursor", first: 1 });
  });

  it.each([
    ["a time series", { metric: { fn: "count" }, groupBy: { field: "placed_on", bucket: "day" } }],
    ["a sum", { metric: { fn: "sum", field: "total" } }],
    ["a non-enum group", { metric: { fn: "count" }, groupBy: { field: "note" } }],
  ] as const)("should_reject_unsupported_without_requests_when_asking_%s", async (_, request) => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    await expect(ordersOf(adapter).aggregate(request)).rejects.toEqual(UNSUPPORTED_NOT_SENT);
    expect(listQueries(calls)).toHaveLength(0);
  });

  it("should_reject_unsupported_without_requests_when_groups_exceed_the_cap", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    const pending = ordersOf(adapter, WIDE).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "stage" },
    });

    await expect(pending).rejects.toEqual(UNSUPPORTED_NOT_SENT);
    expect(listQueries(calls)).toHaveLength(0);
  });

  it("should_reject_unsupported_when_lists_cannot_filter_by_equality", async () => {
    const { adapter } = fakeAdapter({
      capabilities: () => ({ ...FAKE_CAPABILITIES, filterOps: ["in"] }),
    });

    const pending = ordersOf(adapter).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
    });

    await expect(pending).rejects.toEqual(UNSUPPORTED_NOT_SENT);
  });

  it("should_reject_unsupported_without_requests_when_an_imported_list_cannot_filter_the_group", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });
    const imported = { ...ORDERS, origin: "openapi" as const };

    const pending = ordersOf(adapter, imported).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
    });

    await expect(pending).rejects.toEqual(UNSUPPORTED_NOT_SENT);
    expect(listQueries(calls)).toHaveLength(0);
  });

  it("should_count_groups_of_an_imported_list_when_the_group_field_filters_by_equality", async () => {
    const { adapter } = fakeAdapter({ list: (_def, query) => countingList(query) });
    const imported = {
      ...ORDERS,
      origin: "openapi" as const,
      fields: ORDERS.fields.map((field) =>
        field.name === "status" ? { ...field, filterOps: ["eq" as const] } : field,
      ),
    };

    const buckets = await ordersOf(adapter, imported).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
    });

    expect(buckets).toEqual(STATUSES.map((status) => ({ key: status, value: TOTALS[status] })));
  });

  it("should_reject_server_error_when_a_list_answers_without_total", async () => {
    const { adapter } = fakeAdapter({ list: () => Promise.resolve({ items: [] }) });

    const pending = ordersOf(adapter).aggregate({ metric: { fn: "count" } });

    await expect(pending).rejects.toEqual(expect.objectContaining({ kind: "server" }));
  });

  it("should_abort_the_other_counts_when_one_count_fails", async () => {
    const aborted: string[] = [];
    const failure = new AdminError("server", "Boom", { delivery: "answered" });
    const { adapter } = fakeAdapter({
      list: (_def, query, opts) => {
        const status = statusOf(query) ?? "";
        if (status === "pending") return Promise.reject(failure);
        return new Promise((_resolve, reject) => {
          opts?.signal?.addEventListener("abort", () => {
            aborted.push(status);
            reject(new AdminError("network", "Request aborted"));
          });
        });
      },
    });

    const pending = ordersOf(adapter).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
    });

    await expect(pending).rejects.toBe(failure);
    expect(aborted.sort()).toEqual(["paid", "shipped"]);
  });

  it("should_abort_every_count_when_the_caller_aborts", async () => {
    const controller = new AbortController();
    const aborted: string[] = [];
    const { adapter, calls } = fakeAdapter({
      list: (_def, query, opts) =>
        new Promise((_resolve, reject) => {
          opts?.signal?.addEventListener("abort", () => {
            aborted.push(statusOf(query) ?? "");
            reject(new AdminError("network", "Request aborted"));
          });
        }),
    });

    const pending = ordersOf(adapter).aggregate(
      { metric: { fn: "count" }, groupBy: { field: "status" } },
      { signal: controller.signal },
    );
    await vi.waitFor(() => expect(listQueries(calls)).toHaveLength(STATUSES.length));
    controller.abort();

    await expect(pending).rejects.toEqual(expect.objectContaining({ kind: "network" }));
    expect(aborted.sort()).toEqual(["paid", "pending", "shipped"]);
  });

  it("should_send_no_counts_when_the_caller_aborted_before", async () => {
    const controller = new AbortController();
    controller.abort();
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    const pending = ordersOf(adapter).aggregate(
      { metric: { fn: "count" }, groupBy: { field: "status" } },
      { signal: controller.signal },
    );

    await expect(pending).rejects.toEqual(
      expect.objectContaining({ kind: "network", delivery: "notSent" }),
    );
    expect(listQueries(calls)).toHaveLength(0);
  });
});

describe("filters that pin the grouped field", () => {
  it("should_count_a_view_pinned_to_one_value_without_doubling_the_param", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    const buckets = await ordersOf(adapter).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
      filters: [{ field: "status", op: "eq", value: "paid" }],
    });

    expect(buckets).toEqual([
      { key: "pending", value: 0 },
      { key: "paid", value: TOTALS["paid"] },
      { key: "shipped", value: 0 },
    ]);
    expect(listQueries(calls).map((query) => query.filters)).toEqual([
      [{ field: "status", op: "eq", value: "paid" }],
    ]);
  });

  it("should_narrow_a_view_pinned_to_several_values", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    await ordersOf(adapter).aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
      filters: [{ field: "status", op: "in", value: ["pending", "paid"] }],
    });

    expect(listQueries(calls).map((query) => query.filters)).toEqual([
      [{ field: "status", op: "eq", value: "pending" }],
      [{ field: "status", op: "eq", value: "paid" }],
    ]);
  });

  it("should_answer_an_empty_list_without_a_request_when_filters_contradict", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    const result = await ordersOf(adapter).list({
      filters: [
        { field: "status", op: "eq", value: "paid" },
        { field: "status", op: "eq", value: "shipped" },
      ],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 1 },
    });

    expect(result).toEqual({ items: [], total: 0 });
    expect(listQueries(calls)).toEqual([]);
  });

  it("should_send_one_filter_when_the_same_value_is_pinned_twice", async () => {
    const { adapter, calls } = fakeAdapter({ list: (_def, query) => countingList(query) });

    await ordersOf(adapter).list({
      filters: [
        { field: "status", op: "in", value: ["paid", "shipped"] },
        { field: "status", op: "eq", value: "paid" },
      ],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 1 },
    });

    expect(listQueries(calls).map((query) => query.filters)).toEqual([
      [{ field: "status", op: "eq", value: "paid" }],
    ]);
  });
});
