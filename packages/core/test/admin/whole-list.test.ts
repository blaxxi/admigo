import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import type { Query } from "../../src/index.js";
import type { AdapterRequestOptions } from "../../src/adapter/index.js";
import type { PlainRecord, ResourceListing } from "../../src/model/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { wholeAggregate } from "../../src/admin/whole-list.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const ROWS = [
  { id: 1, name: "Proxy Alpha", status: "active", price: 30, owner: null, tasks: [] },
  {
    id: 2,
    name: "Proxy Beta",
    status: "paused",
    price: 10,
    owner: "ann",
    tasks: [{ done_at: "2026-11-01" }, { done_at: null }],
  },
  {
    id: 3,
    name: "Gamma",
    status: "active",
    price: 20,
    owner: "bea",
    tasks: [{ done_at: "2026-11-02" }],
  },
];
const PAGE = { kind: "offset", page: 1, perPage: 50 } as const;

function proxiesWith(extra: ReturnType<typeof makeField>[]) {
  return proxies(false, extra);
}

function proxies(
  paginated: boolean,
  extra: ReturnType<typeof makeField>[] = [],
  rank?: NonNullable<ResourceListing["rank"]>,
) {
  const resource = makeResource({
    name: "proxies",
    path: "/proxies",
    listing: { paginated, ...(rank === undefined ? {} : { rank }) },
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "name" }),
      makeField({ name: "status", type: "enum", enumValues: ["active", "paused"] }),
      makeField({ name: "price", type: "number" }),
      makeField({ name: "owner", nullable: true }),
      ...extra,
    ],
  });
  const config = resolveConfig(makeGenerated({ resources: [resource] }));
  const fake = fakeAdapter({
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: false,
      filterOps: [],
    }),
    list: () => Promise.resolve({ items: ROWS }),
  });
  return createAdmin(config, { adapter: fake.adapter }).resource("proxies");
}

function query(partial: Partial<Query>): Query {
  return { filters: [], sort: [], page: PAGE, ...partial };
}

