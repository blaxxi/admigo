import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { keyTiles, weeklyCounts } from "../../src/widgets/record-view/model/key-numbers";

const WEEKS = 3;
const TODAY = new Date(2026, 10, 14);

function field(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false };
}

function resource(
  name: string,
  fields: readonly FieldDef[],
  relations: ResourceDef["relations"] = [],
): ResourceDef {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [field("id", "integer"), ...fields],
    relations,
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}

const CUSTOMER_KEY = field("customer_id", "integer");
const ORDERS = resource("orders", [
  CUSTOMER_KEY,
  field("total", "money"),
  field("placed_on", "date"),
]);
const NOTES = resource("notes", [CUSTOMER_KEY, field("body", "text")]);
const CUSTOMERS = resource(
  "customers",
  [field("name", "string")],
  [
    {
      name: "orders",
      label: "Orders",
      resource: "orders",
      foreignKey: "customer_id",
      kind: "hasMany",
    },
    {
      name: "notes",
      label: "Notes",
      resource: "notes",
      foreignKey: "customer_id",
      kind: "hasMany",
    },
    {
      name: "tags",
      label: "Tags",
      resource: "tags",
      foreignKey: "customer_id",
      kind: "manyToMany",
    },
  ],
);
const CHILDREN: Readonly<Record<string, ResourceDef>> = { orders: ORDERS, notes: NOTES };

describe("key numbers", () => {
  it("should_lead_with_the_count_then_money_and_last_activity_of_the_first_relation", () => {
    const tiles = keyTiles(CUSTOMERS, (name) => CHILDREN[name]);

    expect(tiles.map((tile) => tile.id)).toEqual(["count:orders", "sum:orders", "latest:orders"]);
  });

  it("should_not_repeat_the_size_of_a_list_that_has_no_dates_as_a_tile", () => {
    const tiles = keyTiles(CUSTOMERS, (name) => CHILDREN[name]);

    expect(tiles.some((tile) => tile.id === "count:notes")).toBe(false);
  });

  it("should_mark_a_latest_tile_that_shows_a_planned_time", () => {
    const stops = resource("stops", [field("trip_id", "integer"), field("eta", "datetime")]);
    const trips = resource(
      "trips",
      [field("reference", "string")],
      [
        {
          name: "stops",
          label: "Stops",
          resource: "stops",
          foreignKey: "trip_id",
          kind: "hasMany",
        },
      ],
    );

    const latest = keyTiles(trips, () => stops).find((tile) => tile.kind === "latest");
    const placed = keyTiles(CUSTOMERS, (name) => CHILDREN[name]).find(
      (tile) => tile.kind === "latest",
    );

    expect(latest?.kind === "latest" && latest.planned).toBe(true);
    expect(placed?.kind === "latest" && placed.planned).toBe(false);
  });

  it("should_not_count_a_child_that_exists_once_per_parent", () => {
    const plan = {
      ...resource("subscriptions", [field("plan", "string")]),
      idField: "organization_id",
      fields: [
        {
          ...field("organization_id", "relation"),
          relation: { kind: "belongsTo", resource: "organizations" },
        },
        field("plan", "string"),
        field("created_at", "datetime"),
      ],
    } satisfies ResourceDef;
    const organizations = resource(
      "organizations",
      [field("name", "string")],
      [
        {
          name: "subscriptions",
          label: "Plan",
          resource: "subscriptions",
          foreignKey: "organization_id",
          kind: "hasMany",
        },
      ],
    );

    expect(keyTiles(organizations, () => plan)).toEqual([]);
  });

  it("should_show_nothing_when_the_record_has_no_listable_children", () => {
    expect(keyTiles(CUSTOMERS, () => undefined)).toEqual([]);
  });

  it("should_skip_a_relation_whose_key_the_child_cannot_filter_by", () => {
    const scoped = resource("notes", [field("body", "text")]);
    const closed = resource("orders", [
      { ...CUSTOMER_KEY, filterOps: ["in"] },
      field("total", "money"),
    ]);
    const children: Readonly<Record<string, ResourceDef>> = { orders: closed, notes: scoped };

    expect(keyTiles(CUSTOMERS, (name) => children[name])).toEqual([]);
  });

  it("should_fold_daily_counts_into_monday_weeks_and_drop_older_days", () => {
    const buckets = [
      { key: "2026-10-01", value: 9 },
      { key: "2026-11-02", value: 2 },
      { key: "2026-11-08", value: 1 },
      { key: "2026-11-14", value: 4 },
    ];

    expect(weeklyCounts(buckets, TODAY, WEEKS)).toEqual([0, 3, 4]);
  });
});
