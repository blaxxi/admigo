import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { bandTiles, deriveBand } from "../../src/widgets/insights/model/band";
import type { BandContext } from "../../src/widgets/insights/model/band";

const TODAY = "2026-11-14";
const ALL_OPS = ["eq", "neq", "lt", "lte", "gt", "gte", "in", "isNull"] as const;
const NO_STATUSES = { has: () => false };
const CONTEXT: BandContext = { statuses: NO_STATUSES, today: TODAY };

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type,
    label: name,
    nullable: false,
    readOnly: false,
    required: false,
    filterOps: ALL_OPS,
    ...extra,
  };
}

function resource(name: string, fields: readonly FieldDef[]): ResourceDef {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [field("id", "integer"), ...fields],
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}

const ORDERS = resource("orders", [
  field("status", "enum", { enumValues: ["pending", "paid", "shipped", "refunded"] }),
  field("total", "money"),
  field("refunded", "money"),
  field("placed_on", "date"),
  field("created_at", "datetime"),
]);
const TASKS = resource("tasks", [
  field("status", "enum", { enumValues: ["todo", "in_progress", "done", "canceled"] }),
  field("estimate", "integer"),
  field("due_on", "date", { nullable: true }),
  field("project_id", "string", { relation: { kind: "belongsTo", resource: "projects" } }),
  field("created_at", "datetime"),
  field("updated_at", "datetime"),
]);
const PRODUCTS = resource("products", [
  field("status", "enum", { enumValues: ["draft", "active", "archived"] }),
  field("price", "money"),
  field("image_url", "string", { nullable: true }),
  field("created_at", "datetime"),
]);
const VEHICLES = resource("vehicles", [
  field("status", "enum", { enumValues: ["active", "maintenance", "retired"] }),
  field("capacity", "number"),
  field("latitude", "number"),
  field("longitude", "number"),
]);

function kinds(def: ResourceDef, context: BandContext = CONTEXT): readonly string[] {
  return deriveBand(def, context).map((tile) => tile.id);
}

describe("metrics band derivation", () => {
  it("should_count_break_down_and_sum_revenue_when_an_order_like_resource_is_listed", () => {
    const tiles = deriveBand(ORDERS, CONTEXT);

    expect(tiles.map((tile) => tile.id)).toEqual([
      "count",
      "breakdown:status",
      "sum:total",
      "sum:refunded",
    ]);
    expect(tiles[0]).toMatchObject({ kind: "count", time: { name: "placed_on" } });
    expect(tiles[2]).toMatchObject({ polarity: "up-good", time: { name: "placed_on" } });
    expect(tiles[3]).toMatchObject({ polarity: "down-good" });
  });

  it("should_prefer_the_attention_view_over_refunds_when_one_is_configured", () => {
    const pending = [{ field: "status", op: "eq" as const, value: "pending" }];

    const tiles = deriveBand(ORDERS, {
      ...CONTEXT,
      attention: { label: "Pending", filters: pending },
    });

    expect(tiles[3]).toMatchObject({ kind: "filter", reason: "attention", filters: pending });
  });

  it("should_count_open_overdue_work_when_a_due_date_and_terminal_states_exist", () => {
    const tiles = deriveBand(TASKS, CONTEXT);

    expect(tiles.map((tile) => tile.id)).toEqual([
      "count",
      "breakdown:status",
      "sum:estimate",
      "overdue:due_on",
    ]);
    expect(tiles[3]).toMatchObject({
      filters: [
        { field: "due_on", op: "lt", value: TODAY },
        { field: "status", op: "in", value: ["todo", "in_progress"] },
      ],
    });
    expect(tiles[2]).toMatchObject({ time: { name: "created_at" } });
  });

  it("should_skip_overdue_when_the_backend_cannot_filter_by_a_range", () => {
    const limited = resource(
      "tasks",
      TASKS.fields
        .filter((candidate) => candidate.name !== "id")
        .map((candidate) => ({ ...candidate, filterOps: ["eq"] as const })),
    );

    expect(kinds(limited)).not.toContain("overdue:due_on");
  });

  it("should_average_a_unit_price_and_count_records_without_an_image", () => {
    const tiles = deriveBand(PRODUCTS, CONTEXT);

    expect(tiles.map((tile) => tile.id)).toEqual([
      "count",
      "breakdown:status",
      "average:price",
      "noImage:image_url",
    ]);
    expect(tiles[2]).toMatchObject({ fn: "average", polarity: "neutral" });
    expect(tiles[2]).not.toHaveProperty("time");
  });

  it("should_ignore_coordinates_and_average_a_plain_number", () => {
    expect(kinds(VEHICLES)).toEqual(["count", "breakdown:status", "average:capacity"]);
  });

  it("should_show_only_the_count_when_nothing_else_is_measurable", () => {
    const tags = resource("tags", [field("name", "string")]);

    expect(deriveBand(tags, CONTEXT)).toEqual([{ kind: "count", id: "count" }]);
  });

  it("should_use_the_configured_metrics_instead_of_the_derived_ones", () => {
    const tiles = bandTiles(
      ORDERS,
      [
        { kind: "value", metric: "sum:refunded", label: "Refunds", polarity: "down-good" },
        { kind: "breakdown", field: "status" },
      ],
      CONTEXT,
    );

    expect(tiles).toMatchObject([
      { kind: "value", fn: "sum", label: "Refunds", polarity: "down-good" },
      { kind: "breakdown", field: { name: "status" } },
    ]);
  });

  it("should_show_nothing_when_metrics_are_turned_off", () => {
    expect(bandTiles(ORDERS, false, CONTEXT)).toEqual([]);
  });

  it("should_name_the_missing_field_when_the_config_is_wrong", () => {
    expect(() => bandTiles(ORDERS, [{ kind: "breakdown", field: "stage" }], CONTEXT)).toThrow(
      'Metrics config for "orders": there is no field "stage".',
    );
  });
});

