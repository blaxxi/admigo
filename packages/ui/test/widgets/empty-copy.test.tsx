import { describe, expect, it } from "vitest";
import { Cell } from "../../src/entities/resource";
import { createTestAdmin, order, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const RETAIL = "Retail";
const NO_PRODUCTS = "No products on sale yet";

describe("empty copy", () => {
  it("should_show_the_field_empty_text_when_a_value_is_missing", async () => {
    const admin = createTestAdmin([], {
      resources: { orders: { fields: { total: { emptyText: RETAIL } } } },
    });
    const def = admin.resource("orders").def;
    const field = def.fields.find((candidate) => candidate.name === "total");
    if (field === undefined) throw new Error("orders has no total");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={{ ...order(1), total: null }} />,
      { admin },
    );

    await expect.element(screen.getByText(RETAIL)).toBeVisible();
  });

  it("should_use_the_resource_empty_text_when_a_list_has_no_records", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, [])], {
      resources: { products: { empty: { text: NO_PRODUCTS } } },
    });

    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });

    await expect.element(screen.getByText(NO_PRODUCTS)).toBeVisible();
  });

  it("should_keep_a_column_with_empty_text_when_most_rows_are_empty", async () => {
    const rows = products(4).map((row) => ({ ...row, price: null }));
    const admin = createTestAdmin([lumen.list(PRODUCTS, rows)], {
      resources: { products: { fields: { price: { emptyText: "Unassigned" } } } },
    });

    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });

    await expect.element(screen.getByText("Unassigned").first()).toBeVisible();
  });
});

describe("descriptions", () => {
  const ABOUT = "Products shown in the public store.";
  const HELP = "Price before tax and discounts.";

  it("should_describe_the_list_and_its_columns_when_descriptions_are_set", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(2))], {
      resources: {
        products: { description: ABOUT, fields: { price: { description: HELP } } },
      },
    });

    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });

    await expect.element(screen.getByText(ABOUT)).toBeVisible();
    const header = document.querySelector('th[data-col="price"] [data-slot="header-label"]');
    expect(header?.getAttribute("title")).toContain(HELP);
  });
});
