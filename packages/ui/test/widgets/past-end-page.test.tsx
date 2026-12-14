import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDERS = Array.from({ length: 3 }, (_, index) => order(index + 1));

describe("a page past the end of a list", () => {
  it("should_say_the_page_is_empty_and_offer_the_first_page", async () => {
    const { screen } = await renderShell("/orders?p=9", {
      admin: createTestAdmin([
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(1)]),
      ]),
    });

    await expect.element(screen.getByText("No orders on this page")).toBeVisible();
    expect(screen.getByText(/parts of this link were ignored/u).query()).toBeNull();

    await screen.getByRole("button", { name: "Go to the first page" }).click();

    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBe(ORDERS.length);
  });
});
