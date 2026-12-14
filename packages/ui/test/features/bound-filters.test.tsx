import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import { boundIssue } from "../../src/features/filter-list/model/bound-filters";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;
const BOUNDS = { sold_on: { gte: "Sold from", lte: "Sold through" } };

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "string",
    label: name,
    nullable: false,
    readOnly: true,
    required: false,
    filterOps: [],
    ...extra,
  };
}

const sales: ResourceDef = {
  name: "sales",
  label: "Sales",
  path: "sales",
  idField: "id",
  titleField: "title",
  fields: [
    field("id", { type: "integer" }),
    field("title"),
    field("sold_on", { type: "date", filterOps: ["gte", "lte"] }),
  ],
  operations: OPERATIONS,
};

const SALES: readonly Row[] = [{ id: 1, title: "Friday sale", sold_on: "2026-11-03" }];

function saleLog(): { readonly admin: Admin; readonly asked: Query[] } {
  const asked: Query[] = [];
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["gte", "lte"],
    }),
    list: async (_def, query) => {
      asked.push(query);
      return { items: SALES, total: SALES.length };
    },
    get: async () => SALES[0] ?? {},
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [sales],
    operations: [],
  });
  return { admin: createAdmin(config, { adapter }), asked };
}

function chip(label: string): Element | null {
  return document.querySelector(`[role="group"][aria-label^="${label} "]`);
}

describe("date filters with named bounds", () => {
  it("should_show_each_bound_as_its_own_filter", async () => {
    const { admin, asked } = saleLog();
    await renderShell("/sales?f.sold_on.gte=2026-11-01&f.sold_on.lte=2026-11-05", {
      admin,
      fields: { sales: { sold_on: { filterBounds: BOUNDS.sold_on } } },
    });

    await expect.poll(() => chip("Sold from")).not.toBeNull();
    expect(chip("Sold through")).not.toBeNull();
    expect(asked.map((query) => query.filters)).toContainEqual([
      { field: "sold_on", op: "gte", value: "2026-11-01" },
      { field: "sold_on", op: "lte", value: "2026-11-05" },
    ]);
  });

  it("should_name_the_upper_bound_when_it_comes_before_the_lower", () => {
    const reversed = [
      { field: "sold_on", op: "gte" as const, value: "2026-11-05" },
      { field: "sold_on", op: "lte" as const, value: "2026-11-01" },
    ];

    expect(boundIssue(reversed, BOUNDS)).toEqual({ lower: "Sold from", upper: "Sold through" });
    expect(boundIssue(reversed.slice(0, 1), BOUNDS)).toBeUndefined();
  });

  it("should_say_the_bounds_are_out_of_order_when_the_url_reverses_them", async () => {
    const { admin, asked } = saleLog();
    const { screen } = await renderShell(
      "/sales?f.sold_on.gte=2026-11-05&f.sold_on.lte=2026-11-01",
      { admin, fields: { sales: { sold_on: { filterBounds: BOUNDS.sold_on } } } },
    );

    await expect
      .element(screen.getByText("Sold through must be on or after Sold from."))
      .toBeVisible();
    expect(screen.getByText(/Couldn.t load/u).query()).toBeNull();
    expect(asked.some((query) => query.filters.length > 0)).toBe(false);
  });
});
