import { responseFixture } from "./response-fixture.js";
import { SDL } from "./fixture.js";
import { required } from "./fixture.js";
import { readFileSync } from "node:fs";
import { buildSchema, introspectionFromSchema } from "graphql";
import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/index.js";
import { introspectGraphql } from "../../src/graphql/index.js";

const sdl = readFileSync(new URL("../fixtures/fleetwatch.graphql", import.meta.url), "utf8");
const options = { endpoint: "https://fleetwatch.test/graphql" };

describe("GraphQL introspection", () => {
  it("should_discover_resources_when_schema_declares_relay_connections", () => {
    const result = introspectGraphql(sdl, options);
    const config = resolveConfig(result.config, {});
    expect(config.resources.map((r) => r.name)).toEqual([
      "depots",
      "drivers",
      "incidents",
      "maintenanceEvents",
      "regions",
      "routes",
      "shipments",
      "stops",
      "telemetryPoints",
      "trips",
      "vehicles",
    ]);
    expect(config.dataSource).toEqual({ kind: "graphql", baseUrl: options.endpoint });
    expect(config.resources.find((r) => r.name === "trips")?.operations).toEqual({
      list: true,
      get: true,
      create: true,
      update: true,
      delete: true,
    });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "adapter.configuration", path: "Query.latestPositions" }),
        expect.objectContaining({ path: "Query.dashboard" }),
        expect.objectContaining({ path: "Mutation.bulkDispatch" }),
      ]),
    );
  });

  it("should_infer_fields_when_schema_declares_types_and_inputs", () => {
    const { config, metadata } = introspectGraphql(sdl, options);
    const trip = required(config.resources.find((r) => r.name === "trips"));
    expect(trip.fields.find((f) => f.name === "status")).toMatchObject({
      type: "enum",
      enumValues: ["PLANNED", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "DELAYED", "CANCELLED"],
      sortable: true,
      filterOps: [],
    });
    expect(trip.fields.find((f) => f.name === "actualStart")).toMatchObject({
      type: "datetime",
      nullable: true,
      sortable: false,
    });
    expect(trip.relations).toEqual([
      expect.objectContaining({
        name: "stops",
        kind: "hasMany",
        resource: "stops",
      }),
    ]);
    const update = required(config.operations.find((op) => op.id === "updateTrip"));
    expect(update.body?.fields.map((f) => f.name)).not.toContain("status");
    expect(update.body?.fields.every((f) => !f.required)).toBe(true);
    expect(config.operations.find((op) => op.id === "transitionTrip")).toMatchObject({
      resource: "trips",
      scope: "member",
    });
    expect(metadata.resources["trips"]).toMatchObject({
      type: "Trip",
      list: "trips",
      update: "updateTrip",
    });
    const driver = required(config.resources.find((r) => r.name === "drivers"));
    expect(driver.fields.find((f) => f.name === "certifications")).toMatchObject({
      type: "list",
      items: {
        type: "object",
        fields: [
          expect.objectContaining({ name: "name" }),
          expect.objectContaining({ name: "expiresAt" }),
        ],
      },
    });
  });

  it("should_produce_equivalent_metadata_when_input_is_sdl_or_introspection", () => {
    const data = introspectionFromSchema(buildSchema(sdl));
    expect(introspectGraphql({ data }, options)).toEqual(introspectGraphql(sdl, options));
    expect(introspectGraphql(data, options)).toEqual(introspectGraphql(sdl, options));
  });

  it("should_map_custom_scalars_when_overrides_are_declared", () => {
    const extra = `${sdl}\nscalar Money\nscalar GeoPoint\nscalar PostalCode\nscalar Mystery\nextend type Vehicle { price: Money location: GeoPoint postal: PostalCode mystery: Mystery depot: Depot }`;
    const { config, issues } = introspectGraphql(extra, {
      ...options,
      scalars: { PostalCode: { type: "string" } },
    });
    const fields = required(config.resources.find((r) => r.name === "vehicles")).fields;
    expect(fields.find((f) => f.name === "price")).toMatchObject({
      type: "money",
      money: { scale: "decimal" },
    });
    expect(fields.find((f) => f.name === "location")).toMatchObject({ type: "json" });
    expect(fields.find((f) => f.name === "postal")).toMatchObject({ type: "string" });
    expect(fields.find((f) => f.name === "depot")).toMatchObject({
      type: "relation",
      relation: { resource: "depots", kind: "belongsTo", embedding: "object" },
    });
    expect(issues).toContainEqual(expect.objectContaining({ path: "Vehicle.mystery" }));
    expect(issues).toContainEqual(expect.objectContaining({ path: "DepotFilter.bbox" }));
  });

  it("should_accept_bindings_when_declared_fields_are_compatible", () => {
    const result = introspectGraphql(
      `${sdl}\nextend type Query { vehicle(id: ID!): Vehicle }\nextend type Mutation { updateTrips(ids: [ID!]!, input: TripUpdateInput!): BulkDispatchResult! }`,
      {
        ...options,
        resources: {
          vehicles: { get: "vehicle" },
          trips: {
            bulkUpdate: "updateTrips",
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
        },
      },
    );
    expect(result.metadata.resources["vehicles"]?.get).toBe("vehicle");
    expect(result.metadata.resources["trips"]?.bulkUpdate).toBe("updateTrips");
    expect(result.issues.some((i) => i.path === "Mutation.updateTrips")).toBe(false);
    expect(result.issues.some((i) => i.path === "Query.tripsByStatusPerDay")).toBe(false);
  });

  it("should_report_issues_when_declared_operations_are_unavailable", () => {
    expect(() => introspectGraphql("not a schema", options)).toThrow(/GraphQL schema/);
    const result = introspectGraphql(sdl, { ...options, resources: { trips: { get: "absent" } } });
    expect(result.issues).toContainEqual(expect.objectContaining({ path: "resources.trips.get" }));
    expect(result.metadata.resources["trips"]?.get).toBeUndefined();
  });
});

