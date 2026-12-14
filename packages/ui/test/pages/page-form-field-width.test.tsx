import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PHONE = { width: 390, height: 844 } as const;
const WIDE = { width: 1440, height: 900 } as const;
const SHORT_FIELDS = ["price"] as const;
const SHORT_CAP = 240;
const FULL = 0.98;

function admin() {
  return createTestAdmin(
    [
      lumen.record("products", () => product(1)),
      lumen.list("products", [product(1)]),
      lumen.list("categories", [{ id: 1, name: "Lighting", parent_id: null }]),
    ],
    { resources: { products: { fields: { price: { type: "money" } } } } },
  );
}

async function openEditPage(viewport: { width: number; height: number }) {
  const { screen } = await renderShell("/products/1/edit", { admin: admin(), viewport });
  await expect.element(screen.getByRole("button", { name: /Save/ }).first()).toBeVisible();
}

function shortFields(): { readonly field: number; readonly room: number }[] {
  return SHORT_FIELDS.map((name) => {
    const field = document.querySelector(`[data-slot="form-page"] [data-field="${name}"]`);
    const holder = field?.parentElement;
    if (field == null || holder == null) throw new Error(`No ${name} field.`);
    const style = getComputedStyle(holder);
    const room =
      holder.getBoundingClientRect().width -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight);
    return { field: field.getBoundingClientRect().width, room };
  });
}

afterEach(() => cleanup());

describe("short fields on a page form", () => {
  it("should_span_the_form_width_when_the_form_is_phone_narrow", async () => {
    await openEditPage(PHONE);

    for (const { field, room } of shortFields()) expect(field).toBeGreaterThan(room * FULL);
  });

  it("should_keep_their_width_cap_when_the_form_is_wide", async () => {
    await openEditPage(WIDE);

    for (const { field } of shortFields()) expect(field).toBeLessThanOrEqual(SHORT_CAP);
  });
});
