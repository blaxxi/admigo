import { describe, expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";
import type { AggregateRequest } from "../../src/model/index.js";
import { createAdmin } from "../../src/admin/create-admin.js";
import { resolveConfig } from "../../src/config/index.js";

const ORGANIZATION = "org-1";
const GROUP_LIMIT = "1001";
const inferred = introspectPostgrest(spec, { baseUrl: "https://teamflow.test" });
const tasks = inferred.config.resources.find((r) => r.name === "tasks")!;
const untenanted = Object.fromEntries(
  inferred.config.resources
    .filter((r) => !r.fields.some((f) => f.name === "organization_id"))
    .map((r) => [r.name, null]),
);

function setup(answer: unknown, options: PostgrestAdapterOptions = { aggregates: true }) {
  const requests: Request[] = [];
  const adapter = createPostgrestAdapter(inferred.config, {
    resources: inferred.resources,
    ...options,
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(answer);
    },
  });
  const sent = () => new URL(requests[0]!.url).searchParams;
  return { adapter, requests, sent };
}

async function aggregateOf(answer: unknown, request: AggregateRequest) {
  const { adapter, sent } = setup(answer);
  const buckets = await adapter.aggregate(tasks, request);
  return { buckets, params: sent() };
}

describe("PostgREST aggregate capability", () => {
  it("should_report_native_aggregates_when_the_option_is_enabled", () => {
    expect(setup([]).adapter.capabilities(tasks).aggregate).toBe("native");
  });

  it("should_keep_counted_aggregates_when_the_option_is_off", () => {
    expect(setup([], {}).adapter.capabilities(tasks).aggregate).toBe("counts");
  });

  it("should_follow_the_resource_override_when_it_disables_aggregates", () => {
    const { adapter } = setup([], {
      aggregates: true,
      resources: { tasks: { aggregates: false } },
    });
    expect(adapter.capabilities(tasks).aggregate).toBe("counts");
  });

  it("should_refuse_without_a_request_when_aggregates_are_off", async () => {
    const { adapter, requests } = setup([], {});
    await expect(adapter.aggregate(tasks, { metric: { fn: "count" } })).rejects.toMatchObject({
      kind: "unsupported",
      delivery: "notSent",
    });
    expect(requests).toHaveLength(0);
  });
});