describe("whole collections", () => {
  it("should_order_a_whole_list_by_the_first_rank_rule_each_row_meets", async () => {
    const resource = proxies(
      false,
      [],
      [
        { when: { field: "status", op: "eq", value: "paused" }, rank: 0 },
        { when: { field: "owner", op: "notEmpty" }, rank: 1 },
      ],
    );

    const result = await resource.list(query({}));

    expect(result.items.map((row) => row["id"])).toEqual([2, 3, 1]);
  });

  it("should_break_ties_of_the_chosen_sort_by_rank", async () => {
    const resource = proxies(false, [], [{ when: { field: "id", op: "eq", value: 3 }, rank: 0 }]);

    const result = await resource.list(query({ sort: [{ field: "status", dir: "asc" }] }));

    expect(result.items.map((row) => row["id"])).toEqual([3, 1, 2]);
  });

  it("should_filter_search_and_sort_in_the_browser_when_the_list_is_whole", async () => {
    const resource = proxies(false);

    const result = await resource.list(
      query({
        filters: [{ field: "status", op: "eq", value: "active" }],
        sort: [{ field: "price", dir: "asc" }],
        search: "a",
      }),
    );

    expect(result.items.map((row) => row["id"])).toEqual([3, 1]);
    expect(result.total).toBe(2);
  });

  it("should_offer_search_and_every_filter_for_a_whole_list", () => {
    const resource = proxies(false);

    expect(resource.capabilities().search).toBe(true);
    expect(resource.capabilities().total).toBe(true);
    expect(resource.def.fields.find((field) => field.name === "price")?.filterOps).toEqual(
      expect.arrayContaining(["eq", "gt", "lt"]),
    );
    expect(resource.def.fields.find((field) => field.name === "owner")?.filterOps).toEqual(
      expect.arrayContaining(["isNull"]),
    );
  });

  it("should_match_unset_values_and_lists_of_choices", async () => {
    const resource = proxies(false);

    const unset = await resource.list(
      query({ filters: [{ field: "owner", op: "isNull", value: true }] }),
    );
    const among = await resource.list(
      query({ filters: [{ field: "status", op: "in", value: ["paused"] }] }),
    );

    expect(unset.items.map((row) => row["id"])).toEqual([1]);
    expect(among.items.map((row) => row["id"])).toEqual([2]);
  });

  it("should_leave_out_rows_whose_value_is_one_of_the_excluded", async () => {
    const resource = proxies(false);

    const rest = await resource.list(
      query({ filters: [{ field: "status", op: "notIn", value: ["paused"] }] }),
    );

    expect(rest.items.map((row) => row["id"])).toEqual([1, 3]);
  });

  it("should_leave_a_paged_list_to_the_backend", async () => {
    const resource = proxies(true);

    const result = await resource.list(
      query({ filters: [{ field: "status", op: "eq", value: "paused" }] }),
    );

    expect(result.items).toHaveLength(ROWS.length);
    expect(resource.capabilities().search).toBe(false);
  });

  it("should_filter_by_a_path_into_a_nested_list", async () => {
    const resource = proxiesWith([
      makeField({
        name: "open_task",
        type: "datetime",
        filterPath: "tasks[].done_at",
        filterOps: ["isNull"],
        absentFrom: ["list", "record", "create", "update"],
      }),
    ]);

    const open = await resource.list(
      query({ filters: [{ field: "open_task", op: "isNull", value: true }] }),
    );

    expect(open.items.map((row) => row["id"])).toEqual([2]);
  });

  it("should_count_groups_in_memory_with_one_list_when_the_list_is_whole", async () => {
    const resource = proxies(false);

    const buckets = await resource.aggregate({
      metric: { fn: "count" },
      groupBy: { field: "status" },
      filters: [{ field: "price", op: "gte", value: 20 }],
    });

    expect(buckets).toEqual([
      { key: "active", value: 2 },
      { key: "paused", value: 0 },
    ]);
  });

  it("should_sum_and_count_in_memory_when_the_list_is_whole", async () => {
    const resource = proxies(false);

    const sum = await resource.aggregate({ metric: { fn: "sum", field: "price" } });
    const count = await resource.aggregate({ metric: { fn: "count" } });

    expect(sum).toEqual([{ key: null, value: 60 }]);
    expect(count).toEqual([{ key: null, value: 3 }]);
  });

  it("should_filter_sort_and_count_by_a_derived_field_when_the_list_is_whole", async () => {
    const resource = proxiesWith([
      makeField({
        name: "tier",
        type: "enum",
        enumValues: ["cheap", "dear"],
        derive: {
          cases: [{ when: { field: "price", op: "gte", value: 20 }, value: "dear" }],
          otherwise: "cheap",
        },
      }),
    ]);

    const result = await resource.list(
      query({
        filters: [{ field: "tier", op: "eq", value: "dear" }],
        sort: [{ field: "tier", dir: "asc" }],
      }),
    );
    const buckets = await resource.aggregate({
      metric: { fn: "count" },
      groupBy: { field: "tier" },
    });

    expect(result.items.map((row) => row["id"])).toEqual([1, 3]);
    expect(buckets).toEqual([
      { key: "cheap", value: 1 },
      { key: "dear", value: 2 },
    ]);
  });

  it("should_keep_derived_filters_and_sorts_off_the_wire_when_the_list_is_whole", async () => {
    const tier = makeField({
      name: "tier",
      type: "enum",
      enumValues: ["cheap", "dear"],
      derive: {
        cases: [{ when: { field: "id", op: "gt", value: 1 }, value: "dear" }],
        otherwise: "cheap",
      },
    });
    const resource = makeResource({
      name: "proxies",
      path: "/proxies",
      listing: { paginated: false },
      fields: [makeField({ name: "id", type: "integer" }), tier],
    });
    const fake = fakeAdapter({ list: () => Promise.resolve({ items: ROWS }) });
    const admin = createAdmin(resolveConfig(makeGenerated({ resources: [resource] })), {
      adapter: fake.adapter,
    });

    await admin.resource("proxies").list(
      query({
        filters: [{ field: "tier", op: "eq", value: "dear" }],
        sort: [{ field: "tier", dir: "asc" }],
      }),
    );

    const sent = fake.calls.find((call) => call.method === "list")?.args[1] as Query | undefined;
    expect(sent?.filters).toEqual([]);
    expect(sent?.sort).toEqual([]);
  });
});

