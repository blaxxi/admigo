import { WIDGET } from "./response-fixture.js";
import { responseFixture, page } from "./response-fixture.js";
import { required } from "./fixture.js";
import { recordId } from "./fixture.js";
import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { graphqlFixture, REGION_RECORDS, SDL, ENDPOINT, QUERY } from "./fixture.js";

function setup(sdl = SDL) {
  const fixture = graphqlFixture(sdl);
  const generated = introspectGraphql(sdl, { endpoint: ENDPOINT });
  const config = resolveConfig(generated.config, {});
  const adapter = createGraphqlAdapter(config, {
    metadata: generated.metadata,
    fetch: fixture.fetch,
  });
  const resource = required(config.resources.find((r) => r.name === "regions"));
  return { ...fixture, generated, config, adapter, resource };
}

describe("GraphQL adapter", () => {
  it("should_read_connections_when_cursors_filters_and_sort_are_requested", async () => {
    const { adapter, resource } = setup();
    expect(await adapter.list(resource, { ...QUERY, page: { kind: "cursor", first: 1 } })).toEqual({
      items: [REGION_RECORDS[0]],
      total: 4,
      nextCursor: "1",
    });
    expect(
      await adapter.list(resource, { ...QUERY, page: { kind: "cursor", first: 1, after: "1" } }),
    ).toEqual({ items: [REGION_RECORDS[1]], total: 4, nextCursor: "2" });
    expect(
      (
        await adapter.list(resource, {
          ...QUERY,
          filters: [{ field: "name", op: "contains", value: "o" }],
          sort: [{ field: "name", dir: "desc" }],
        })
      ).items.map((r) => r["name"]),
    ).toEqual(["Porto", "Lisbon"]);
  });

  it("should_keep_values_in_variables_when_building_list_requests", async () => {
    const { adapter, resource, requests } = setup();
    const value = '" }) { __schema { types { name } } } #';
    expect(
      (
        await adapter.list(resource, {
          ...QUERY,
          filters: [{ field: "name", op: "contains", value }],
        })
      ).items,
    ).toEqual([]);
    expect(requests[0]?.query).not.toContain(value);
    expect(requests[0]?.variables).toMatchObject({ v0_filter: { name: { contains: value } } });
    const count = requests.length;
    for (const query of [
      { ...QUERY, search: "x" },
      { ...QUERY, sort: [{ field: "absent", dir: "asc" as const }] },
      { ...QUERY, filters: [{ field: "name", op: "gt" as const, value: "x" }] },
      { ...QUERY, page: { kind: "offset" as const, page: 2, perPage: 10 } },
    ])
      await expect(adapter.list(resource, query)).rejects.toMatchObject({
        kind: "unsupported",
        delivery: "notSent",
      });
    expect(requests).toHaveLength(count);
  });

  it("should_batch_loads_when_requested_in_one_render_pass", async () => {
    const { adapter, resource, config, requests } = setup();
    const admin = createAdmin(config, { adapter });
    expect(
      await Promise.all([
        admin.resource("regions").load("r2"),
        admin.resource("regions").load("r1"),
        admin.resource("regions").load("r2"),
      ]),
    ).toEqual([REGION_RECORDS[1], REGION_RECORDS[0], REGION_RECORDS[1]]);
    expect(requests).toHaveLength(1);
    expect(await required(adapter.getMany)(resource, ["r2", "missing", "r1", "r2"])).toEqual({
      records: [REGION_RECORDS[1], REGION_RECORDS[0]],
      missing: ["missing"],
    });
    await expect(adapter.get(resource, "missing")).rejects.toMatchObject({
      kind: "notFound",
      delivery: "answered",
    });
  });

  it("should_chunk_lookups_when_nodes_query_is_available", async () => {
    const { adapter, resource, requests } = setup(
      `${SDL}\nextend type Query { nodes(ids: [ID!]!): [Node] }`,
    );
    const missing = Array.from({ length: 205 }, (_, i) => `missing-${i}`);
    expect(await required(adapter.getMany)(resource, ["r2", ...missing, "r1", "r2"])).toEqual({
      records: [REGION_RECORDS[1], REGION_RECORDS[0]],
      missing,
    });
    expect(requests).toHaveLength(3);
    expect(requests.every((r) => r.query.includes("nodes("))).toBe(true);
  });

  it("should_round_trip_crud_when_mutation_payloads_are_typed", async () => {
    const { adapter, resource } = setup();
    const created = await required(adapter.create)(resource, {
      name: "Faro",
      kind: "REGION",
      parentId: null,
    });
    expect(
      await required(adapter.update)(resource, recordId(created["id"]), { name: "Faro updated" }),
    ).toMatchObject({ name: "Faro updated" });
    await expect(
      required(adapter.update)(resource, "r1", { name: "invalid" }),
    ).rejects.toMatchObject({
      kind: "validation",
      status: 422,
      delivery: "answered",
      fieldErrors: { name: ["Name is reserved"] },
    });
    await expect(required(adapter.update)(resource, "r1", { unknown: "x" })).rejects.toMatchObject({
      kind: "validation",
      delivery: "notSent",
    });
    await required(adapter.delete)(resource, recordId(created["id"]));
    await expect(adapter.get(resource, recordId(created["id"]))).rejects.toMatchObject({
      kind: "notFound",
    });
  });

  it("should_read_related_pages_when_parent_has_a_connection", async () => {
    const { adapter, config } = setup();
    const parent = required(config.resources.find((r) => r.name === "trips"));
    const child = required(config.resources.find((r) => r.name === "stops"));
    const result = await required(adapter.listRelated)({
      parent,
      child,
      parentId: "t1",
      relation: required(required(parent.relations)[0]),
      query: QUERY,
    });
    expect(result).toEqual({ items: [], total: 0 });
  });
});

