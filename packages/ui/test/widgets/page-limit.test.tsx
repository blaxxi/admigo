import { AdminError, createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;
const MAX_PAGE = 100;
const PRODUCT_COUNT = 130;
const SLUG = "product-120";
const GUIDE = "First-time teaching";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: true, required: false, ...extra };
}

const products: ResourceDef = {
  name: "products",
  label: "Products",
  path: "products",
  idField: "slug",
  titleField: "name",
  listing: { maxPageSize: MAX_PAGE },
  fields: [
    field("slug", "string", { filterOps: ["eq"] }),
    field("name", "string"),
    field("base_product", "relation", {
      relation: { resource: "products", kind: "belongsTo", embedding: "id" },
    }),
  ],
  operations: OPERATIONS,
};

const guides: ResourceDef = {
  name: "product-guides",
  label: "Product guides",
  path: "product-guides",
  idField: "id",
  titleField: "title",
  listing: { maxPageSize: MAX_PAGE },
  fields: [
    field("id", "integer"),
    field("title", "string"),
    field("product", "relation", {
      filterOps: ["eq"],
      relation: { resource: "products", kind: "belongsTo", embedding: "id" },
    }),
  ],
  operations: OPERATIONS,
};

const TABLES: Readonly<Record<string, readonly Row[]>> = {
  products: Array.from({ length: PRODUCT_COUNT }, (_, index) => ({
    slug: `product-${index + 1}`,
    name: `Product ${index + 1}`,
    base_product: index === 0 ? null : "product-1",
  })),
  "product-guides": [{ id: 1, title: GUIDE, product: SLUG }],
};

function matches(row: Row, query: Query): boolean {
  return query.filters.every((filter) => String(row[filter.field]) === String(filter.value));
}

function catalog(): { readonly admin: Admin; readonly sizes: number[] } {
  const sizes: number[] = [];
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
      if (query.page.kind !== "offset") throw new Error("offset paging only");
      sizes.push(query.page.perPage);
      if (query.page.perPage > MAX_PAGE)
        throw new AdminError("validation", "The per page field must not be greater than 100.");
      const rows = (TABLES[def.name] ?? []).filter((row) => matches(row, query));
      const start = (query.page.page - 1) * query.page.perPage;
      return { items: rows.slice(start, start + query.page.perPage), total: rows.length };
    },
    get: async (def, id) => {
      const row = (TABLES[def.name] ?? []).find(
        (candidate) => String(candidate[def.idField]) === String(id),
      );
      if (row === undefined) throw new AdminError("notFound", `No ${def.name} ${String(id)}.`);
      return row;
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [products, guides],
  });
  return { admin: createAdmin(config, { adapter }), sizes };
}

describe("lists with a largest page", () => {
  it("should_open_a_record_whose_lists_read_more_rows_than_one_page_holds", async () => {
    const { admin, sizes } = catalog();
    const { screen } = await renderShell(`/products/${SLUG}`, { admin });

    await expect.element(screen.getByText(GUIDE)).toBeVisible();
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MAX_PAGE);
  });

  it("should_name_a_slug_keyed_product_in_the_guide_list", async () => {
    const { admin, sizes } = catalog();
    const { screen } = await renderShell(`/product-guides`, { admin });

    await expect.element(screen.getByText("Product 120", { exact: true })).toBeVisible();
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MAX_PAGE);
  });
});
