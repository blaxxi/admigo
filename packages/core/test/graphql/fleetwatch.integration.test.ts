import { required } from "./fixture.js";
import { beforeAll, describe, expect, it } from "vitest";
import { isRecord } from "../../src/primitives/value.js";
import { createAdmin, resolveConfig } from "../../src/index.js";
import type { Id } from "../../src/index.js";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import { introspectGraphqlEndpoint } from "../../src/graphql/live.js";
import type { GraphqlIntrospection } from "../../src/graphql/types.js";
import { recordId, QUERY } from "./fixture.js";

const base = process.env["FLEETWATCH_URL"] ?? "http://localhost:8070";
const issuer = process.env["FLEETWATCH_ISSUER"] ?? "http://localhost:8082/realms/fleetwatch";
const health = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1500) }).catch(
  () => undefined,
);
if (process.env["FLEETWATCH_URL"] && !health?.ok)
  throw new Error(`Configured Fleetwatch endpoint is unreachable or unhealthy: ${base}`);
const roles = ["dispatcher", "driver", "auditor"] as const;
const tokens = new Map<string, string>();
const refreshTokens = new Map<string, string>();
let generated: GraphqlIntrospection;

function adapterFor(role: string) {
  return createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    headers: () => ({ Authorization: `Bearer ${tokens.get(role)}` }),
  });
}
function resource(name: string) {
  const result = generated.config.resources.find((r) => r.name === name);
  if (!result) throw new Error(`Missing ${name}`);
  return result;
}

