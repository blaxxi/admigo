import { describe, expect, it } from "vitest";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { createTestAdmin, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const ROWS = 2;

function productsSpec({ sorts }: { readonly sorts: boolean }) {
  const spec = structuredClone(lumenStoreSpec);
  const list = spec.paths["/products"].get;
  list.parameters = list.parameters.filter((param) => sorts || param.name !== "sort");
  return spec;
}

async function renderProducts(sorts: boolean) {
  const admin = createTestAdmin(
    [lumen.list(PRODUCTS, products(ROWS))],
    {},
    {},
    productsSpec({ sorts }),
  );
  const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
  await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
  return screen;
}

describe("sort control", () => {
  it("should_hide_sorting_when_the_list_operation_takes_no_sort_parameter", async () => {
    const screen = await renderProducts(false);

    expect(screen.getByRole("button", { name: "Sort" }).elements()).toHaveLength(0);
    expect(document.querySelectorAll('[data-slot="sort-arrow"]')).toHaveLength(0);
  });

  it("should_offer_sorting_when_the_list_operation_takes_a_sort_parameter", async () => {
    const screen = await renderProducts(true);

    await expect.element(screen.getByRole("button", { name: "Sort" })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="sort-arrow"]').length).toBeGreaterThan(0);
  });
});
