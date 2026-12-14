import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const PRODUCTS: readonly Row[] = [
  { id: 1, slug: "harbor", name: "Harbor" },
  { id: 2, slug: "orchard", name: "Orchard" },
  { id: 3, slug: "summit", name: "Summit" },
];

const SOURCES: readonly Row[] = PRODUCTS.map((product, index) => ({
  id: index + 1,
  title: `Handbook ${String(index + 1)}`,
  product_id: product["id"],
}));

type KeyFilter = "none" | "bar" | "lookup";

const KEY_FIELD: Readonly<Record<KeyFilter, Partial<FieldDef>>> = {
  none: { filterOps: [] },
  bar: { filterOps: ["eq"] },
  lookup: { filterOps: ["eq"], absentFrom: ["filter"] },
};

function resources(filterable: KeyFilter): readonly ResourceDef[] {
  return [
    {
      name: "products",
      label: "Products",
      path: "products",
      idField: "slug",
      titleField: "name",
      fields: [
        field("id", "integer", KEY_FIELD[filterable]),
        field("slug", "string"),
        field("name", "string", { filterOps: ["eq"] }),
      ],
      operations: OPERATIONS,
    },
    {
      name: "sources",
      label: "Sources",
      path: "sources",
      idField: "id",
      titleField: "title",
      fields: [
        field("id", "integer"),
        field("title", "string"),
        field("product_id", "relation", {
          relation: { resource: "products", kind: "belongsTo", embedding: "id", key: "id" },
        }),
      ],
      operations: OPERATIONS,
    },
  ];
}

function catalog(filterable: KeyFilter): { readonly admin: Admin; readonly reads: Query[] } {
  const reads: Query[] = [];
  const tables: Readonly<Record<string, readonly Row[]>> = { products: PRODUCTS, sources: SOURCES };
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
      if (def.name === "products") reads.push(query);
      const items = (tables[def.name] ?? []).filter((row) =>
        query.filters.every((filter) => String(row[filter.field]) === String(filter.value)),
      );
      return { items, total: items.length };
    },
    get: async (def, id) => {
      const row = (tables[def.name] ?? []).find(
        (candidate) => String(candidate[def.idField]) === String(id),
      );
      if (row === undefined) throw new Error(`No ${def.name} ${String(id)}.`);
      return row;
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: resources(filterable),
  });
  return { admin: createAdmin(config, { adapter }), reads };
}

describe("relations keyed by a field the target list cannot filter by", () => {
  it("should_read_the_target_list_once_for_every_keyed_cell", async () => {
    const { admin, reads } = catalog("none");
    const { screen } = await renderShell("/sources", { admin });

    for (const product of PRODUCTS)
      await expect.element(screen.getByText(String(product["name"]))).toBeVisible();
    expect(reads.filter((query) => query.filters.length === 0)).toHaveLength(1);
  });

  it("should_look_up_each_key_with_a_filter_when_the_list_declares_one", async () => {
    const { admin, reads } = catalog("bar");
    const { screen } = await renderShell("/sources", { admin });

    await expect.element(screen.getByText("Orchard")).toBeVisible();
    expect(reads.map((query) => query.filters)).toContainEqual([
      { field: "id", op: "eq", value: 2 },
    ]);
  });

  it("should_look_up_by_a_key_that_is_absent_from_the_filter_bar", async () => {
    const { admin, reads } = catalog("lookup");
    const { screen } = await renderShell("/sources", { admin });

    await expect.element(screen.getByText("Orchard")).toBeVisible();
    expect(reads.map((query) => query.filters)).toContainEqual([
      { field: "id", op: "eq", value: 2 },
    ]);
  });

  it("should_leave_a_field_absent_from_the_filter_surface_out_of_the_filter_menu", async () => {
    const { admin } = catalog("lookup");
    const { screen } = await renderShell("/products", { admin });

    await screen.getByRole("button", { name: "Filter" }).click();
    await expect.element(screen.getByRole("option", { name: /^name$/i })).toBeVisible();
    expect(screen.getByRole("option", { name: /^id$/i }).elements()).toHaveLength(0);
  });
});
