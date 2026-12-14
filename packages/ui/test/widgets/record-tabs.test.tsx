import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import type { RecordSections, RecordSettings } from "../../src";
import { createTestAdmin, customer, order, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const STOCK = "Stock by warehouse";
const STOCK_TEXT = "Warehouse view";
const NOTES = "Buyer notes";
const NOTES_TEXT = "Ships in two days";
const STOCK_COUNT = 3;
const RULES = `${LUMEN_BASE_URL}/orders/:order/refund-rules`;
const RECORD = order(22, { customer: customer(4), customer_id: 4 });

const SLOTS: RecordSections = {
  add: [
    { id: "stock", title: STOCK, render: () => <p>{STOCK_TEXT}</p> },
    { id: "notes", title: NOTES, column: "side", render: () => <p>{NOTES_TEXT}</p> },
  ],
};

const TABBED: RecordSettings = {
  tabs: [
    { id: "overview", label: "Overview" },
    { id: "stock", label: "Stock", items: ["stock"], count: () => STOCK_COUNT },
  ],
};

function products() {
  return createTestAdmin([
    lumen.record("products", () => product(4)),
    lumen.list("products", [product(4)]),
  ]);
}

function selected(): string | undefined {
  return document.querySelector('[data-slot="tabs-trigger"][aria-selected="true"]')?.textContent;
}

const PREVIEW_ROWS = 1;

function customerAdmin() {
  return createTestAdmin([
    lumen.record("customers", () => customer(4, { name: "Ada Park" })),
    lumen.list("orders", [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })]),
    lumen.list("customers", [customer(4)]),
  ]);
}

afterEach(() => cleanup());

function headers(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="related-list"] th')].map((cell) =>
    cell.textContent.trim(),
  );
}