describe("PostgREST aggregate requests", () => {
  it("should_group_by_the_column_when_a_count_is_grouped", async () => {
    const { buckets, params } = await aggregateOf(
      [
        { key: "done", value: 3 },
        { key: "todo", value: 5 },
      ],
      {
        metric: { fn: "count" },
        groupBy: { field: "status" },
        filters: [{ field: "estimate", op: "gte", value: 2 }],
      },
    );
    expect(Object.fromEntries(params)).toEqual({
      select: "key:status,value:count()",
      estimate: "gte.2",
      order: "status.asc",
      limit: GROUP_LIMIT,
    });
    expect(buckets).toEqual([
      { key: "done", value: 3 },
      { key: "todo", value: 5 },
    ]);
  });

  it("should_return_a_null_key_when_nothing_is_grouped", async () => {
    const { buckets, params } = await aggregateOf([{ value: "12.50" }], {
      metric: { fn: "sum", field: "estimate" },
    });
    expect(params.get("select")).toBe("value:estimate.sum()");
    expect(params.has("order")).toBe(false);
    expect(buckets).toEqual([{ key: null, value: 12.5 }]);
  });

  it("should_count_non_null_values_when_a_count_names_a_field", async () => {
    const { params } = await aggregateOf([{ value: 4 }], {
      metric: { fn: "count", field: "estimate" },
    });
    expect(params.get("select")).toBe("value:estimate.count()");
  });

  it("should_stringify_scalar_keys_when_groups_are_booleans_or_numbers", async () => {
    const { buckets } = await aggregateOf(
      [
        { key: true, value: 1 },
        { key: 2, value: 3 },
        { key: null, value: 4 },
      ],
      { metric: { fn: "count" }, groupBy: { field: "estimate" } },
    );
    expect(buckets).toEqual([
      { key: "true", value: 1 },
      { key: "2", value: 3 },
      { key: null, value: 4 },
    ]);
  });

  it("should_sum_to_zero_when_no_value_is_present", async () => {
    const { buckets } = await aggregateOf([{ value: null }], {
      metric: { fn: "sum", field: "estimate" },
    });
    expect(buckets).toEqual([{ key: null, value: 0 }]);
  });

  it("should_omit_the_bucket_when_an_average_has_no_values", async () => {
    const { buckets } = await aggregateOf([{ value: null }], {
      metric: { fn: "avg", field: "estimate" },
    });
    expect(buckets).toEqual([]);
  });

  it("should_cast_to_dates_and_sort_ascending_when_bucketed_by_day", async () => {
    const { buckets, params } = await aggregateOf(
      [
        { key: "2026-11-18", value: 2 },
        { key: "2026-11-02", value: 7 },
      ],
      { metric: { fn: "max", field: "estimate" }, groupBy: { field: "created_at", bucket: "day" } },
    );
    expect(params.get("select")).toBe("key:created_at::date,value:estimate.max()");
    expect(params.has("order")).toBe(false);
    expect(buckets).toEqual([
      { key: "2026-11-02", value: 7 },
      { key: "2026-11-18", value: 2 },
    ]);
  });

  it("should_refuse_hour_buckets_before_sending", async () => {
    const { adapter, requests } = setup([]);

    await expect(
      adapter.aggregate(tasks, {
        metric: { fn: "count" },
        groupBy: { field: "created_at", bucket: "hour" },
      }),
    ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
    expect(requests).toHaveLength(0);
    expect(adapter.capabilities(tasks).hourBuckets).toBeFalsy();
  });

  it("should_fold_days_into_monday_weeks_when_counting_by_week", async () => {
    const { buckets, params } = await aggregateOf(
      [
        { key: "2026-11-16", value: 1 },
        { key: "2026-11-15", value: 2 },
        { key: "2026-11-10", value: 3 },
        { key: "2026-11-22", value: 4 },
      ],
      { metric: { fn: "count" }, groupBy: { field: "created_at", bucket: "week" } },
    );
    expect(params.get("select")).toBe("key:created_at::date,value:count()");
    expect(buckets).toEqual([
      { key: "2026-11-09", value: 5 },
      { key: "2026-11-16", value: 5 },
    ]);
  });

  it("should_keep_the_extreme_when_folding_minimums_by_month", async () => {
    const { buckets } = await aggregateOf(
      [
        { key: "2026-10-31", value: 6 },
        { key: "2026-11-01", value: 4 },
        { key: "2026-11-30", value: 2 },
        { key: "2026-10-01", value: null },
      ],
      { metric: { fn: "min", field: "estimate" }, groupBy: { field: "due_on", bucket: "month" } },
    );
    expect(buckets).toEqual([
      { key: "2026-10-01", value: 6 },
      { key: "2026-11-01", value: 2 },
    ]);
  });

  it("should_average_exactly_when_folding_averages_by_week", async () => {
    const { buckets, params } = await aggregateOf(
      [
        { key: "2026-11-09", value: 10, n: 4 },
        { key: "2026-11-11", value: 2, n: 1 },
        { key: "2026-11-16", value: null, n: 0 },
      ],
      {
        metric: { fn: "avg", field: "estimate" },
        groupBy: { field: "created_at", bucket: "week" },
      },
    );
    expect(params.get("select")).toBe(
      "key:created_at::date,value:estimate.sum(),n:estimate.count()",
    );
    expect(buckets).toEqual([{ key: "2026-11-09", value: 2.4 }]);
  });

  it("should_add_the_tenant_filter_when_a_scope_is_configured", async () => {
    const { adapter, sent } = setup([{ value: 1 }], {
      aggregates: true,
      scope: {
        kind: "filter",
        field: "organization_id",
        value: ORGANIZATION,
        resources: untenanted,
      },
    });
    await adapter.aggregate(tasks, { metric: { fn: "count" } });
    expect(sent().get("organization_id")).toBe(`eq.${ORGANIZATION}`);
  });
});

describe("PostgREST aggregate refusals", () => {
  it.each<[string, AggregateRequest]>([
    ["a sum without a field", { metric: { fn: "sum" } }],
    ["a sum of text", { metric: { fn: "sum", field: "title" } }],
    ["an unknown metric field", { metric: { fn: "max", field: "missing" } }],
    ["an unknown group field", { metric: { fn: "count" }, groupBy: { field: "missing" } }],
    [
      "a time bucket of text",
      { metric: { fn: "count" }, groupBy: { field: "title", bucket: "day" } },
    ],
    [
      "an unknown filter",
      { metric: { fn: "count" }, filters: [{ field: "missing", op: "eq", value: 1 }] },
    ],
  ])("should_refuse_before_sending_when_the_request_has_%s", async (_, request) => {
    const { adapter, requests } = setup([]);
    await expect(adapter.aggregate(tasks, request)).rejects.toMatchObject({
      kind: "unsupported",
      delivery: "notSent",
    });
    expect(requests).toHaveLength(0);
  });

  it.each<[string, unknown, AggregateRequest]>([
    ["a non numeric value", [{ value: "many" }], { metric: { fn: "count" } }],
    ["an object body", { value: 1 }, { metric: { fn: "count" } }],
    [
      "an object key",
      [{ key: {}, value: 1 }],
      { metric: { fn: "count" }, groupBy: { field: "status" } },
    ],
    [
      "a key that is not a date",
      [{ key: "soon", value: 1 }],
      { metric: { fn: "count" }, groupBy: { field: "created_at", bucket: "week" } },
    ],
    [
      "a repeated group",
      [
        { key: "done", value: 1 },
        { key: "done", value: 2 },
      ],
      { metric: { fn: "count" }, groupBy: { field: "status" } },
    ],
    [
      "more groups than the limit",
      Array.from({ length: Number(GROUP_LIMIT) }, (_, index) => ({ key: String(index), value: 1 })),
      { metric: { fn: "count" }, groupBy: { field: "status" } },
    ],
  ])("should_reject_the_answer_when_it_has_%s", async (_, answer, request) => {
    const { adapter } = setup(answer);
    await expect(adapter.aggregate(tasks, request)).rejects.toMatchObject({
      delivery: "answered",
    });
  });
});

describe("PostgREST aggregate detection", () => {
  const COUNT: AggregateRequest = { metric: { fn: "count" } };
  const TOTAL = 42;
  const NO_AGGREGATES = { code: "PGRST123", message: "Use of aggregate functions is not allowed" };

  function withoutAggregates() {
    const requests: Request[] = [];
    const adapter = createPostgrestAdapter(inferred.config, {
      resources: inferred.resources,
      aggregates: true,
      fetch: async (input, init) => {
        const request = new Request(input, init);
        requests.push(request);
        if (new URL(request.url).searchParams.get("select")?.includes("count()")) {
          return Response.json(NO_AGGREGATES, { status: 400 });
        }
        return Response.json([], { headers: { "Content-Range": `*/${TOTAL}` } });
      },
    });
    return { adapter, requests };
  }

  it("should_report_counted_aggregates_when_the_server_refuses_them", async () => {
    const { adapter } = withoutAggregates();

    await expect(adapter.aggregate(tasks, COUNT)).rejects.toMatchObject({
      kind: "unsupported",
      delivery: "notSent",
    });

    expect(adapter.capabilities(tasks).aggregate).toBe("counts");
  });

  it("should_ask_the_server_once_when_aggregates_are_refused", async () => {
    const { adapter, requests } = withoutAggregates();

    await adapter.aggregate(tasks, COUNT).catch(() => undefined);
    await adapter.aggregate(tasks, COUNT).catch(() => undefined);

    expect(requests).toHaveLength(1);
  });

  it("should_count_through_lists_when_the_server_refuses_aggregates", async () => {
    const { adapter } = withoutAggregates();
    const admin = createAdmin(resolveConfig(inferred.config), { adapter });

    const buckets = await admin.resource("tasks").aggregate(COUNT);

    expect(buckets).toEqual([{ key: null, value: TOTAL }]);
  });
});
