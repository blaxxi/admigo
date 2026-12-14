import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const RECORD_COUNT = 3;

async function productsGrid(overrides = {}, search = "") {
  const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))], overrides);
  const { screen } = await renderShell(`/${PRODUCTS}${search}`, { admin });
  await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
  return screen;
}

interface Box {
  readonly left: number;
  readonly right: number;
}

function boxOf(element: Element | null | undefined): Box {
  const rect = element?.getBoundingClientRect();
  return { left: Math.round(rect?.left ?? 0), right: Math.round(rect?.right ?? 0) };
}

function within(inner: Box, outer: Box): boolean {
  return inner.left >= outer.left && inner.right <= outer.right;
}

function headerBox(header: Element) {
  return {
    width: Math.round(header.getBoundingClientRect().width),
    cell: boxOf(header),
    label: boxOf(header.querySelector("[title]")),
    arrow: boxOf(header.querySelector('[data-slot="sort-arrow"]')),
  };
}

describe("column sorting", () => {
  it("should_offer_sort_only_for_sortable_fields_in_the_header_menu", async () => {
    const screen = await productsGrid();

    await screen.getByRole("columnheader", { name: "Status" }).getByRole("button").click();
    await expect.element(screen.getByRole("menuitem", { name: "Hide column" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Ascending" }).elements()).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("menuitem", { name: "Hide column" }))
      .not.toBeInTheDocument();

    await screen.getByRole("columnheader", { name: "Name" }).getByRole("button").click();
    await expect.element(screen.getByRole("menuitem", { name: "Ascending" })).toBeVisible();
  });

  it("should_offer_sort_when_override_marks_field_sortable", async () => {
    const screen = await productsGrid({
      resources: { products: { fields: { status: { sortable: true } } } },
    });

    await screen.getByRole("columnheader", { name: "Status" }).getByRole("button").click();

    await expect.element(screen.getByRole("menuitem", { name: "Ascending" })).toBeVisible();
  });

  it.each([
    ["Price", "price"],
    ["Name", "name"],
  ])("should_keep_the_%s_header_label_and_width_in_place_when_sorted", async (name, field) => {
    const plain = await productsGrid();
    const before = headerBox(plain.getByRole("columnheader", { name }).element());
    plain.unmount();

    const sorted = await productsGrid({}, `?s=${field}`);
    const header = sorted.getByRole("columnheader", { name }).element();
    await expect
      .poll(() => header.querySelector('[data-slot="sort-arrow"]')?.getAttribute("data-sorted"))
      .toBe("");

    const after = headerBox(header);
    expect(after.width).toBe(before.width);
    expect(after.label).toEqual(before.label);
    expect(within(after.arrow, after.cell)).toBe(true);
  });

  it("should_show_the_sort_arrow_of_an_unsorted_column_only_on_hover", async () => {
    const screen = await productsGrid();
    const header = screen.getByRole("columnheader", { name: "Price" });
    const arrow = () => header.element().querySelector('[data-slot="sort-arrow"]');
    await expect.poll(() => arrow()).not.toBeNull();
    expect(getComputedStyle(arrow() ?? document.body).opacity).toBe("0");

    await header.getByRole("button").hover();

    await expect.poll(() => getComputedStyle(arrow() ?? document.body).opacity).toBe("1");
  });
});
