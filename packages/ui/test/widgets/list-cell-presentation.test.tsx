import type { FieldDef } from "@admigo/core";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { Cell } from "../../src/entities/resource";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import { lintRendered } from "../visual-lint";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const NONE_ID = 31;
const SOME_ID = 32;

afterEach(() => cleanup());

function leafIn(rowId: number, text: string): HTMLElement | undefined {
  const row = document.querySelector(`tr[data-row-id="${String(rowId)}"]`);
  return [...(row?.querySelectorAll<HTMLElement>("*") ?? [])].find(
    (element) => element.children.length === 0 && element.textContent === text,
  );
}

function colorOf(element: HTMLElement | undefined): string {
  return element === undefined ? "" : getComputedStyle(element).color;
}

function listAdmin() {
  return createTestAdmin(
    [
      lumen.list("orders", [
        order(NONE_ID, { refunded: 0, status: "paid" }),
        order(SOME_ID, { refunded: 3, status: "paid" }),
      ]),
      lumen.list("customers", []),
    ],
    {
      resources: {
        orders: {
          fields: {
            status: { surfaces: { list: { enumLabels: { paid: "PD" } } } },
            refunded: {
              type: "number",
              tones: [{ when: { field: "refunded", op: "eq", value: 0 }, tone: "muted" }],
            },
          },
        },
      },
    },
  );
}

describe("list cell presentation", () => {
  it("should_name_a_short_choice_in_full_on_hover_in_the_list", async () => {
    await renderShell("/orders", { admin: listAdmin(), viewport: WIDE });

    const short = page.getByText("PD").first();
    await expect.element(short).toBeVisible();
    await userEvent.hover(short);

    await expect.element(page.getByText("Paid", { exact: true })).toBeVisible();
  });

  it("should_name_a_short_language_code_in_full_on_hover", async () => {
    const field = (name: string, extra: Partial<FieldDef> & Pick<FieldDef, "type">): FieldDef => ({
      name,
      label: name,
      nullable: false,
      readOnly: true,
      required: false,
      filterOps: [],
      ...extra,
    });
    const admin = createTestAdmin(
      [
        lumen.list("discoveries", [
          { id: 1, locale: "es", candidates_count: 0 },
          { id: 2, locale: "de", candidates_count: 3 },
        ]),
      ],
      {
        resources: {
          discoveries: {
            label: "Discoveries",
            path: "/discoveries",
            idField: "id",
            operations: { list: true, get: true, create: false, update: false, delete: false },
            fields: [
              field("id", { type: "integer" }),
              field("locale", {
                type: "enum",
                enumValues: ["es", "de"],
                enumLabels: { es: "Spanish", de: "German" },
                filterOps: ["eq"],
                surfaces: { list: { enumLabels: { es: "ES", de: "DE" } } },
              }),
              field("candidates_count", {
                type: "integer",
                tones: [{ when: { field: "candidates_count", op: "eq", value: 0 }, tone: "muted" }],
              }),
            ],
          },
        },
      },
    );
    await renderShell("/discoveries", { admin, viewport: WIDE });

    const code = page.getByText("ES", { exact: true });
    await expect.element(code).toBeVisible();
    await userEvent.hover(code);
    await expect.element(page.getByText("Spanish", { exact: true })).toBeVisible();

    await expect.poll(() => leafIn(1, "0")).toBeDefined();
    expect(colorOf(leafIn(1, "0"))).not.toBe(colorOf(leafIn(2, "3")));
  });

  it("should_mute_a_zero_number_cell_by_its_tone_rule", async () => {
    await renderShell("/orders", { admin: listAdmin(), viewport: WIDE });

    await expect.poll(() => leafIn(NONE_ID, "0")).toBeDefined();
    expect(colorOf(leafIn(NONE_ID, "0"))).not.toBe(colorOf(leafIn(SOME_ID, "3")));
  });

  it("should_show_each_object_of_a_list_as_a_chip_titled_by_its_item_template", async () => {
    const lines = [
      { product_id: 7, quantity: 2, unit_price: 5 },
      { product_id: 9, quantity: 1, unit_price: 8 },
    ];
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const field = def.fields.find((candidate) => candidate.name === "lines");
    if (field === undefined) throw new Error("orders has no lines");
    await renderWithProviders(
      <span data-testid="cell" className="block w-96">
        <Cell def={def} field={field} record={order(NONE_ID, { lines })} />
      </span>,
      {
        admin,
        settings: {
          fields: { orders: { lines: { item: { title: "Product {product_id} × {quantity}" } } } },
        },
      },
    );

    await expect.element(page.getByText("Product 7 × 2")).toBeVisible();
    await expect.element(page.getByText("Product 9 × 1")).toBeVisible();
    expect(page.getByText("Product 7 × 2").element().closest('[data-slot="tag"]')).not.toBeNull();
  });
});

describe("a cell button beside an empty value", () => {
  it("should_start_a_cell_button_at_its_header_when_the_value_is_empty", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1, { description: null })]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
        resources: {
          products: {
            views: [
              {
                id: "all",
                resource: "products",
                name: "All",
                scope: "global",
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 25 } },
                columns: ["name", "description"],
                isDefault: true,
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { description: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByRole("button", { name: "Archive" })).toBeVisible();
    await document.fonts.ready;

    const found = await lintRendered("list", ["table.cell-edge"]);

    expect(found.map((violation) => violation.message)).toEqual([]);
  });
});