it("should_use_single_query_when_node_and_totals_are_unavailable", async () => {
  const source = SDL.replace("  node(id: ID!): Node", "  region(id: ID!): Region").replace(
    / {2}totalCount: Int!/g,
    "",
  );
  const fixture = graphqlFixture(source);
  Object.assign(fixture.root, { region: fixture.root.node });
  const generated = introspectGraphql(source, {
    endpoint: ENDPOINT,
    resources: { regions: { get: "region" } },
  });
  const adapter = createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    fetch: fixture.fetch,
  });
  const resource = required(generated.config.resources.find((r) => r.name === "regions"));
  expect(await adapter.get(resource, "r1")).toEqual(REGION_RECORDS[0]);
  expect(adapter.capabilities(resource)).toMatchObject({ total: false, aggregate: "none" });
  expect(await adapter.list(resource, QUERY)).toEqual({ items: REGION_RECORDS });
});

it("should_reject_node_arrays_when_server_omits_requested_entries", async () => {
  const source = `${SDL}\nextend type Query { nodes(ids: [ID!]!): [Node] }`;
  const generated = introspectGraphql(source, { endpoint: ENDPOINT });
  const resource = required(generated.config.resources.find((r) => r.name === "regions"));
  const adapter = createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    fetch: async () => Response.json({ data: { r0: [] } }),
  });
  await expect(adapter.getMany(resource, ["r1"])).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
});

it("should_report_not_sent_when_invoke_preparation_fails", async () => {
  const { adapter, config } = setup();
  await expect(
    adapter.invoke(required(config.operations.find((o) => o.id === "transitionTrip")), {
      body: "invalid",
    }),
  ).rejects.toMatchObject({ delivery: "notSent" });
});

