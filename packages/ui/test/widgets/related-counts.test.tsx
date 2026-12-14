import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { RelatedCounts } from "../../src";
import { createTestAdmin, customer, order, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDERS = { label: "Orders", resource: "orders", filters: { customer_id: "{id}" } } as const;

const VALUE = '[data-slot="related-count-value"]';

function countText(): string | undefined {
  return document.querySelector(VALUE)?.textContent.replaceAll(/[^\d]/gu, "");
}

describe("related counts", () => {
  it("should_count_records_filtered_by_the_record_and_link_to_that_list", async () => {
    const sent: string[] = [];
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
        sent.push(decodeURIComponent(new URL(request.url).search));
        return HttpResponse.json({ data: [order(1)], meta: { total: 3 } });
      }),
    ]);

    const screen = await renderWithProviders(
      <RelatedCounts record={customer(4)} items={[ORDERS]} />,
      { admin },
    );

    const link = screen.getByRole("link", { name: /Orders/u });
    await expect.poll(() => countText()).toBe("3");
    await expect.element(link).toHaveAttribute("href", "/orders?f.customer_id.eq=4");
    expect(sent.some((search) => /customer_id\]?=4/u.test(search))).toBe(true);
  });

  it("should_count_a_nested_list_of_the_record_and_link_to_its_tab", async () => {
    const admin = createTestAdmin([]);
    const record = { ...customer(4), versions: [{ id: 1 }, { id: 2 }], sales: 7 };

    const screen = await renderWithProviders(
      <RelatedCounts
        record={record}
        items={[
          {
            label: "Price lists",
            count: "versions",
            to: { resource: "customers", id: "{id}", tab: "versions" },
          },
          { label: "Sales", count: (row) => Number(row["sales"]) },
        ]}
      />,
      { admin },
    );

    const link = screen.getByRole("link", { name: /Price lists/u });
    await expect.element(link).toHaveAttribute("href", "/customers/4?tab=versions");
    await expect.poll(() => link.element().textContent).toContain("2");
    await expect.element(screen.getByText("7")).toBeVisible();
  });

  it("should_mute_a_zero_and_open_a_tab_named_by_the_item", async () => {
    const admin = createTestAdmin([lumen.list("orders", [])]);

    const screen = await renderWithProviders(
      <RelatedCounts
        record={customer(4)}
        items={[{ ...ORDERS, to: { resource: "customers", id: "{id}", tab: "orders" } }]}
      />,
      { admin },
    );

    const link = screen.getByRole("link", { name: /Orders/u });
    await expect.element(link).toHaveAttribute("href", "/customers/4?tab=orders");
    await expect.poll(() => countText()).toBe("0");
    expect(document.querySelector(VALUE)?.hasAttribute("data-zero")).toBe(true);
  });

  it("should_show_counts_as_a_record_section_from_display_settings", async () => {
    const admin = createTestAdmin([
      lumen.record("products", () => product(4)),
      lumen.list("orders", [order(1), order(2)]),
    ]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          add: [
            {
              id: "activity",
              title: "Activity",
              column: "side",
              counts: [{ label: "Orders", resource: "orders", filters: { status: "paid" } }],
            },
          ],
        },
      },
    });

    await expect.element(screen.getByRole("heading", { name: "Activity" })).toBeVisible();
    await expect.poll(() => countText()).toBe("2");
  });
});
