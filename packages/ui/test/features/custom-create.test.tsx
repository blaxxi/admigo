import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { CreateFormContext } from "../../src";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const LABEL = "Prepare product";
const TITLE = "Prepare a product";

afterEach(() => cleanup());

function PrepareForm({ values, close }: CreateFormContext) {
  return (
    <div>
      <p>Prepared for {JSON.stringify(values)}</p>
      <button type="button" onClick={close}>
        Done
      </button>
    </div>
  );
}

function products() {
  return createTestAdmin([lumen.list("products", [product(1)])]);
}

const FORMS = {
  products: {
    create: { render: (context: CreateFormContext) => <PrepareForm {...context} /> },
    copy: { create: { label: LABEL, title: TITLE } },
  },
};

describe("custom create flow", () => {
  it("should_open_the_custom_form_over_the_list_with_its_filters_as_values", async () => {
    const { router, screen } = await renderShell("/products?f.status.eq=active", {
      admin: products(),
      forms: FORMS,
    });

    await screen.getByRole("button", { name: LABEL }).click();

    const dialog = page.getByRole("dialog", { name: TITLE });
    await expect.element(dialog.getByText('Prepared for {"status":"active"}')).toBeVisible();
    expect(router.state.location.pathname).toBe("/products");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("should_open_the_create_form_from_the_address", async () => {
    const { router } = await renderShell("/products?create=1", { admin: products(), forms: FORMS });

    await expect.element(page.getByRole("dialog", { name: TITLE })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect.poll(() => router.state.location.searchStr).not.toContain("create");
  });
});
