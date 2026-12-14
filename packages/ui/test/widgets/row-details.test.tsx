import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDERS = [
  order(1, { lines: [{ sku: "x1" }, { sku: "x2" }], refunds: [] }),
  order(2, { payment: null, lines: [], refunds: [] }),
];
const PHONE_WIDTH = 390;
const DETAILS = { rowDetails: { fields: ["payment", "lines", "refunds"] } } as const;

function admin() {
  return createTestAdmin([lumen.list("orders", ORDERS), lumen.list("customers", [customer(1)])]);
}

function pairs(): string[][] {
  return [...document.querySelectorAll('[data-slot="row-details"] [role="listitem"]')].map(
    (row) => [
      row.querySelector("dt")?.textContent ?? "",
      row.querySelector("dd")?.textContent ?? "",
    ],
  );
}

describe("row details on resource lists", () => {
  it("should_open_the_flattened_fields_under_the_row_behind_a_toggle", async () => {
    await renderShell("/orders", { admin: admin(), lists: { orders: DETAILS } });
    const toggles = page.getByRole("button", { name: /^Details of / });
    await expect.poll(() => toggles.elements().length).toBe(1);
    const toggle = toggles.first();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector('[data-slot="row-details"]')).toBeNull();

    await userEvent.click(toggle);

    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    const region = document.getElementById(toggle.element().getAttribute("aria-controls") ?? "");
    expect(region?.dataset["slot"]).toBe("row-details");
    expect(pairs()).toEqual([
      ["method", "card"],
      ["brand", "visa"],
      ["last4", "4242"],
      ["lines[0].sku", "x1"],
      ["lines[1].sku", "x2"],
      ["refunds", "—"],
    ]);
    expect(page.getByRole("dialog").query()).toBeNull();
  });

  it("should_toggle_the_details_from_the_keyboard", async () => {
    await renderShell("/orders", { admin: admin(), lists: { orders: DETAILS } });
    const toggle = page.getByRole("button", { name: /^Details of / }).first();
    await expect.element(toggle).toBeVisible();

    toggle.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Enter}");

    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector('[data-slot="row-details"]')).toBeNull();
  });

  it("should_keep_the_toggle_and_details_usable_on_a_phone", async () => {
    await renderShell("/orders", {
      admin: admin(),
      lists: { orders: DETAILS },
      viewport: { width: PHONE_WIDTH, height: 800 },
    });
    const toggle = page.getByRole("button", { name: /^Details of / }).first();
    await expect.element(toggle).toBeVisible();

    await userEvent.click(toggle);

    const details = document.querySelector<HTMLElement>(
      '[data-slot="row-details"] [data-slot="facts"]',
    );
    await expect.poll(() => details?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);
    expect(details?.getBoundingClientRect().right ?? Infinity).toBeLessThanOrEqual(PHONE_WIDTH);
  });
});
