import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const COUNT = 45;
const PER_PAGE = 20;
const ORDERS = Array.from({ length: COUNT }, (_, index) => order(index + 1));

function admin() {
  return createTestAdmin([lumen.list("orders", ORDERS), lumen.list("customers", [customer(1)])], {
    resources: { orders: { url: { page: "page" } } },
  });
}

describe("pager as links", () => {
  it("should_turn_pages_by_links_under_the_named_param", async () => {
    const { router } = await renderShell(`/orders?pp=${String(PER_PAGE)}`, {
      admin: admin(),
      lists: { orders: { pager: "links" } },
    });

    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBeGreaterThan(0);
    const next = page.getByRole("link", { name: "Next" });
    await expect.element(next).toHaveAttribute("href", expect.stringContaining("page=2"));
    await expect.element(page.getByText(`1–20 of ${String(COUNT)}`)).toBeVisible();
    await next.click();

    await expect.element(page.getByText(`21–40 of ${String(COUNT)}`)).toBeVisible();
    expect(new URLSearchParams(router.state.location.searchStr).get("page")).toBe("2");
    const previous = page.getByRole("link", { name: "Previous" });
    await expect.element(previous).toHaveAttribute("href", expect.not.stringContaining("page="));
    await previous.click();
    await expect.element(page.getByText(`1–20 of ${String(COUNT)}`)).toBeVisible();
    expect(new URLSearchParams(router.state.location.searchStr).get("page")).toBeNull();
  });
});
