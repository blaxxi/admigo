import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin } from "@admigo/core";
import type { ConfigOverrides, FieldDef, GeneratedConfig } from "@admigo/core";
import { createRestAdapter } from "@admigo/core/openapi";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { lumenFetch } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const BASE = "http://shop.test/api";
const LINKED_STORE = 4;
const BARE_STORE = 5;
const OAK_TABLE = 7;
const PINE_SHELF = 8;
const OAK_CHAIR = 9;
const TABLE_LISTING = 30;
const SHELF_LISTING = 31;
const LOCKED = "Link the store to a catalog first";
const NONE: readonly never[] = [];

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const LISTINGS = [
  { id: TABLE_LISTING, title: "Table listing" },
  { id: SHELF_LISTING, title: "Shelf listing" },
];

const CATALOGS = [{ id: 2, title: "Spring catalog" }];

const STORES = [
  { id: LINKED_STORE, name: "North store", catalog_id: 2 },
  { id: BARE_STORE, name: "South store", catalog_id: null },
];

function products(): Row[] {
  return [
    { id: OAK_TABLE, name: "Oak table", listing_id: TABLE_LISTING },
    { id: PINE_SHELF, name: "Pine shelf", listing_id: null },
    { id: OAK_CHAIR, name: "Oak chair", listing_id: null },
  ];
}

const listingField = field("listing_id", "integer", { nullable: true, required: false });

const GENERATED: GeneratedConfig = {
  version: 1,
  dataSource: { kind: "openapi", specUrl: `${BASE}/openapi.json`, baseUrl: BASE },
  resources: [
    {
      name: "stores",
      label: "Stores",
      path: "/stores",
      idField: "id",
      titleField: "name",
      listing: { paginated: false },
      fields: [
        field("id", "integer", { readOnly: true }),
        field("name", "string"),
        field("catalog_id", "integer", { nullable: true }),
      ],
      operations: { list: true, get: false, create: false, update: false, delete: false },
      relations: [
        {
          name: "products",
          label: "Products",
          resource: "store-products",
          foreignKey: "store",
          kind: "hasMany",
          operationId: "list_store_products",
        },
      ],
    },
    {
      name: "store-products",
      label: "Products",
      path: "/stores/{store}/products",
      idField: "id",
      titleField: "name",
      listing: { paginated: false },
      fields: [field("id", "integer", { readOnly: true }), field("name", "string"), listingField],
      operations: { list: false, get: false, create: false, update: false, delete: false },
    },
  ],
  operations: [
    {
      id: "list_store_products",
      method: "get",
      path: "/stores/{store}/products",
      label: "List store products",
      tags: [],
      params: [{ name: "store", in: "path", required: true, field: field("store", "integer") }],
      resource: "store-products",
      scope: "collection",
      crud: "list",
    },
    {
      id: "link_product",
      method: "post",
      path: "/products/{product}",
      label: "Link product",
      tags: [],
      params: [{ name: "product", in: "path", required: true, field: field("product", "integer") }],
      body: {
        contentTypes: ["application/json"],
        fields: [listingField],
        fieldsByContentType: { "application/json": [listingField] },
        required: false,
      },
      scope: "other",
    },
  ],
};

const LINKED: ConfigOverrides = {
  resources: {
    stores: { relations: { products: { search: true, inline: true } } },
    "store-products": {
      writes: { update: { operation: "link_product", partial: true } },
      fields: {
        listing_id: {
          label: "Listing",
          emptyText: "None",
          options: { kind: "meta", path: "listings", labelField: "title" },
          disabledWhen: { field: "$parent.catalog_id", op: "empty" },
          disabledReason: LOCKED,
        },
      },
    },
  },
};

interface Shop {
  readonly admin: Admin;
  readonly reads: () => number;
  readonly sent: Row[];
}

function shop(overrides: ConfigOverrides = LINKED): Shop {
  const rows = products();
  const sent: Row[] = [];
  let reads = 0;
  const config = resolveConfig(GENERATED, overrides);
  const fetch = lumenFetch([
    http.get(`${BASE}/stores`, () => HttpResponse.json({ data: STORES, catalogs: CATALOGS })),
    http.get(`${BASE}/stores/:store/products`, () => {
      reads += 1;
      return HttpResponse.json({ data: rows, listings: LISTINGS });
    }),
    http.post(`${BASE}/products/:product`, async ({ request, params }) => {
      const body = (await request.json()) as Row;
      sent.push({ product: Number(params["product"]), ...body });
      const at = rows.findIndex((row) => String(row["id"]) === String(params["product"]));
      rows[at] = { ...rows[at], ...body };
      return HttpResponse.json({ data: rows[at] });
    }),
  ]);
  const admin = createAdmin(config, {
    adapter: createRestAdapter(config, { mapping: "laravel", fetch }),
  });
  return { admin, reads: () => reads, sent };
}