it("should_report_issues_when_arguments_or_payloads_are_unsupported", () => {
  const source = sdl
    .replace("regions(\n", "regions(tenant: ID!,\n")
    .replace(
      "createRegion(input: RegionCreateInput!): MutationResult!",
      "createRegion(input: RegionCreateInput!): DashboardSummary!",
    );
  const result = introspectGraphql(source, options);
  expect(result.issues).toContainEqual(expect.objectContaining({ path: "Query.regions.tenant" }));
  expect(result.issues).toContainEqual(expect.objectContaining({ path: "Mutation.createRegion" }));
});

it("should_keep_status_inference_local_when_building_neutral_fields", () => {
  const { config, issues } = introspectGraphql(sdl, options);
  const status = required(
    config.resources.find((r) => r.name === "trips")?.fields.find((f) => f.name === "status"),
  );
  expect(status).not.toHaveProperty("enumKind");
  expect(issues).toContainEqual(
    expect.objectContaining({ path: "Trip.status", message: expect.stringContaining("lifecycle") }),
  );
});

it("should_report_no_batch_read_when_get_is_unavailable", () => {
  const { adapter, resource } = responseFixture(SDL.replace("  node(id: ID!): Node", ""));
  expect(adapter.capabilities(resource("regions")).getMany).toBe("none");
});

it("should_scope_diagnostics_when_issues_have_no_resource", () => {
  const { adapter, resource } = responseFixture();
  expect(adapter.diagnostics(resource("regions")).some((i) => i.path === "Query.dashboard")).toBe(
    false,
  );
});

it("should_leave_partial_enum_mapping_disabled_when_values_are_missing", () => {
  const { resource } = responseFixture(SDL, {
    regions: { filterValues: { kind: { COUNTRY: "country" } } },
  });
  expect(resource("regions").fields.find((f) => f.name === "kind")?.filterOps).toEqual([]);
});

it("should_disable_sorting_when_direction_enum_is_incomplete", () => {
  const { resource } = responseFixture(SDL.replace("  ASC\n  DESC", "  ASC"));
  expect(resource("regions").fields.find((f) => f.name === "name")?.sortable).toBe(false);
});

it("should_disable_enum_mapping_when_wire_values_fail_input_coercion", () => {
  const { resource, issues } = responseFixture(SDL, {
    regions: { filterValues: { kind: { COUNTRY: 1, REGION: 2, DEPOT: 3 } } },
  });
  expect(resource("regions").fields.find((f) => f.name === "kind")?.filterOps).toEqual([]);
  expect(issues).toContainEqual(expect.objectContaining({ path: "RegionFilter.kind" }));
});

it("should_infer_foreign_keys_when_resource_types_match", () => {
  const { resource, issues } = responseFixture();
  for (const [owner, field, target] of [
    ["trips", "routeId", "routes"],
    ["trips", "driverId", "drivers"],
    ["drivers", "depotId", "depots"],
    ["regions", "parentId", "regions"],
    ["routes", "originDepotId", "depots"],
  ]) {
    expect(resource(required(owner)).fields.find((f) => f.name === field)?.relation).toEqual({
      kind: "belongsTo",
      resource: target,
      embedding: "id",
    });
  }
  expect(resource("trips").relations).toContainEqual(
    expect.objectContaining({ name: "stops", foreignKey: "tripId" }),
  );
  expect(issues.some((i) => i.path === "Trip.stops")).toBe(false);
});

it("should_apply_relation_override_when_foreign_key_name_is_ambiguous", () => {
  const { resource } = responseFixture(`${SDL}\nextend type Trip { ownerId: ID }`, {
    trips: { relations: { ownerId: { kind: "belongsTo", resource: "drivers" } } },
  });
  expect(resource("trips").fields.find((f) => f.name === "ownerId")?.relation).toMatchObject({
    resource: "drivers",
    embedding: "id",
  });
});

it("should_pluralize_names_when_resources_only_implement_node", () => {
  const { config } = responseFixture(
    `interface Node { id: ID! } type Category implements Node { id: ID! } type Address implements Node { id: ID! } type Query { node(id: ID!): Node }`,
  );
  expect(config.resources.map((r) => r.name)).toEqual(["addresses", "categories"]);
});

it("should_associate_exact_type_words_when_mutation_names_overlap", () => {
  const { operation, issues } = responseFixture(
    `interface Node { id: ID! } type Vehicle implements Node { id: ID! } type ElectricVehicle implements Node { id: ID! } type Query { node(id: ID!): Node } type Mutation { stopElectricVehicle(id: ID!): ElectricVehicle! archiveUnrelatedVehicle: Boolean! }`,
  );
  expect(operation("stopElectricVehicle").resource).toBe("electricVehicles");
  expect(operation("archiveUnrelatedVehicle").resource).toBeUndefined();
  expect(issues).toContainEqual(
    expect.objectContaining({ path: "Mutation.archiveUnrelatedVehicle" }),
  );
});
