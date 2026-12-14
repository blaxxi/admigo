import { resolveConfig } from "@admigo/core";
import type { ConfigOverrides, GeneratedConfig, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { listArchetypes, recordShape } from "../../../src/entities/resource/model/archetype";

const EXAMPLES = "../../../../../examples/";

function isGenerated(value: unknown): value is GeneratedConfig {
  return (
    typeof value === "object" && value !== null && Array.isArray(Reflect.get(value, "resources"))
  );
}

function isOverrides(value: unknown): value is ConfigOverrides {
  return typeof value === "object" && value !== null;
}

function generatedConfig(value: unknown): unknown {
  const inner: unknown = isGenerated(value) ? value : Reflect.get(Object(value), "config");
  return inner;
}

async function demoDefs(admin: string): Promise<readonly ResourceDef[]> {
  const base = new URL(`${EXAMPLES}${admin}/src/`, import.meta.url);
  const generated = generatedConfig(
    Reflect.get(await import(new URL("admin.generated.ts", base).href), "generated"),
  );
  const overrides: unknown = Reflect.get(
    await import(new URL("admin.config.ts", base).href),
    "overrides",
  );
  if (!isGenerated(generated) || !isOverrides(overrides)) throw new Error(`No config in ${admin}.`);
  return resolveConfig(generated, overrides).resources;
}

function demo(defs: readonly ResourceDef[]) {
  const find = (name: string) => defs.find((def) => def.name === name);
  const of = (name: string) => {
    const def = find(name);
    if (def === undefined) throw new Error(`No resource ${name}.`);
    return def;
  };
  return {
    list: (name: string) => listArchetypes(of(name), find)[0],
    all: (name: string) => listArchetypes(of(name), find),
    record: (name: string) => recordShape(of(name), find),
  };
}

const lumen = demo(await demoDefs("lumen-store/admin"));
const teamflow = demo(await demoDefs("teamflow/admin"));
const fleetwatch = demo(await demoDefs("fleetwatch/admin"));

describe("demo page archetypes", () => {
  it("should_open_lumen_lists_as_tables_except_the_product_gallery", () => {
    const pages = ["products", "customers", "orders", "tags", "categories", "api-keys"].map(
      lumen.list,
    );

    expect(pages).toEqual(["gallery", "table", "table", "table", "table", "table"]);
  });

  it("should_open_teamflow_work_on_a_board_events_in_a_feed_and_the_rest_as_tables", () => {
    const pages = [
      "tasks",
      "projects",
      "activity_log",
      "comments",
      "memberships",
      "profiles",
      "labels",
      "monthly_usage",
      "invitations",
      "organizations",
    ].map(teamflow.list);

    expect(pages).toEqual([
      "board",
      "timeline",
      "feed",
      "feed",
      "table",
      "table",
      "table",
      "table",
      "table",
      "table",
    ]);
  });

  it("should_open_fleetwatch_vehicles_on_a_map_trips_on_a_timeline_and_incidents_in_a_feed", () => {
    const pages = ["vehicles", "trips", "incidents", "drivers", "regions", "shipments"].map(
      fleetwatch.list,
    );

    expect(pages).toEqual(["map", "timeline", "feed", "table", "table", "table"]);
  });

  it("should_open_fleetwatch_stops_telemetry_and_depots_as_tables_with_the_map_in_reach", () => {
    const pages = ["stops", "telemetryPoints", "depots"];

    expect(pages.map(fleetwatch.list)).toEqual(["table", "table", "table"]);
    expect(pages.every((name) => fleetwatch.all(name).includes("map"))).toBe(true);
  });

  it("should_offer_a_board_only_for_workflow_states_in_every_demo", () => {
    const boards = [
      ...["orders", "products", "customers", "categories", "api-keys", "tags"]
        .filter((name) => lumen.all(name).includes("board"))
        .map((name) => `lumen:${name}`),
      ...[
        "tasks",
        "projects",
        "memberships",
        "invitations",
        "subscriptions",
        "labels",
        "profiles",
        "organizations",
      ]
        .filter((name) => teamflow.all(name).includes("board"))
        .map((name) => `teamflow:${name}`),
      ...["trips", "vehicles", "incidents", "regions", "stops", "shipments"]
        .filter((name) => fleetwatch.all(name).includes("board"))
        .map((name) => `fleetwatch:${name}`),
    ];

    expect(boards).toEqual([
      "lumen:orders",
      "lumen:products",
      "teamflow:tasks",
      "teamflow:projects",
      "fleetwatch:trips",
      "fleetwatch:vehicles",
    ]);
  });

  it("should_keep_directory_and_lookup_views_in_the_switcher", () => {
    expect(lumen.all("customers")).toContain("directory");
    expect(teamflow.all("memberships")).toContain("directory");
    expect(lumen.all("tags")).toContain("lookup");
  });

  it("should_give_records_of_different_shapes_different_layouts", () => {
    const shapes = [
      lumen.record("products"),
      lumen.record("customers"),
      lumen.record("orders"),
      teamflow.record("tasks"),
      teamflow.record("profiles"),
    ];

    expect(shapes).toEqual(["document", "profile", "standard", "ticket", "profile"]);
  });
});