describe("where the band appears", () => {
  const COMMENTS = resource("comments", [
    field("body", "text"),
    field("task_id", "string", { relation: { kind: "belongsTo", resource: "tasks" } }),
    field("created_at", "datetime"),
  ]);
  const TAGS = resource("tags", [
    field("name", "string"),
    field("color", "enum", { enumValues: ["red", "blue"] }),
  ]);
  const CUSTOMERS = resource("customers", [
    field("email", "email"),
    field("status", "enum", { enumValues: ["active", "blocked"] }),
    field("balance", "money"),
  ]);
  const ACTIVITY = resource("activity_log", [
    field("action", "enum", { enumValues: ["created", "updated"] }),
    field("duration", "integer"),
    field("created_at", "datetime"),
  ]);

  it.each([
    ["orders", ORDERS],
    ["tasks", TASKS],
    ["products", PRODUCTS],
    ["vehicles", VEHICLES],
  ])("should_show_the_band_on_%s", (_name, def) => {
    expect(bandTiles(def, undefined, CONTEXT).length).toBeGreaterThan(1);
  });

  it.each([
    ["comments", COMMENTS],
    ["tags", TAGS],
    ["people", CUSTOMERS],
    ["logs", ACTIVITY],
  ])("should_leave_the_band_out_on_%s", (_name, def) => {
    expect(bandTiles(def, undefined, CONTEXT)).toEqual([]);
  });

  it("should_show_a_derived_band_anywhere_when_config_asks_for_it", () => {
    expect(bandTiles(COMMENTS, true, CONTEXT).map((tile) => tile.id)).toEqual(["count"]);
  });
});

describe("filter tiles repeated per enum value", () => {
  const UPPER: BandContext = {
    ...CONTEXT,
    enumLabel: (_field, value) => String(value).toUpperCase(),
  };
  const PER_STATUS = {
    kind: "filter" as const,
    each: "status",
    label: "{label} orders",
    filters: [{ field: "status", op: "eq" as const, value: "{value}" }],
    where: { field: "status", op: "eq" as const, value: "{value}" },
    hint: "{late} late of {label}",
    counts: { late: { field: "status", op: "eq" as const, value: "{value}" } },
  };

  it("should_repeat_the_tile_for_every_value_of_its_field_with_the_value_filled_in", () => {
    const tiles = bandTiles(ORDERS, [{ kind: "count" }, PER_STATUS], UPPER);

    expect(tiles.map((tile) => tile.id)).toEqual([
      "count:0",
      "filter:1:pending",
      "filter:1:paid",
      "filter:1:shipped",
      "filter:1:refunded",
    ]);
    expect(tiles[2]).toMatchObject({
      label: "PAID orders",
      filters: [{ field: "status", op: "eq", value: "paid" }],
      where: { field: "status", op: "eq", value: "paid" },
      hint: "{late} late of PAID",
      counts: { late: { field: "status", op: "eq", value: "paid" } },
    });
  });

  it("should_keep_the_raw_value_when_a_placeholder_stands_alone", () => {
    const LEVELS = resource("levels", [field("tier", "enum", { enumValues: [1, 2] })]);
    const tiles = bandTiles(
      LEVELS,
      [{ ...PER_STATUS, each: "tier", filters: [{ field: "tier", op: "eq", value: "{value}" }] }],
      CONTEXT,
    );

    expect(tiles.map((tile) => (tile.kind === "filter" ? tile.filters[0]?.value : null))).toEqual([
      1, 2,
    ]);
    expect(tiles[0]).toMatchObject({ label: "1 orders" });
  });

  it("should_name_a_repeat_field_that_has_no_values", () => {
    expect(() => bandTiles(ORDERS, [{ ...PER_STATUS, each: "total" }], CONTEXT)).toThrow(
      'Metrics config for "orders": "total" has no enum values to repeat a tile over.',
    );
  });
});

describe("windowed counters", () => {
  it.each(["searches24h", "callsToday", "orders_7d"])(
    "should_sum_a_counter_named_%s_without_a_time_window_of_its_own",
    (name) => {
      const scraper = resource("scrapers", [
        field("state", "enum", { enumValues: ["on", "off"] }),
        field(name, "integer"),
        field("created_at", "datetime"),
      ]);
      const tile = deriveBand(scraper, CONTEXT).find((own) => own.kind === "value");

      expect(tile).toMatchObject({ fn: "sum", field: { name } });
      expect(tile).not.toHaveProperty("time");
    },
  );
});
