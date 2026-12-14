import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { GalleryView } from "../../src";
import { createTestAdmin, customer, order, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ROWS = 3;
const ORDER_IDS = [1, 2, 3];

function listAdmin() {
  return createTestAdmin([
    lumen.list("products", products(ROWS)),
    lumen.list(
      "orders",
      ORDER_IDS.map((id) => order(id)),
    ),
    lumen.list("customers", [customer(1)]),
    lumen.list("categories", []),
  ]);
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];
}

async function renderList(resource: string) {
  const { screen } = await renderShell(`/${resource}`, { admin: listAdmin() });
  await expect.poll(() => rows().length).toBe(ROWS);
  return screen;
}

describe("row selection follows bulk actions", () => {
  it("should_offer_row_selection_when_the_resource_has_bulk_actions", async () => {
    const screen = await renderList("products");

    await expect.element(screen.getByRole("checkbox", { name: "Select all rows" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /^Select row/ }).elements()).toHaveLength(ROWS);
  });

  it("should_hide_row_selection_when_the_resource_has_no_bulk_actions", async () => {
    const screen = await renderList("orders");

    expect(screen.getByRole("checkbox").elements()).toHaveLength(0);
    rows()[0]?.focus();
    await userEvent.keyboard(" ");
    expect(rows()[0]?.getAttribute("aria-selected")).not.toBe("true");
    expect(document.querySelector('[data-slot="bulk-bar"]')).toBeNull();
  });

  it("should_leave_no_card_checkbox_when_a_gallery_resource_has_no_bulk_actions", async () => {
    const { screen } = await renderShell("/catalog", {
      admin: listAdmin(),
      pages: [{ path: "/catalog", element: <GalleryView resource="orders" /> }],
    });
    await expect
      .poll(() => document.querySelectorAll('[data-slot="gallery-card"]').length)
      .toBe(ROWS);

    expect(screen.getByRole("checkbox").elements()).toHaveLength(0);
  });
});
