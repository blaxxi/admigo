import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PHONE = { width: 390, height: 844 } as const;
const WIDE = { width: 1440, height: 900 } as const;
const MONEY = {
  resources: {
    orders: { fields: { total: { type: "money" as const }, refunded: { type: "money" as const } } },
  },
};
const LINED = order(22, {
  customer: customer(4),
  customer_id: 4,
  total: 191.5,
  lines: [
    { product_id: 7, quantity: 2, unit_price: 45.75 },
    { product_id: 8, quantity: 1, unit_price: 100 },
  ],
});
const PRODUCTS = [product(7, { name: "Arc floor lamp" }), product(8, { name: "Linen shade" })];
const ROW_PADDING = "10px";
const THUMB_PX = 32;
const EDGE_SLACK = 1;

function linedAdmin() {
  return createTestAdmin(
    [
      lumen.record("orders", () => LINED),
      lumen.list("orders", [LINED]),
      lumen.list("customers", [customer(4)]),
      lumen.list("products", PRODUCTS),
    ],
    MONEY,
  );
}

async function renderItems(viewport: { readonly width: number; readonly height: number }) {
  const { screen } = await renderShell("/orders/22", { admin: linedAdmin(), viewport });
  await expect.element(screen.getByText("Arc floor lamp")).toBeVisible();
  return document.querySelector<HTMLElement>('[data-slot="items-table"]') ?? document.body;
}

function rows(scope: HTMLElement): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>('[data-slot="item-row"]')];
}

function part(row: HTMLElement, slot: string): HTMLElement {
  const found = row.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (found === null) throw new Error(`No ${slot}.`);
  return found;
}

function box(element: Element): DOMRect {
  return element.getBoundingClientRect();
}

function middle(element: Element): number {
  const { top, height } = box(element);
  return top + height / 2;
}

function visible(element: HTMLElement): boolean {
  return element.checkVisibility();
}

function receiptValues(scope: HTMLElement): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>('[data-slot="receipt"] dd')];
}