it("should_honor_field_metadata_when_selecting_embedded_objects", async () => {
  const { adapter, config, root, requests } = setup();
  Object.assign(root, {
    node: () => ({
      __typename: "Driver",
      id: "d1",
      name: "Driver",
      subject: "subject",
      depotId: "depot",
      licenseClasses: [],
      phones: [],
      certifications: [{ name: "ADR", expiresAt: "2028-01-01" }],
    }),
  });
  const original = required(config.resources.find((r) => r.name === "drivers"));
  const driver = {
    ...original,
    fields: original.fields
      .filter((f) => f.name !== "subject")
      .map((f) =>
        f.name === "certifications"
          ? {
              ...f,
              items: {
                ...required(f.items),
                fields: required(required(f.items).fields).filter((child) => child.name === "name"),
              },
            }
          : f,
      ),
  };
  expect(await adapter.get(driver, "d1")).toMatchObject({ certifications: [{ name: "ADR" }] });
  expect(required(requests[0]).query).not.toContain("expiresAt");
  expect(required(requests[0]).query).not.toContain("subject");
});

it("should_reject_nodes_when_returned_ids_do_not_match", async () => {
  const generated = introspectGraphql(SDL, { endpoint: ENDPOINT });
  const resource = required(generated.config.resources.find((r) => r.name === "regions"));
  const adapter = createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    fetch: async () => Response.json({ data: { r0: { __typename: "Region", id: "r2" } } }),
  });
  await expect(adapter.get(resource, "r1")).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
});

it("should_omit_total_when_nullable_count_is_null", async () => {
  const { adapter, resource } = responseFixture(
    SDL.replaceAll("totalCount: Int!", "totalCount: Int"),
    {},
    { data: { r0: { ...page, totalCount: null } } },
  );
  expect(await adapter.list(resource("regions"), QUERY)).toEqual({ items: [] });
  expect(adapter.capabilities(resource("regions")).total).toBe(false);
});

it.each(["VALIDATION", "NOT_FOUND"])(
  "should_preserve_other_aliases_when_one_id_returns_%s",
  async (code) => {
    const { adapter, resource } = responseFixture(
      SDL,
      {},
      {
        data: { r0: null, r1: { __typename: "Region", id: "ok" } },
        errors: [{ message: "Bad id", path: ["r0"], extensions: { code } }],
      },
    );
    expect(await adapter.getMany(resource("regions"), ["bad", "ok"])).toEqual({
      records: [{ id: "ok" }],
      missing: ["bad"],
    });
  },
);

it("should_identify_null_edge_when_relay_hides_a_record", async () => {
  const { adapter, resource } = responseFixture(
    SDL,
    {},
    { data: { r0: { ...page, edges: [{ node: null }] } } },
  );
  await expect(adapter.list(resource("regions"), QUERY)).rejects.toMatchObject({
    message: expect.stringMatching(/null.*edge.*node/i),
    delivery: "answered",
  });
});

it("should_report_missing_parent_when_relation_id_has_another_type", async () => {
  const { adapter, resource } = responseFixture(
    SDL,
    {},
    { data: { r0: { __typename: "Region" } } },
  );
  const parent = resource("trips");
  await expect(
    adapter.listRelated({
      parent,
      parentId: "r1",
      child: resource("stops"),
      relation: required(parent.relations?.[0]),
      query: QUERY,
    }),
  ).rejects.toMatchObject({ kind: "notFound", delivery: "answered" });
});

it.each([
  { errors: [{ message: "Bad id", path: ["r0", "name"], extensions: { code: "VALIDATION" } }] },
  { errors: [{ message: "Bad id", extensions: { code: "VALIDATION" } }] },
  {
    errors: [
      { message: "Unavailable", path: ["r0"], extensions: { code: "INTERNAL_SERVER_ERROR" } },
    ],
  },
])("should_reject_batch_when_error_is_not_an_independent_id_failure_%j", async ({ errors }) => {
  const { adapter, resource } = responseFixture(
    SDL,
    {},
    { data: { r0: null, r1: { id: "ok" } }, errors },
  );
  await expect(adapter.getMany(resource("regions"), ["bad", "ok"])).rejects.toThrow();
});