function related(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '[data-slot="related-list"][data-relation="products"]',
  );
}

function cell(row: number, column: string): HTMLElement {
  const found = related()?.querySelector<HTMLElement>(
    `tr[data-row-id="${row}"] td[data-col="${column}"]`,
  );
  if (found === null || found === undefined) throw new Error(`No cell ${row}/${column}.`);
  return found;
}

function names(): readonly string[] {
  return [...(related()?.querySelectorAll('tbody tr[data-row-id] td[data-col="name"]') ?? NONE)]
    .map((td) => {
      const shown = td.cloneNode(true);
      if (!(shown instanceof Element)) return "";
      for (const hidden of shown.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
      return shown.textContent.trim();
    })
    .filter((text) => text !== "");
}

async function opened(store: number, setup: Shop) {
  const shell = await renderShell(`/stores/${store}`, { admin: setup.admin });
  await expect.poll(() => names().length).toBe(3);
  return shell;
}

afterEach(() => cleanup());

describe("options from a sibling array of a related list", () => {
  it("should_name_a_cell_value_from_the_sibling_array_of_the_list_response", async () => {
    await opened(LINKED_STORE, shop());

    await expect.poll(() => cell(OAK_TABLE, "listing_id").textContent).toContain("Table listing");
  });
});

describe("options from a sibling array of a list", () => {
  it("should_name_a_cell_value_from_the_sibling_array_of_the_list_response", async () => {
    await renderShell("/stores", {
      admin: shop({
        resources: {
          stores: {
            fields: {
              catalog_id: { options: { kind: "meta", path: "catalogs", labelField: "title" } },
            },
          },
        },
      }).admin,
    });

    await expect
      .poll(
        () => document.querySelector('tr[data-row-id="4"] td[data-col="catalog_id"]')?.textContent,
      )
      .toContain("Spring catalog");
  });
});

describe("inline edits in a related list", () => {
  it("should_save_a_picked_option_through_the_update_route_and_reload_the_list", async () => {
    const setup = shop();
    const { screen } = await opened(LINKED_STORE, setup);
    const before = setup.reads();

    cell(PINE_SHELF, "listing_id").focus();
    await userEvent.keyboard("{Enter}");
    await screen.getByRole("option", { name: "Shelf listing" }).click();

    await expect
      .poll(() => setup.sent)
      .toEqual([{ product: PINE_SHELF, listing_id: SHELF_LISTING }]);
    await expect.poll(() => setup.reads()).toBeGreaterThan(before);
    await expect.poll(() => cell(PINE_SHELF, "listing_id").textContent).toContain("Shelf listing");
  });

  it("should_leave_related_cells_read_only_unless_the_relation_edits_inline", async () => {
    await opened(
      LINKED_STORE,
      shop({
        ...LINKED,
        resources: { ...LINKED.resources, stores: { relations: { products: { search: true } } } },
      }),
    );

    expect(cell(PINE_SHELF, "listing_id").hasAttribute("data-editable")).toBe(false);
  });
});

describe("cells locked by a rule on the parent record", () => {
  it("should_lock_the_cells_and_say_why_when_the_parent_rule_holds", async () => {
    const { screen } = await opened(BARE_STORE, shop());

    await expect
      .poll(() => cell(PINE_SHELF, "listing_id").getAttribute("aria-readonly"))
      .toBe("true");
    expect(cell(PINE_SHELF, "listing_id").hasAttribute("data-editable")).toBe(false);
    await expect
      .element(screen.getByRole("gridcell", { name: new RegExp(LOCKED) }).first())
      .toBeInTheDocument();
  });

  it("should_show_the_reason_in_place_of_an_empty_locked_value", async () => {
    await opened(BARE_STORE, shop());

    const visible = () =>
      cell(PINE_SHELF, "listing_id").querySelector('[data-slot="cell-locked-text"]')?.textContent;
    await expect.poll(visible).toBe(LOCKED);
    expect(cell(PINE_SHELF, "listing_id").textContent).not.toContain("None");
    expect(
      cell(OAK_TABLE, "listing_id").querySelector('[data-slot="cell-locked-text"]'),
    ).toBeNull();
    expect(cell(OAK_TABLE, "listing_id").textContent).toContain("Table listing");
  });

  it("should_keep_the_cells_editable_when_the_parent_rule_fails", async () => {
    await opened(LINKED_STORE, shop());

    await expect
      .poll(() => cell(PINE_SHELF, "listing_id").hasAttribute("data-editable"))
      .toBe(true);
  });
});

describe("searching a whole related list", () => {
  it("should_filter_the_loaded_rows_by_the_typed_term", async () => {
    const { screen } = await opened(LINKED_STORE, shop());

    await screen.getByRole("searchbox", { name: /Search products/i }).fill("oak");

    await expect.poll(names).toEqual(["Oak table", "Oak chair"]);
  });
});