describe("values of whole collections", () => {
  function shelf(
    rows: readonly Record<string, unknown>[],
    ...fields: ReturnType<typeof makeField>[]
  ) {
    const resource = makeResource({
      name: "items",
      path: "/items",
      listing: { paginated: false },
      fields: [makeField({ name: "id", type: "integer", readOnly: true }), ...fields],
    });
    const fake = fakeAdapter({ list: () => Promise.resolve({ items: [...rows] }) });
    return createAdmin(resolveConfig(makeGenerated({ resources: [resource] })), {
      adapter: fake.adapter,
    }).resource("items");
  }

  async function ids(resource: ReturnType<typeof shelf>, partial: Partial<Query>) {
    const { items } = await resource.list(query(partial));
    return items.map((row) => row["id"]);
  }

  const price = makeField({ name: "price", type: "money" });
  const PRICES = [
    { id: 1, price: "1.5" },
    { id: 2, price: "1.25" },
    { id: 3, price: "-20.00" },
    { id: 4, price: "-3.00" },
    { id: 5, price: null },
  ];

  it("should_order_decimal_strings_by_amount_with_empty_values_last", async () => {
    const items = shelf(PRICES, price);

    expect(await ids(items, { sort: [{ field: "price", dir: "asc" }] })).toEqual([3, 4, 2, 1, 5]);
    expect(await ids(items, { sort: [{ field: "price", dir: "desc" }] })).toEqual([1, 2, 4, 3, 5]);
  });

  it("should_filter_decimal_strings_by_amount", async () => {
    const items = shelf(PRICES, price);

    expect(await ids(items, { filters: [{ field: "price", op: "lt", value: 1.3 }] })).toEqual([
      2, 3, 4,
    ]);
    expect(await ids(items, { filters: [{ field: "price", op: "eq", value: -3 }] })).toEqual([4]);
  });

  it("should_compare_moments_across_time_zones", async () => {
    const items = shelf(
      [
        { id: 1, at: "2026-11-01T23:30:00-05:00" },
        { id: 2, at: "2026-11-02T01:00:00Z" },
      ],
      makeField({ name: "at", type: "datetime" }),
    );

    expect(await ids(items, { sort: [{ field: "at", dir: "asc" }] })).toEqual([2, 1]);
    expect(
      await ids(items, { filters: [{ field: "at", op: "gte", value: "2026-11-02T02:00:00Z" }] }),
    ).toEqual([1]);
    expect(
      await ids(items, { filters: [{ field: "at", op: "eq", value: "2026-11-02T04:30:00Z" }] }),
    ).toEqual([1]);
  });

  it("should_not_find_an_unreadable_date_in_a_range", async () => {
    const items = shelf(
      [
        { id: 1, day: "unknown" },
        { id: 2, day: "2026-11-02" },
      ],
      makeField({ name: "day", type: "date" }),
    );

    expect(
      await ids(items, { filters: [{ field: "day", op: "gte", value: "2026-01-01" }] }),
    ).toEqual([2]);
  });

  it("should_order_booleans_and_numbered_text", async () => {
    const items = shelf(
      [
        { id: 1, live: true, name: "Shelf 10" },
        { id: 2, live: false, name: "Shelf 2" },
        { id: 3, live: true, name: "\u00c9tag\u00e8re" },
      ],
      makeField({ name: "live", type: "boolean" }),
      makeField({ name: "name" }),
    );

    expect(await ids(items, { sort: [{ field: "live", dir: "asc" }] })).toEqual([2, 1, 3]);
    expect(await ids(items, { sort: [{ field: "name", dir: "asc" }] })).toEqual([3, 2, 1]);
    expect(await ids(items, { filters: [{ field: "name", op: "lt", value: "shelf 3" }] })).toEqual([
      2, 3,
    ]);
  });

  it("should_tell_codes_and_missing_values_apart", async () => {
    const items = shelf(
      [{ id: 1, code: "007" }, { id: 2, code: "7" }, { id: 3 }],
      makeField({ name: "code" }),
    );

    expect(await ids(items, { filters: [{ field: "code", op: "eq", value: "7" }] })).toEqual([2]);
    expect(
      await ids(items, { filters: [{ field: "code", op: "eq", value: "undefined" }] }),
    ).toEqual([]);
  });
});