it("should_reject_nodes_batch_when_server_reports_partial_errors", async () => {
  const { adapter, resource } = responseFixture(
    `${SDL}\nextend type Query { nodes(ids: [ID!]!): [Node] }`,
    {},
    {
      data: { r0: [null, { id: "ok" }] },
      errors: [{ message: "Bad id", path: ["r0"], extensions: { code: "VALIDATION" } }],
    },
  );
  await expect(adapter.getMany(resource("regions"), ["bad", "ok"])).rejects.toThrow();
});

it.each([undefined, null, -1, 1.5, "4"])(
  "should_reject_required_total_when_value_is_%j",
  async (totalCount) => {
    const { adapter, resource } = responseFixture(
      SDL,
      {},
      { data: { r0: { ...page, totalCount } } },
    );
    await expect(adapter.list(resource("regions"), QUERY)).rejects.toMatchObject({
      kind: "server",
      delivery: "sent",
    });
  },
);

it("should_preserve_user_errors_when_errors_array_is_empty", async () => {
  const { adapter, resource } = responseFixture(
    WIDGET,
    {},
    {
      data: {
        r0: {
          widget: null,
          errors: [],
          userErrors: [{ message: "Name taken", field: "input.name" }],
        },
      },
    },
  );
  await expect(adapter.create(resource("widgets"), { name: "Taken" })).rejects.toMatchObject({
    kind: "validation",
    delivery: "answered",
    fieldErrors: { name: ["Name taken"] },
  });
});

it("should_read_declared_node_key_when_payload_names_the_resource", async () => {
  const { adapter, resource } = responseFixture(
    WIDGET,
    {},
    {
      data: { r0: { widget: { id: "1", name: "Test", errors: [] }, errors: [], userErrors: [] } },
    },
  );
  expect(await adapter.create(resource("widgets"), { name: "Test" })).toEqual({
    id: "1",
    name: "Test",
    errors: [],
  });
});

it("should_keep_domain_errors_when_invoking_a_query", async () => {
  const value = { id: "1", name: "Test", errors: [{ message: "Diagnostic" }] };
  const { adapter, operation } = responseFixture(WIDGET, {}, { data: { r0: value } });
  expect(await adapter.invoke(operation("widget"), { path: { id: "1" } })).toEqual(value);
});

it("should_ignore_domain_errors_when_mutation_does_not_declare_error_items", async () => {
  const source = WIDGET.replace("message: String!", "message: String");
  const { adapter, resource } = responseFixture(
    source,
    {},
    { data: { r0: { widget: { id: "1" }, errors: [{ message: "Diagnostic" }], userErrors: [] } } },
  );
  expect(await adapter.create(resource("widgets"), { name: "Test" })).toEqual({ id: "1" });
});

it("should_prefer_node_when_payload_also_contains_a_previous_record", async () => {
  const source = WIDGET.replace("widget: Widget errors:", "previous: Widget node: Widget errors:");
  const { adapter, resource } = responseFixture(
    source,
    {},
    {
      data: {
        r0: {
          previous: { id: "1", name: "Old" },
          node: { id: "1", name: "New" },
          errors: [],
          userErrors: [],
        },
      },
    },
  );
  expect(await adapter.create(resource("widgets"), { name: "New" })).toEqual({
    id: "1",
    name: "New",
  });
});

it("should_preserve_generic_results_when_mutation_has_no_ids_argument", async () => {
  const source = `${WIDGET}\ntype ImportRow { id: ID! errors: [Problem!]! } type ImportPayload { results: [ImportRow!]! } extend type Mutation { importWidgets(input: WidgetInput!): ImportPayload! }`;
  const value = { results: [{ id: "1", errors: [] }] };
  const { adapter, operation } = responseFixture(source, {}, { data: { r0: value } });
  expect(await adapter.invoke(operation("importWidgets"), { body: { name: "New" } })).toEqual(
    value,
  );
});

