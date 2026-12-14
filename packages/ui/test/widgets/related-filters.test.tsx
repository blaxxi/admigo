import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { act } from "../act";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

function customerWithOrders(asked: URL[], filters: boolean, search = false) {
  return createTestAdmin(
    [
      lumen.record("customers", () => customer(4, { name: "Ada Park" })),
      http.get(`${LUMEN_BASE_URL}/customers/:id/orders`, ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({ data: [order(22), order(23)], meta: { total: 2 } });
      }),
      http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({ data: [order(22), order(23)], meta: { total: 2 } });
      }),
      lumen.list("customers", [customer(4)]),
      http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({ data: [{ key: "paid", value: 2 }] });
      }),
    ],
    {
      resources: {
        customers: { relations: { orders: { filters, search } } },
        orders: { search: true },
      },
    },
  );
}

function section(): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    '[data-slot="related-list"][data-relation="orders"]',
  );
  if (found === null) throw new Error("No orders section.");
  return found;
}

describe("filters on related lists", () => {
  it("should_filter_a_related_list_from_its_own_filter_bar", async () => {
    const asked: URL[] = [];
    const { screen } = await renderShell("/customers/4", {
      admin: customerWithOrders(asked, true),
    });
    await expect.poll(() => document.querySelector('[data-relation="orders"]')).not.toBeNull();
    expect(section().querySelector('[data-slot="filter-bar"]')).not.toBeNull();

    await act(() => screen.getByRole("button", { name: "Filter" }).click());
    await act(() => screen.getByRole("option", { name: /Status/ }).click());
    const paid = screen.getByRole("option", { name: /Paid/ });
    await expect.element(paid).toBeVisible();
    await paid.click();

    await expect.poll(() => asked.some((url) => url.search.includes("paid"))).toBe(true);
  });

  it("should_offer_no_filter_bar_unless_the_relation_asks_for_one", async () => {
    const asked: URL[] = [];
    await renderShell("/customers/4", { admin: customerWithOrders(asked, false) });
    await expect.poll(() => document.querySelector('[data-relation="orders"]')).not.toBeNull();

    expect(section().querySelector('[data-slot="filter-bar"]')).toBeNull();
  });

  it("should_search_a_related_list_with_its_own_search_box", async () => {
    const asked: URL[] = [];
    await renderShell("/customers/4", { admin: customerWithOrders(asked, false, true) });
    await expect.poll(() => document.querySelector('[data-relation="orders"]')).not.toBeNull();

    const box = section().querySelector<HTMLInputElement>('input[type="search"]');
    expect(box?.getAttribute("aria-label")).toBe("Search orders");
    await act(() => userEvent.type(box ?? document.body, "late"));

    await expect.poll(() => asked.some((url) => url.search.includes("late"))).toBe(true);
  });

  it("should_offer_no_search_box_unless_the_relation_asks_for_one", async () => {
    const asked: URL[] = [];
    await renderShell("/customers/4", { admin: customerWithOrders(asked, false) });
    await expect.poll(() => document.querySelector('[data-relation="orders"]')).not.toBeNull();

    expect(section().querySelector('input[type="search"]')).toBeNull();
  });

  it("should_start_a_related_list_filtered_by_a_matching_page_param", async () => {
    const asked: URL[] = [];
    await renderShell("/customers/4?status=paid", { admin: customerWithOrders(asked, true) });
    await expect.poll(() => document.querySelector('[data-relation="orders"]')).not.toBeNull();

    await expect
      .poll(() => asked.filter((url) => !url.pathname.endsWith("/aggregate")).at(-1)?.search ?? "")
      .toContain("paid");
    await expect
      .poll(() => section().querySelector('[data-slot="filter-bar"]')?.textContent ?? "")
      .toContain("Paid");
  });

  it("should_ignore_page_params_unless_the_relation_has_filters", async () => {
    const asked: URL[] = [];
    await renderShell("/customers/4?status=paid", { admin: customerWithOrders(asked, false) });
    await expect.poll(() => document.querySelector('[data-relation="orders"]')).not.toBeNull();

    expect(asked.some((url) => url.search.includes("paid"))).toBe(false);
  });
});