describe.skipIf(health === undefined)("running Fleetwatch with Keycloak", () => {
  beforeAll(async () => {
    expect(health?.ok).toBe(true);
    for (const role of roles) {
      const response = await fetch(`${issuer}/protocol/openid-connect/token`, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "password",
          client_id: "fleetwatch-cli",
          username: role,
          password: "fleetwatch-demo",
        }),
        signal: AbortSignal.timeout(5000),
      });
      expect(response.ok).toBe(true);
      const body: unknown = await response.json();
      if (
        !isRecord(body) ||
        typeof body["access_token"] !== "string" ||
        typeof body["refresh_token"] !== "string"
      )
        throw new Error("Malformed Keycloak token response");
      tokens.set(role, body["access_token"]);
      refreshTokens.set(role, body["refresh_token"]);
    }
    generated = await introspectGraphqlEndpoint({
      endpoint: `${base}/graphql`,
      headers: () => ({ Authorization: `Bearer ${tokens.get("dispatcher")}` }),
      resources: {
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
      },
    });
  }, 20_000);

  it("should_read_scoped_resources_when_using_live_fleetwatch", async () => {
    expect(generated.config.resources).toHaveLength(11);
    const dispatcher = adapterFor("dispatcher");
    const auditor = adapterFor("auditor");
    const driver = adapterFor("driver");
    const trips = resource("trips");
    const first = await dispatcher.list(trips, { ...QUERY, page: { kind: "cursor", first: 2 } });
    expect(first.items).toHaveLength(2);
    expect(first.total).toBeGreaterThan(100);
    const next = await dispatcher.list(trips, {
      ...QUERY,
      page: { kind: "cursor", first: 2, after: first.nextCursor },
    });
    expect(next.items[0]?.["id"]).not.toBe(first.items[0]?.["id"]);
    expect((await auditor.list(trips, QUERY)).total).toBe(first.total);
    const scoped = await driver.list(trips, QUERY);
    expect(scoped.total).toBeGreaterThan(0);
    expect(scoped.total).toBeLessThan(required(first.total));
    await expect(driver.list(resource("regions"), QUERY)).rejects.toMatchObject({
      kind: "forbidden",
      delivery: "answered",
    });
    const regions = await dispatcher.list(resource("regions"), QUERY);
    await expect(
      driver.getMany(resource("regions"), [recordId(required(regions.items[0])["id"])]),
    ).rejects.toMatchObject({ kind: "forbidden", delivery: "answered" });
    const admin = createAdmin(resolveConfig(generated.config, {}), { adapter: dispatcher });
    expect(
      await Promise.all(first.items.map((r) => admin.resource("trips").load(recordId(r["id"])))),
    ).toEqual(first.items);
    const related = await dispatcher.listRelated({
      parent: trips,
      child: resource("stops"),
      parentId: recordId(required(first.items[0])["id"]),
      relation: required(required(trips.relations)[0]),
      query: QUERY,
    });
    expect(related.items.length).toBeGreaterThan(0);
  });

  it("should_refresh_keycloak_tokens_when_a_live_request_returns_401", async () => {
    let accessToken = "force-unauthorized";
    let recoveries = 0;
    let unauthorized = 0;
    const adapter = createGraphqlAdapter(generated.config, {
      metadata: generated.metadata,
      headers: () => ({ Authorization: `Bearer ${accessToken}` }),
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (response.status === 401) unauthorized++;
        return response;
      },
      recover: async () => {
        recoveries++;
        const response = await fetch(`${issuer}/protocol/openid-connect/token`, {
          method: "POST",
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: "fleetwatch-cli",
            refresh_token: required(refreshTokens.get("dispatcher")),
          }),
          signal: AbortSignal.timeout(5000),
        });
        expect(response.ok).toBe(true);
        const body: unknown = await response.json();
        if (!isRecord(body) || typeof body["access_token"] !== "string")
          throw new Error("Malformed refresh token response");
        accessToken = body["access_token"];
        return true;
      },
    });
    expect((await adapter.list(resource("regions"), QUERY)).items.length).toBeGreaterThan(0);
    expect(unauthorized).toBe(1);
    expect(recoveries).toBe(1);
  });

  it("should_encode_enum_filters_and_isolate_bad_ids_when_using_live_fleetwatch", async () => {
    const trips = resource("trips");
    expect(trips.fields.find((f) => f.name === "status")?.filterOps).toEqual([]);
    expect(generated.issues).toContainEqual(expect.objectContaining({ path: "TripFilter.status" }));
    const mapped = introspectGraphql(generated.metadata.schema, {
      endpoint: `${base}/graphql`,
      resources: {
        trips: {
          filterValues: {
            status: {
              PLANNED: "planned",
              DISPATCHED: "dispatched",
              IN_TRANSIT: "in_transit",
              DELIVERED: "delivered",
              DELAYED: "delayed",
              CANCELLED: "cancelled",
            },
          },
        },
      },
    });
    const adapter = createGraphqlAdapter(mapped.config, {
      metadata: mapped.metadata,
      headers: () => ({ Authorization: `Bearer ${tokens.get("dispatcher")}` }),
    });
    const trip = required(mapped.config.resources.find((r) => r.name === "trips"));
    const page = await adapter.list(trip, {
      ...QUERY,
      filters: [{ field: "status", op: "eq", value: "PLANNED" }],
    });
    expect(page.total).toBeGreaterThan(0);
    const record = required(page.items[0]);
    expect(await adapter.getMany(trip, ["not-base64!!", recordId(record["id"])])).toEqual({
      records: [record],
      missing: ["not-base64!!"],
    });
  });

  it("should_restrict_writes_when_using_live_role_tokens", async () => {
    const dispatcher = adapterFor("dispatcher");
    const regions = resource("regions");
    const name = `Adapter test ${crypto.randomUUID()}`;
    const created = await dispatcher.create(regions, { name, kind: "COUNTRY", parentId: null });
    const id = recordId(created["id"]);
    try {
      expect((await dispatcher.update(regions, id, { name: `${name} updated` }))["name"]).toBe(
        `${name} updated`,
      );
      for (const role of ["driver", "auditor"])
        await expect(
          adapterFor(role).update(regions, id, { name: "denied" }),
        ).rejects.toMatchObject({ kind: "forbidden", delivery: "answered" });
      await expect(dispatcher.update(regions, id, { name: "" })).rejects.toMatchObject({
        kind: "validation",
        formError: "name must contain 1 to 4000 characters",
        delivery: "answered",
      });
    } finally {
      await dispatcher.delete(regions, id);
    }
    await expect(dispatcher.get(regions, id)).rejects.toMatchObject({ kind: "notFound" });
  });

  it("should_dispatch_temporary_trips_when_invoking_bulk_action", async () => {
    const adapter = adapterFor("dispatcher");
    const created: { resource: string; id: Id }[] = [];
    async function create(name: string, data: Record<string, unknown>) {
      const value = await adapter.create(resource(name), data);
      const id = recordId(value["id"]);
      created.push({ resource: name, id });
      return id;
    }
    const failures: unknown[] = [];
    try {
      const countryId = await create("regions", { name: "Adapter country", kind: "COUNTRY" });
      const parentId = await create("regions", {
        name: "Adapter region",
        kind: "REGION",
        parentId: countryId,
      });
      const regionId = await create("regions", {
        name: "Adapter depot region",
        kind: "DEPOT",
        parentId,
      });
      const depotId = await create("depots", {
        name: "Adapter depot",
        regionId,
        latitude: 38.72,
        longitude: -9.14,
      });
      const vehicleId = await create("vehicles", {
        depotId,
        type: "van",
        plate: `TEST-${crypto.randomUUID().slice(0, 8)}`,
        capacity: 1000,
        status: "AVAILABLE",
        latitude: 38.72,
        longitude: -9.14,
        odometer: 0,
      });
      const driverId = await create("drivers", {
        name: "Adapter driver",
        subject: crypto.randomUUID(),
        depotId,
        licenseClasses: ["B"],
        phones: [],
        certifications: [],
      });
      const routeId = await create("routes", {
        name: "Adapter route",
        originDepotId: depotId,
        destinationDepotId: depotId,
        distanceKm: 5,
      });
      await expect(
        adapter.create(resource("trips"), {
          routeId,
          vehicleId,
          driverId,
          status: "DISPATCHED",
          scheduledStart: "2030-01-01T10:00:00Z",
          scheduledEnd: "2030-01-01T11:00:00Z",
        }),
      ).rejects.toMatchObject({
        kind: "validation",
        fieldErrors: { status: ["New trips must be planned"] },
      });
      const tripId = await create("trips", {
        routeId,
        vehicleId,
        driverId,
        status: "PLANNED",
        scheduledStart: "2030-01-01T10:00:00Z",
        scheduledEnd: "2030-01-01T11:00:00Z",
      });
      const missing = btoa("Trip:2147483647");
      const dispatch = generated.config.operations.find((o) => o.id === "bulkDispatch");
      if (!dispatch) throw new Error("Missing bulk dispatch");
      const result = await adapter.invoke(dispatch, { body: { ids: [tripId, missing] } });
      expect(result).toMatchObject({
        succeeded: [tripId],
        unconfirmed: [],
        failed: [
          expect.objectContaining({
            id: missing,
            error: expect.objectContaining({ kind: "notFound" }),
          }),
        ],
      });
      const transition = required(
        generated.config.operations.find((o) => o.id === "transitionTrip"),
      );
      await adapter.invoke(transition, { path: { id: tripId }, body: { status: "CANCELLED" } });
      expect((await adapter.get(resource("trips"), tripId))["status"]).toBe("CANCELLED");
      const buckets = await adapter.aggregate(resource("trips"), {
        metric: { fn: "count" },
        groupBy: { field: "scheduledStart", bucket: "day" },
      });
      expect(buckets.length).toBeGreaterThan(0);
      expect(buckets.every((b) => b.key?.startsWith("2026-10") && b.value > 0)).toBe(true);
    } catch (error) {
      failures.push(error);
    } finally {
      for (const item of created.reverse())
        await adapter
          .delete(resource(item.resource), item.id)
          .catch((error: unknown) => failures.push(error));
    }
    if (failures.length) throw new AggregateError(failures, "Fleetwatch integration failed");
  }, 30_000);
});