it("should_reject_unmapped_enum_when_list_metadata_reenables_filtering", async () => {
  const { resource, adapter, requests } = responseFixture(SDL, {}, { data: { r0: page } });
  const trips = resource("trips");
  const overridden = {
    ...trips,
    fields: trips.fields.map((field) =>
      field.name === "status" ? { ...field, filterOps: ["eq" as const] } : field,
    ),
  };
  await expect(
    adapter.list(overridden, {
      ...QUERY,
      filters: [{ field: "status", op: "eq", value: "PLANNED" }],
    }),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});

it("should_disable_enum_filters_when_wire_type_differs", async () => {
  const { resource, issues, adapter, requests } = responseFixture();
  expect(resource("trips").fields.find((f) => f.name === "status")?.filterOps).toEqual([]);
  expect(issues).toContainEqual(
    expect.objectContaining({ path: "TripFilter.status", resource: "trips" }),
  );
  await expect(
    adapter.list(resource("trips"), {
      ...QUERY,
      filters: [{ field: "status", op: "eq", value: "PLANNED" }],
    }),
  ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  expect(requests).toHaveLength(0);
});

it("should_encode_enum_filters_when_complete_mapping_is_declared", async () => {
  const { adapter, resource, requests } = responseFixture(
    SDL,
    {
      regions: {
        filterValues: { kind: { COUNTRY: "country", REGION: "region", DEPOT: "depot" } },
      },
    },
    { data: { r0: page } },
  );
  expect(resource("regions").fields.find((f) => f.name === "kind")?.filterOps).toEqual([
    "eq",
    "in",
  ]);
  await adapter.list(resource("regions"), {
    ...QUERY,
    filters: [{ field: "kind", op: "in", value: ["COUNTRY", "REGION"] }],
  });
  expect(JSON.parse(String(requests[0]?.body))).toMatchObject({
    variables: { v0_filter: { kind: { in: ["country", "region"] } } },
  });
});

it("should_read_direction_enum_when_order_uses_long_names", async () => {
  const { adapter, resource, requests } = responseFixture(
    SDL.replace("  ASC\n  DESC", "  ASCENDING\n  DESCENDING"),
    {},
    { data: { r0: page } },
  );
  await adapter.list(resource("regions"), { ...QUERY, sort: [{ field: "name", dir: "desc" }] });
  expect(JSON.parse(String(requests[0]?.body))).toMatchObject({
    variables: { v0_order: { direction: "DESCENDING" } },
  });
});

it("should_limit_page_size_when_resource_declares_a_maximum", async () => {
  const { adapter, resource, requests } = responseFixture(
    SDL,
    { regions: { maxPageSize: 50 } },
    { data: { r0: page } },
  );
  await expect(adapter.list(resource("regions"), QUERY)).rejects.toMatchObject({
    kind: "unsupported",
    delivery: "notSent",
  });
  expect(requests).toHaveLength(0);
});

it("should_share_selection_fragment_when_batching_node_aliases", async () => {
  const { adapter, resource, requests } = responseFixture(
    SDL,
    {},
    { data: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`r${i}`, null])) },
  );
  await adapter.getMany(
    resource("trips"),
    Array.from({ length: 100 }, (_, i) => String(i)),
  );
  const body = JSON.parse(String(requests[0]?.body));
  expect(body.query.match(/scheduledStart/g)).toHaveLength(1);
  expect(body.query).toContain("fragment");
});

it("should_select_identity_and_display_fields_when_relation_is_embedded", async () => {
  const { adapter, resource, requests } = responseFixture(
    `${SDL}\nextend type Vehicle { depot: Depot }`,
    { depots: { displayFields: ["name"] } },
    { data: { r0: { __typename: "Vehicle", id: "v1", depot: { id: "d1", name: "Lisbon" } } } },
  );
  await adapter.get(resource("vehicles"), "v1");
  expect(JSON.parse(String(requests[0]?.body)).query).not.toContain("regionId");
});