describe("hour buckets of whole collections", () => {
  const visits = makeResource({
    name: "visits",
    path: "/visits",
    listing: { paginated: false },
    fields: [makeField({ name: "at", type: "datetime" })],
  });

  it("should_key_hours_by_the_utc_instant_they_start_at", () => {
    const buckets = wholeAggregate(
      visits,
      [
        { at: "2026-11-01T23:10:00Z" },
        { at: "2026-11-01T23:50:00+00:00" },
        { at: "2026-11-02T01:00:00+02:00" },
      ],
      { metric: { fn: "count" }, groupBy: { field: "at", bucket: "hour" } },
    );

    expect(buckets).toEqual([{ key: "2026-11-01T23:00:00.000Z", value: 3 }]);
  });

  it("should_report_hour_buckets_for_whole_collections", () => {
    expect(proxies(false).capabilities().hourBuckets).toBe(true);
  });

  it("should_find_the_least_and_greatest_value_of_a_large_list", () => {
    const prices = Array.from({ length: LARGE_LIST }, (_, index) => ({ price: index }));

    const least = wholeAggregate(visits, prices, { metric: { fn: "min", field: "price" } });
    const greatest = wholeAggregate(visits, prices, { metric: { fn: "max", field: "price" } });

    expect(least).toEqual([{ key: null, value: 0 }]);
    expect(greatest).toEqual([{ key: null, value: LARGE_LIST - 1 }]);
  });
});

const LARGE_LIST = 200_000;

type Lister = (
  opts: AdapterRequestOptions | undefined,
) => Promise<{ readonly items: readonly PlainRecord[] }>;

function counted(list: Lister) {
  const resource = makeResource({
    name: "proxies",
    path: "/proxies",
    listing: { paginated: false },
    operations: { list: true, get: false, create: false, update: false, delete: false },
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "price", type: "number" }),
    ],
  });
  const fake = fakeAdapter({
    list: (_resource, _query, opts) => list(opts).then((items) => ({ ...items, total: 0 })),
  });
  const admin = createAdmin(resolveConfig(makeGenerated({ resources: [resource] })), {
    adapter: fake.adapter,
  });
  const lists = () => fake.calls.filter((call) => call.method === "list").length;
  return { resource: admin.resource("proxies"), lists };
}

describe("whole collection reads", () => {
  it("should_fetch_the_list_once_when_reads_overlap", async () => {
    const { resource, lists } = counted(() => Promise.resolve({ items: ROWS }));

    const [count, sum, row] = await Promise.all([
      resource.aggregate({ metric: { fn: "count" } }),
      resource.aggregate({ metric: { fn: "sum", field: "price" } }),
      resource.get(2),
    ]);

    expect(count).toEqual([{ key: null, value: 3 }]);
    expect(sum).toEqual([{ key: null, value: 60 }]);
    expect(row).toEqual(ROWS[1]);
    expect(lists()).toBe(1);
  });

  it("should_send_each_caller_its_own_meta_when_reads_overlap", async () => {
    const metas: unknown[] = [];
    const { resource } = counted((opts) => {
      metas.push(opts?.meta);
      return Promise.resolve({ items: ROWS });
    });
    const north = { tenant: "north" };
    const south = { tenant: "south" };

    await Promise.all([
      resource.aggregate({ metric: { fn: "count" } }, { meta: north }),
      resource.aggregate({ metric: { fn: "count" } }, { meta: south }),
    ]);

    expect(metas).toEqual([north, south]);
  });

  it("should_fetch_the_list_again_once_a_read_settles", async () => {
    const { resource, lists } = counted(() => Promise.resolve({ items: ROWS }));

    await resource.aggregate({ metric: { fn: "count" } });
    await resource.aggregate({ metric: { fn: "count" } });

    expect(lists()).toBe(2);
  });

  it("should_keep_a_shared_read_for_the_callers_that_still_wait", async () => {
    const { resource } = counted(() => Promise.resolve({ items: ROWS }));
    const cancel = new AbortController();

    const dropped = resource.aggregate({ metric: { fn: "count" } }, { signal: cancel.signal });
    const kept = resource.aggregate({ metric: { fn: "count" } });
    cancel.abort();

    await expect(dropped).rejects.toBe(cancel.signal.reason);
    await expect(kept).resolves.toEqual([{ key: null, value: 3 }]);
  });

  it("should_cancel_the_shared_read_when_every_caller_aborts", async () => {
    const signals: AbortSignal[] = [];
    const { resource } = counted((opts) => {
      if (opts?.signal !== undefined) signals.push(opts.signal);
      return new Promise(() => undefined);
    });
    const cancel = new AbortController();

    const read = resource.aggregate({ metric: { fn: "count" } }, { signal: cancel.signal });
    cancel.abort();

    await expect(read).rejects.toBe(cancel.signal.reason);
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
  });

  it("should_keep_one_capabilities_object_per_resource", () => {
    const resource = proxies(false);

    expect(resource.capabilities()).toBe(resource.capabilities());
  });
});