describe("items table", () => {
  it("should_stack_each_item_into_two_lines_when_the_container_is_narrow", async () => {
    const table = await renderItems(PHONE);

    const [first] = rows(table);
    if (first === undefined) throw new Error("No rows.");
    const name = part(first, "item-lead");
    const total = part(first, "item-total");
    const meta = part(first, "item-meta");
    const title = name.querySelector('[data-slot="record-line"] .truncate') ?? name;
    expect(meta.textContent).toBe("2 × $45.75");
    expect(total.textContent).toBe("$91.50");
    expect(visible(part(first, "item-quantity"))).toBe(false);
    expect(visible(part(first, "item-price"))).toBe(false);
    expect(Math.abs(middle(total) - middle(name))).toBeLessThanOrEqual(EDGE_SLACK);
    expect(box(meta).top).toBeGreaterThanOrEqual(box(name).bottom - EDGE_SLACK);
    expect(
      Math.abs(box(meta.firstElementChild ?? meta).left - box(title).left),
    ).toBeLessThanOrEqual(EDGE_SLACK);
    expect(getComputedStyle(meta).textAlign).not.toBe("right");
    expect(getComputedStyle(meta).fontSize).toBe("12px");
    expect(getComputedStyle(total).fontSize).toBe("13px");
    expect(getComputedStyle(total).fontWeight).toBe("600");
    expect(getComputedStyle(first).paddingTop).toBe(ROW_PADDING);
    const thumb = name.querySelector('[data-slot="record-line"] > :first-child') ?? name;
    expect(box(thumb).width).toBe(THUMB_PX);
    const values = receiptValues(table.parentElement ?? table);
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) {
      expect(Math.abs(box(value).right - box(total).right)).toBeLessThanOrEqual(EDGE_SLACK);
    }
  });

  it("should_keep_one_line_rows_with_numbers_in_their_own_columns_when_wide", async () => {
    const table = await renderItems(WIDE);

    const heads = [...table.querySelectorAll<HTMLElement>('[role="columnheader"]')];
    expect(heads.map((head) => head.textContent)).toEqual([
      "Product",
      "Quantity",
      "Unit price",
      "Total",
    ]);
    const [first, second] = rows(table);
    if (first === undefined || second === undefined) throw new Error("No rows.");
    expect(visible(part(first, "item-meta"))).toBe(false);
    const cells = ["item-lead", "item-quantity", "item-price", "item-total"].map((slot) =>
      part(first, slot),
    );
    const centers = cells.map((cell) => Math.round(middle(cell)));
    expect(new Set(centers).size).toBe(1);
    const ends = heads.slice(1);
    ["item-quantity", "item-price", "item-total"].forEach((slot, index) => {
      const head = ends[index];
      if (head === undefined) throw new Error("No head.");
      for (const row of [first, second]) {
        expect(Math.abs(box(part(row, slot)).right - box(head).right)).toBeLessThanOrEqual(
          EDGE_SLACK,
        );
      }
    });
    const total = part(first, "item-total");
    const receipt = document.querySelector<HTMLElement>('[data-slot="receipt"]');
    if (receipt === null) throw new Error("No receipt.");
    expect(box(receipt).left).toBeGreaterThanOrEqual(box(part(first, "item-quantity")).left - 1);
    for (const value of receiptValues(receipt)) {
      expect(Math.abs(box(value).right - box(total).right)).toBeLessThanOrEqual(EDGE_SLACK);
    }
    const lines = [...receipt.children] as HTMLElement[];
    const sum = lines.at(-1);
    if (sum === undefined) throw new Error("No total.");
    expect(getComputedStyle(lines[0] ?? sum).fontSize).toBe("13px");
    expect(getComputedStyle(sum).fontSize).toBe("14px");
    expect(getComputedStyle(sum).fontWeight).toBe("600");
    expect(getComputedStyle(sum).borderTopWidth).toBe("1px");
  });
});

describe("untotalled embedded table", () => {
  it("should_keep_the_amount_column_beside_the_lead_on_a_phone", async () => {
    const refunded = order(23, {
      customer: customer(4),
      customer_id: 4,
      total: 35,
      refunds: [{ reason: "Damaged in transit", created_at: "2026-11-15T19:02:00Z", amount: 35 }],
    });
    const { screen } = await renderShell("/orders/23", {
      admin: createTestAdmin(
        [
          lumen.record("orders", () => refunded),
          lumen.list("orders", [refunded]),
          lumen.list("customers", [customer(4)]),
        ],
        MONEY,
      ),
      viewport: PHONE,
    });
    await expect.element(screen.getByText("Damaged in transit")).toBeVisible();

    const table = screen.getByRole("table", { name: "Refunds" }).element();
    const header = screen.getByRole("columnheader", { name: "Amount" }).element();
    expect(visible(header as HTMLElement)).toBe(true);
    expect(Math.abs(box(header).right - box(table).right)).toBeLessThanOrEqual(EDGE_SLACK);
  });
});

describe("item links", () => {
  it("should_link_each_item_by_its_own_values", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => LINED),
        lumen.list("orders", [LINED]),
        lumen.list("customers", [customer(4)]),
        lumen.list("products", PRODUCTS),
      ],
      {
        resources: {
          orders: {
            fields: {
              ...MONEY.resources.orders.fields,
              lines: {
                link: { to: { resource: "products", id: "{product_id}" }, label: "Product page" },
              },
            },
          },
        },
      },
    );

    const { screen } = await renderShell("/orders/22", { admin, viewport: WIDE });

    await expect
      .poll(() => screen.getByRole("link", { name: "Product page" }).all().length)
      .toBe(2);
    await expect
      .element(screen.getByRole("link", { name: "Product page" }).first())
      .toHaveAttribute("href", "/products/7");
  });
});
