import { BULK } from "./response-fixture.js";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { responseFixture, page } from "./response-fixture.js";
import { required } from "./fixture.js";
import { describe, expect, it } from "vitest";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import type { GraphqlIntrospectOptions } from "../../src/graphql/types.js";
import { ENDPOINT, SDL, graphqlFixture } from "./fixture.js";

function setup(
  resources: GraphqlIntrospectOptions["resources"],
  source = `${SDL}\nextend type Mutation { updateTrips(ids: [ID!]!, input: TripUpdateInput!): BulkDispatchResult! }`,
) {
  const fixture = graphqlFixture(source);
  const result = introspectGraphql(source, { endpoint: ENDPOINT, resources });
  const adapter = createGraphqlAdapter(result.config, {
    metadata: result.metadata,
    fetch: fixture.fetch,
  });
  return {
    ...fixture,
    adapter,
    config: result.config,
    resource: required(result.config.resources.find((r) => r.name === "trips")),
  };
}

describe("declared bulk mutations", () => {
  it("should_preserve_item_outcomes_when_bulk_results_are_partial", async () => {
    const { adapter, root, resource, config } = setup({ trips: { bulkUpdate: "updateTrips" } });
    Object.assign(root, {
      updateTrips: () => ({
        results: [
          { id: "t1", node: null, errors: [] },
          { id: "t2", node: null, errors: [{ code: "CONFLICT", message: "Vehicle busy" }] },
        ],
      }),
    });
    const result = await adapter.updateMany(
      resource,
      { kind: "ids", ids: ["t1", "t2", "t3", "t1"] },
      { routeId: "route" },
    );
    expect(result.succeeded).toEqual(["t1"]);
    expect(result.failed).toEqual([
      expect.objectContaining({
        id: "t2",
        error: expect.objectContaining({ kind: "conflict", delivery: "answered" }),
      }),
    ]);
    expect(result.unconfirmed).toEqual([
      expect.objectContaining({ id: "t3", error: expect.objectContaining({ delivery: "sent" }) }),
    ]);
    Object.assign(root, { bulkDispatch: Reflect.get(root, "updateTrips") });
    const invoked = await adapter.invoke(
      required(config.operations.find((op) => op.id === "bulkDispatch")),
      { body: { ids: ["t1", "t2"] } },
    );
    expect(invoked).toMatchObject({
      succeeded: ["t1"],
      failed: [expect.objectContaining({ id: "t2" })],
      unconfirmed: [],
    });
    expect(
      await adapter.updateMany(resource, { kind: "ids", ids: ["t1"] }, { status: "DISPATCHED" }),
    ).toMatchObject({
      succeeded: [],
      unconfirmed: [],
      failed: [{ id: "t1", error: { delivery: "notSent", kind: "validation" } }],
    });
  });

  it("should_mark_items_unconfirmed_when_results_are_malformed_or_duplicated", async () => {
    const { adapter, root, resource } = setup({ trips: { bulkUpdate: "updateTrips" } });
    Object.assign(root, {
      updateTrips: () => ({
        results: [
          { id: "t1", errors: [] },
          { id: "t1", errors: [] },
        ],
      }),
    });
    const result = await adapter.updateMany(
      resource,
      { kind: "ids", ids: ["t1", "t2"] },
      { routeId: "route" },
    );
    expect(result.succeeded).toEqual([]);
    expect(result.unconfirmed.map((f) => f.id)).toEqual(["t1", "t2"]);
  });

  it("should_chunk_updates_when_selection_contains_explicit_ids", async () => {
    const { adapter, root, resource, requests } = setup({ trips: { bulkUpdate: "updateTrips" } });
    Object.assign(root, {
      updateTrips: ({ ids }: { ids: string[] }) => ({
        results: ids.map((id) => ({ id, errors: [] })),
      }),
    });
    const ids = Array.from({ length: 205 }, (_, i) => `t${i}`);
    expect(
      (await adapter.updateMany(resource, { kind: "ids", ids }, { routeId: "route" })).succeeded,
    ).toEqual(ids);
    expect(requests).toHaveLength(3);
    await expect(
      adapter.updateMany(
        resource,
        {
          kind: "query",
          query: { filters: [], sort: [], page: { kind: "cursor", first: 10 } },
          except: [],
        },
        {},
      ),
    ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  });
});

describe("declared aggregates", () => {
  it("should_combine_additive_buckets_when_aggregate_spans_pages", async () => {
    const { adapter, root, resource, requests } = setup({
      trips: {
        aggregates: [
          {
            query: "tripsByStatusPerDay",
            metric: { fn: "count" },
            groupBy: { field: "scheduledStart", bucket: "day" },
            key: "day",
            value: "count",
            arguments: { start: "2026-10-01T00:00:00Z", end: "2026-11-01T00:00:00Z" },
          },
        ],
      },
    });
    Object.assign(root, {
      tripsByStatusPerDay: ({ after }: { after?: string }) => ({
        edges: [{ node: { day: "2026-10-01", status: "PLANNED", count: after ? 3 : 2 } }],
        totalCount: 2,
        pageInfo: { hasNextPage: !after, endCursor: after ? "done" : "next" },
      }),
    });
    expect(
      await adapter.aggregate(resource, {
        metric: { fn: "count" },
        groupBy: { field: "scheduledStart", bucket: "day" },
      }),
    ).toEqual([{ key: "2026-10-01", value: 5 }]);
    expect(requests).toHaveLength(2);
    await expect(
      adapter.aggregate(resource, { metric: { fn: "avg", field: "id" } }),
    ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  });

  it("should_decode_enum_keys_when_grouping_by_a_field_with_filter_values", async () => {
    const statuses = Object.fromEntries(
      ["PLANNED", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "DELAYED", "CANCELLED"].map((name) => [
        name,
        name.toLowerCase(),
      ]),
    );
    const { adapter, root, resource, requests } = setup({
      trips: {
        filterValues: { status: statuses },
        aggregates: [
          {
            query: "tripsAggregate",
            metric: { fn: "count" },
            groupBy: { field: "status" },
            arguments: { groupBy: "STATUS" },
            filterArgument: "filter",
            key: "key",
            value: "value",
          },
        ],
      },
    });
    Object.assign(root, {
      tripsAggregate: () => [
        { key: "in_transit", value: 1 },
        { key: "planned", value: 2 },
        { key: null, value: 3 },
      ],
    });
    expect(
      await adapter.aggregate(resource, {
        metric: { fn: "count" },
        groupBy: { field: "status" },
        filters: [{ field: "status", op: "in", value: ["PLANNED", "IN_TRANSIT"] }],
      }),
    ).toEqual([
      { key: "IN_TRANSIT", value: 1 },
      { key: "PLANNED", value: 2 },
      { key: null, value: 3 },
    ]);
    expect(requests[0]?.variables).toMatchObject({
      v0_groupBy: "STATUS",
      v0_filter: { status: { in: ["planned", "in_transit"] } },
    });
    Object.assign(root, { tripsAggregate: () => [{ key: "lost", value: 1 }] });
    await expect(
      adapter.aggregate(resource, { metric: { fn: "count" }, groupBy: { field: "status" } }),
    ).rejects.toMatchObject({ kind: "server", delivery: "sent" });
  });

  it("should_offer_hour_buckets_when_a_binding_declares_them", () => {
    const { adapter, resource } = setup({
      trips: {
        aggregates: [
          {
            query: "tripsByStatusPerDay",
            metric: { fn: "count" },
            groupBy: { field: "scheduledStart", bucket: "hour" },
            key: "day",
            value: "count",
          },
        ],
      },
    });

    expect(adapter.capabilities(resource).hourBuckets).toBe(true);
  });

  it("should_encode_filters_when_aggregate_declares_a_filter_argument", async () => {
    const { adapter, root, config } = setup(
      {
        regions: {
          aggregates: [
            {
              query: "regionTotals",
              metric: { fn: "count" },
              value: "count",
              filterArgument: "filter",
            },
          ],
        },
      },
      `${SDL}\ntype RegionTotals { count: Int! }\nextend type Query { regionTotals(filter: RegionFilter): RegionTotals! }`,
    );
    Object.assign(root, {
      regionTotals: ({ filter }: { filter: { name: { eq: string } } }) => ({
        count: filter.name.eq === "Lisbon" ? 1 : 4,
      }),
    });
    const region = required(config.resources.find((r) => r.name === "regions"));
    expect(
      await adapter.aggregate(region, {
        metric: { fn: "count" },
        filters: [{ field: "name", op: "eq", value: "Lisbon" }],
      }),
    ).toEqual([{ key: null, value: 1 }]);
  });
});

it("should_reject_bulk_mutations_when_resource_writes_are_disabled", async () => {
  const { adapter, resource, requests } = setup({ trips: { bulkUpdate: "updateTrips" } });
  await expect(
    adapter.updateMany(
      { ...resource, operations: { ...resource.operations, update: false } },
      { kind: "ids", ids: ["t1"] },
      {},
    ),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toEqual([]);
});

it("should_count_through_facade_when_native_metric_does_not_match", async () => {
  const { adapter, config } = responseFixture(
    SDL,
    {
      regions: {
        aggregates: [
          { query: "dashboard", metric: { fn: "sum", field: "id" }, value: "activeTrips" },
        ],
      },
    },
    { data: { r0: { ...page, totalCount: 4 } } },
  );
  const admin = createAdmin(resolveConfig(config, {}), { adapter });
  expect(await admin.resource("regions").aggregate({ metric: { fn: "count" } })).toEqual([
    { key: null, value: 4 },
  ]);
});

it("should_mark_contradictory_bulk_success_unconfirmed_when_payload_has_errors", async () => {
  const { adapter, resource } = responseFixture(
    BULK,
    { regions: { bulkUpdate: "updateRegions" } },
    {
      data: {
        r0: {
          results: [
            { id: "1", errors: [] },
            { id: "2", errors: [{ message: "Rejected" }] },
          ],
          errors: [{ message: "Chunk rejected" }],
        },
      },
    },
  );
  const result = await adapter.updateMany(
    resource("regions"),
    { kind: "ids", ids: ["1", "2", "3"] },
    { name: "New" },
  );
  expect(result.succeeded).toEqual([]);
  expect(result.failed.map((r) => r.id)).toEqual(["2"]);
  expect(result.unconfirmed.map((r) => r.id)).toEqual(["1", "3"]);
});

it("should_reject_action_binding_when_bulk_update_has_no_input", async () => {
  const { metadata, issues, adapter, resource, requests } = responseFixture(SDL, {
    trips: { bulkUpdate: "bulkDispatch" },
  });
  expect(metadata.resources["trips"]?.bulkUpdate).toBeUndefined();
  expect(issues).toContainEqual(expect.objectContaining({ path: "resources.trips.bulkUpdate" }));
  await expect(
    adapter.updateMany(resource("trips"), { kind: "ids", ids: ["1"] }, {}),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});

it("should_reject_empty_patch_when_bulk_update_is_valid", async () => {
  const { adapter, resource, requests } = responseFixture(BULK, {
    regions: { bulkUpdate: "updateRegions" },
  });
  await expect(
    adapter.updateMany(resource("regions"), { kind: "ids", ids: ["1"] }, {}),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});

it("should_reject_chunk_when_payload_error_has_no_item_results", async () => {
  const { adapter, resource } = responseFixture(
    BULK,
    { regions: { bulkUpdate: "updateRegions" } },
    { data: { r0: { results: [], errors: [{ message: "Rejected" }] } } },
  );
  const result = await adapter.updateMany(
    resource("regions"),
    { kind: "ids", ids: ["1", "2"] },
    { name: "New" },
  );
  expect(result.failed.map((r) => r.id)).toEqual(["1", "2"]);
  expect(result.unconfirmed).toEqual([]);
});

it("should_reject_bulk_action_ids_when_input_is_not_an_array", async () => {
  const { adapter, operation, requests } = responseFixture(
    SDL,
    {},
    { data: { r0: { results: [] } } },
  );
  await expect(
    adapter.invoke(operation("bulkDispatch"), { body: { ids: "1" } }),
  ).rejects.toMatchObject({ kind: "validation", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});

it("should_reject_empty_patch_when_all_update_values_are_undefined", async () => {
  const { adapter, resource, requests } = responseFixture(
    BULK,
    { regions: { bulkUpdate: "updateRegions" } },
    { data: { r0: { results: [{ id: "1", errors: [] }], errors: [] } } },
  );
  await expect(
    adapter.updateMany(resource("regions"), { kind: "ids", ids: ["1"] }, { name: undefined }),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});

it("should_reject_unmapped_enum_when_aggregate_uses_a_string_filter", async () => {
  const source = `${SDL}\ntype RegionTotals { count: Int! } extend type Query { regionTotals(where: RegionFilter): RegionTotals! }`;
  const { adapter, resource, requests } = responseFixture(
    source,
    {
      regions: {
        aggregates: [
          {
            query: "regionTotals",
            metric: { fn: "count" },
            value: "count",
            filterArgument: "where",
          },
        ],
      },
    },
    { data: { r0: { count: 0 } } },
  );
  await expect(
    adapter.aggregate(resource("regions"), {
      metric: { fn: "count" },
      filters: [{ field: "kind", op: "eq", value: "COUNTRY" }],
    }),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});
