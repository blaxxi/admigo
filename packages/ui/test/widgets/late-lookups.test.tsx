import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { gate, settled } from "../settled";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;
const lookup = gate();
const TRIPS = 6;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const DRIVERS: readonly Row[] = [{ id: 1, name: "Aïcha Benali" }];
const VEHICLES: readonly Row[] = [{ id: 7, plate: "FW-0005 heavy articulated tractor unit" }];
const TRIP_ROWS: readonly Row[] = Array.from({ length: TRIPS }, (_, index) => ({
  id: index + 1,
  reference: `TR-0${String(index + 1)}`,
  driver_id: 1,
  vehicle_id: 7,
  note: "Paris to Lyon",
}));

const resources: readonly ResourceDef[] = [
  {
    name: "drivers",
    label: "Drivers",
    path: "drivers",
    idField: "id",
    titleField: "name",
    fields: [field("id", "integer"), field("name", "string")],
    operations: OPERATIONS,
    relations: [
      {
        name: "trips",
        label: "Trips",
        resource: "trips",
        foreignKey: "driver_id",
        kind: "hasMany",
      },
    ],
  },
  {
    name: "vehicles",
    label: "Vehicles",
    path: "vehicles",
    idField: "id",
    titleField: "plate",
    fields: [field("id", "integer"), field("plate", "string")],
    operations: OPERATIONS,
  },
  {
    name: "trips",
    label: "Trips",
    path: "trips",
    idField: "id",
    titleField: "reference",
    fields: [
      field("id", "integer"),
      field("reference", "string"),
      field("driver_id", "relation", {
        filterOps: ["eq"],
        relation: { resource: "drivers", kind: "belongsTo", embedding: "id" },
      }),
      field("vehicle_id", "relation", {
        relation: { resource: "vehicles", kind: "belongsTo", embedding: "id" },
      }),
      field("note", "string"),
    ],
    operations: OPERATIONS,
  },
];

function catalog(): Admin {
  const tables: Readonly<Record<string, readonly Row[]>> = {
    drivers: DRIVERS,
    vehicles: VEHICLES,
    trips: TRIP_ROWS,
  };
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["eq"],
    }),
    list: async (def, query) => {
      const items = (tables[def.name] ?? []).filter((row) =>
        query.filters.every((filter) => String(row[filter.field]) === String(filter.value)),
      );
      return { items, total: items.length };
    },
    get: async (def, id) => {
      if (def.name === "vehicles") await lookup.passed();
      const row = (tables[def.name] ?? []).find(
        (candidate) => String(candidate["id"]) === String(id),
      );
      if (row === undefined) throw new Error(`No ${def.name} ${String(id)}.`);
      return row;
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [...resources],
  });
  return createAdmin(config, { adapter });
}

function noteCell(): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>("td")].find(
      (cell) =>
        cell.textContent === "Paris to Lyon" && cell.checkVisibility({ visibilityProperty: true }),
    ) ?? null
  );
}

describe("related table whose relation lookups land late", () => {
  it("should_not_move_its_columns_when_a_late_lookup_lands", async () => {
    const { screen } = await renderShell("/drivers/1", { admin: catalog() });
    await expect.element(screen.getByRole("heading", { name: "Aïcha Benali" })).toBeVisible();
    await settled();
    expect(noteCell()).toBeNull();

    lookup.open();
    await expect.poll(() => noteCell()).not.toBeNull();
    const before = noteCell()?.getBoundingClientRect();
    await expect
      .poll(() => document.body.textContent)
      .toContain("FW-0005 heavy articulated tractor unit");
    await settled();
    const after = noteCell()?.getBoundingClientRect();

    expect([after?.left, after?.width]).toEqual([before?.left, before?.width]);
  });
});