describe("configured record tabs", () => {
  it("should_group_a_custom_section_into_its_own_tab_with_a_count", async () => {
    const { screen, router } = await renderShell("/products/4", {
      admin: products(),
      records: { products: TABBED },
      sections: { products: SLOTS },
    });

    const stock = screen.getByRole("tab", { name: /^Stock/ });
    await expect.poll(() => stock.query()?.textContent).toContain(String(STOCK_COUNT));
    expect(selected()).toContain("Overview");
    expect(screen.getByText(STOCK_TEXT).query()).toBeNull();

    await stock.click();

    await expect.element(screen.getByText(STOCK_TEXT)).toBeVisible();
    expect(router.state.location.search).toEqual({ tab: "stock" });
    expect(screen.getByText("About product 4").query()).toBeNull();
  });

  it("should_keep_the_bare_url_for_the_first_tab", async () => {
    const { screen, router } = await renderShell("/products/4?tab=stock", {
      admin: products(),
      records: { products: TABBED },
      sections: { products: SLOTS },
    });
    await expect.element(screen.getByText(STOCK_TEXT)).toBeVisible();

    await screen.getByRole("tab", { name: /^Overview/ }).click();

    await expect.element(screen.getByText("About product 4").first()).toBeVisible();
    expect(router.state.location.search).toEqual({});
  });

  it("should_put_a_side_section_into_the_side_column", async () => {
    const { screen } = await renderShell("/products/4", {
      admin: products(),
      records: { products: TABBED },
      sections: { products: SLOTS },
      viewport: { width: 1440, height: 900 },
    });

    await expect.element(screen.getByText(NOTES_TEXT)).toBeVisible();
    const rail = document.querySelector('[data-slot="record-rail-panel"]');
    expect(rail?.textContent).toContain(NOTES);
  });

  it("should_count_a_relation_tab_and_show_its_list", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        lumen.list("orders", [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })]),
        lumen.list("customers", [customer(4)]),
      ]),
      records: {
        customers: {
          shape: "standard",
          tabs: [
            { id: "about", label: "About" },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });

    const tab = screen.getByRole("tab", { name: /^Purchases/ });
    await expect.poll(() => tab.query()?.textContent).toContain("2");
    expect(document.querySelector('[data-slot="related-list"]')).toBeNull();

    await tab.click();

    await expect.poll(() => document.querySelector('[data-slot="related-list"]')).not.toBeNull();
  });

  it("should_place_a_member_read_and_a_field_section_in_a_tab", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: createTestAdmin([
        http.get(RULES, () => HttpResponse.json({ data: { limits: { maximum: 10 } } })),
        lumen.record("orders", () => RECORD),
        lumen.list("orders", [RECORD]),
        lumen.list("customers", [customer(4)]),
      ]),
      records: {
        orders: {
          tabs: [
            { id: "summary", label: "Summary" },
            { id: "rules", label: "Rules", items: ["orders.refundRules"] },
          ],
        },
      },
      sections: {
        orders: {
          reads: [{ operation: "orders.refundRules", path: "data.limits", label: "Limits" }],
        },
      },
    });
    await expect.element(screen.getByRole("tab", { name: /^Summary/ })).toBeVisible();
    expect(screen.getByRole("region", { name: "Limits" }).query()).toBeNull();

    await screen.getByRole("tab", { name: /^Rules/ }).click();

    await expect.element(screen.getByRole("region", { name: "Limits" })).toBeVisible();
  });

  it("should_leave_the_count_off_a_tab_that_opts_out", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: customerAdmin(),
      records: {
        customers: {
          shape: "standard",
          tabs: [
            { id: "about", label: "About" },
            { id: "orders", label: "Purchases", items: ["orders"], count: false },
          ],
        },
      },
    });

    const tab = screen.getByRole("tab", { name: /^Purchases/ });
    await expect.element(tab).toBeVisible();
    await expect.poll(() => document.querySelector('[data-slot="record-page"]')).not.toBeNull();
    await settled();
    expect(tab.element().textContent).toBe("Purchases");
  });

  it("should_preview_a_relation_on_the_first_tab_and_open_its_own_tab", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })]),
          lumen.list("customers", [customer(4)]),
        ],
        { resources: { customers: { relations: { orders: { pageSize: 2 } } } } },
      ),
      records: {
        customers: {
          shape: "standard",
          tabs: [
            {
              id: "about",
              label: "About",
              items: [
                { relation: "orders", limit: 1, more: { label: "All purchases", tab: "orders" } },
              ],
            },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });

    const more = screen.getByRole("button", { name: "All purchases" });
    await expect.element(more).toBeVisible();
    expect(screen.getByRole("tab", { name: /^About/ }).element().textContent).toBe("About");
    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length,
      )
      .toBe(PREVIEW_ROWS);

    await more.click();

    await expect.poll(selected).toContain("Purchases");
  });

  it("should_open_another_tab_from_a_section_on_the_first_tab", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: customerAdmin(),
      sections: {
        customers: {
          add: [
            {
              id: "summary",
              title: "Library",
              fields: ["name"],
              more: { label: "Open purchases", tab: "orders" },
            },
          ],
        },
      },
      records: {
        customers: {
          shape: "standard",
          tabs: [
            { id: "about", label: "About", items: ["summary"] },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });

    const more = screen.getByRole("region", { name: "Library" }).getByRole("button", {
      name: "Open purchases",
    });
    await expect.element(more).toBeVisible();

    await more.click();

    await expect.poll(selected).toContain("Purchases");
  });

  it("should_show_every_listed_column_of_the_relation_in_a_preview", async () => {
    await renderShell("/customers/4", {
      viewport: { width: 900, height: 800 },
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })]),
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: {
              relations: {
                orders: { columns: ["placed_on", "payment", "total", "status", "refunded"] },
              },
            },
          },
        },
      ),
      records: {
        customers: {
          shape: "profile",
          tabs: [
            {
              id: "about",
              label: "About",
              items: [
                { relation: "orders", limit: 1, more: { label: "All purchases", tab: "orders" } },
              ],
            },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });

    await expect
      .poll(() => headers())
      .toEqual(["Placed on", "Payment", "Total", "Status", "Refunded"]);
  });

  it("should_show_the_columns_a_preview_names", async () => {
    await renderShell("/customers/4", {
      admin: customerAdmin(),
      records: {
        customers: {
          tabs: [
            {
              id: "about",
              label: "About",
              items: [
                {
                  relation: "orders",
                  limit: 1,
                  columns: ["total", "placed_on"],
                  more: { label: "All purchases", tab: "orders" },
                },
              ],
            },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });

    await expect.poll(() => headers()).toEqual(["Total", "Placed on"]);
  });

  it("should_page_a_related_list_in_place_with_its_list_link", async () => {
    const { screen } = await renderShell("/customers/4?tab=orders", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })]),
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: {
              relations: { orders: { pageSize: PREVIEW_ROWS, moreLabel: "Open full list" } },
            },
          },
        },
      ),
      records: {
        customers: {
          shape: "standard",
          tabs: [
            { id: "about", label: "About" },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });
    const rows = () =>
      document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length;

    await expect.poll(rows).toBe(PREVIEW_ROWS);
    await expect.element(screen.getByRole("link", { name: "Open full list" })).toBeVisible();
    const pager = () => document.querySelector('[data-slot="related-pager"]');
    await expect.poll(() => pager()?.textContent).toContain("2");
  });

  it("should_keep_a_related_list_page_in_its_named_url_param", async () => {
    const { screen, router } = await renderShell("/customers/4?tab=orders&ordersPage=2", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list(
            "orders",
            [1, 2, 3].map((id) => order(id, { customer_id: 4 })),
          ),
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: {
              relations: { orders: { pageSize: PREVIEW_ROWS, url: { page: "ordersPage" } } },
            },
          },
        },
      ),
      records: {
        customers: {
          shape: "standard",
          tabs: [
            { id: "about", label: "About" },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });
    const pager = () => document.querySelector('[data-slot="related-pager"]')?.textContent;
    const param = () => new URLSearchParams(router.state.location.searchStr).get("ordersPage");

    await expect.poll(pager).toContain("Page 2 of 3");
    await screen.getByRole("button", { name: "Next page" }).click();
    await expect.poll(param).toBe("3");
    await expect.poll(pager).toContain("Page 3 of 3");
    router.history.back();
    await expect.poll(param).toBe("2");
    await expect.poll(pager).toContain("Page 2 of 3");
    await screen.getByRole("button", { name: "Previous page" }).click();
    await expect.poll(pager).toContain("Page 1 of 3");
    expect(param()).toBeNull();
    expect(new URLSearchParams(router.state.location.searchStr).get("tab")).toBe("orders");
  });

  it("should_page_a_related_cursor_list_by_its_next_cursor", async () => {
    const pageSize = 2;
    const next = "after-2";
    const orders = http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      return params.get("cursor") === next
        ? HttpResponse.json({ data: [order(3, { customer_id: 4 })], next_cursor: null })
        : HttpResponse.json({
            data: [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })],
            next_cursor: params.get("limit") === String(pageSize) ? next : null,
          });
    });
    const { screen } = await renderShell("/customers/4?tab=orders", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          orders,
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: { relations: { orders: { pageSize } } },
            orders: {
              listing: {
                page: { kind: "cursor", afterParam: "cursor", firstParam: "limit" },
                nextCursor: "next_cursor",
              },
            },
          },
        },
      ),
      records: {
        customers: {
          shape: "standard",
          tabs: [
            { id: "about", label: "About" },
            { id: "orders", label: "Purchases", items: ["orders"] },
          ],
        },
      },
    });
    const rows = () =>
      document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length;
    const pager = () => document.querySelector('[data-slot="related-pager"]');

    await expect.poll(rows).toBe(pageSize);
    await expect.poll(() => pager()?.textContent).toContain("Page 1");
    await screen.getByRole("button", { name: "Next page" }).click();
    await expect.poll(rows).toBe(1);
    await expect.poll(() => pager()?.textContent).toContain("Page 2");
    await expect.element(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    await screen.getByRole("button", { name: "Previous page" }).click();
    await expect.poll(rows).toBe(pageSize);
  });

  it("should_switch_between_sections_grouped_into_tabs_inside_a_tab", async () => {
    const { screen } = await renderShell("/products/4", {
      admin: products(),
      records: {
        products: {
          tabs: [
            { id: "overview", label: "Overview" },
            {
              id: "history",
              label: "History",
              items: [
                {
                  id: "logs",
                  label: "History lists",
                  tabs: [
                    { id: "stock", label: "Stock", items: ["stock"] },
                    { id: "buyers", label: "Buyers", items: ["buyers"] },
                  ],
                },
              ],
            },
          ],
        },
      },
      sections: {
        products: {
          add: [
            { id: "stock", title: STOCK, render: () => <p>{STOCK_TEXT}</p> },
            { id: "buyers", title: NOTES, render: () => <p>{NOTES_TEXT}</p> },
          ],
        },
      },
    });

    await screen.getByRole("tab", { name: /^History/ }).click();
    await expect.element(screen.getByText(STOCK_TEXT)).toBeVisible();
    expect(screen.getByText(NOTES_TEXT).query()).toBeNull();

    await screen.getByRole("tab", { name: "Buyers" }).click();

    await expect.element(screen.getByText(NOTES_TEXT)).toBeVisible();
    expect(screen.getByText(STOCK_TEXT).query()).toBeNull();
  });
});
