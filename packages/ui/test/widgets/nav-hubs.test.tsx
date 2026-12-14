import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { act } from "../act";
import en from "../../src/shared/i18n/locales/en/admigo";
import { createTestAdmin, customer } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const COUNTERS = `${LUMEN_BASE_URL}/me`;
const OPEN_ORDERS = 4;
const NEW_CUSTOMERS = 3;
const CUSTOMER_ID = 12;
const PAGE = { kind: "offset" as const, page: 1, perPage: 50 };

const PULSE = { path: "/pulse", element: <p>Pulse body</p>, label: "Pulse" } as const;

const PEOPLE = {
  label: "People",
  describe: (count: number) => `${String(count)} people waiting`,
  items: [
    { resource: "customers", label: "Buyers" },
    { resource: "orders", label: "Purchases", title: "All purchases ever" },
    { path: "/pulse" as const, label: "Daily" },
  ],
};

const SALES = { label: "Sales", items: [PEOPLE, "products"] };

const BADGES = [
  {
    operation: "me",
    interval: false as const,
    counts: { orders: "data.open", customers: "data.fresh" },
  },
];

function counters() {
  return http.get(COUNTERS, () =>
    HttpResponse.json({ data: { open: OPEN_ORDERS, fresh: NEW_CUSTOMERS } }),
  );
}

function nav(): HTMLElement {
  const element = document.querySelector<HTMLElement>('nav[aria-label="Main"]');
  if (element === null) throw new Error("No navigation.");
  return element;
}

function navLinks(): readonly HTMLAnchorElement[] {
  return [...nav().querySelectorAll("a")];
}

function hubTabs(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="nav-hub-tabs"]');
}

function crumbTexts(): readonly string[] {
  const crumbs = document.querySelector('nav[aria-label="Breadcrumb"] ol');
  return [...(crumbs?.querySelectorAll(":scope > li:not([role=presentation])") ?? [])].map((item) =>
    item.textContent.replace(/\d+$/u, "").trim(),
  );
}

async function shell(path: string) {
  return renderShell(path, {
    admin: createTestAdmin([
      counters(),
      lumen.record("customers", () => customer(CUSTOMER_ID, { name: "Ada Byron" })),
      ...emptyLists(),
    ]),
    pages: [PULSE],
    navigation: [SALES],
    badges: BADGES,
  });
}

beforeEach(() => localStorage.clear());

function overlaps(first: DOMRect, second: DOMRect): boolean {
  return (
    first.left < second.right - 1 &&
    second.left < first.right - 1 &&
    first.top < second.bottom - 1 &&
    second.top < first.bottom - 1
  );
}

describe("navigation hints", () => {
  it.each([390, 1280])(
    "should_place_a_badge_description_beside_the_row_without_covering_other_items_at_%ipx",
    async (width) => {
      const { screen } = await renderShell("/products", {
        admin: createTestAdmin([counters(), ...emptyLists()]),
        pages: [PULSE],
        navigation: [
          {
            ...SALES,
            items: [
              {
                ...PEOPLE,
                describe: (count: number) =>
                  `${String(count)} people are waiting for a reply from the sales team before the end of the working day`,
              },
              "products",
            ],
          },
        ],
        badges: BADGES,
        viewport: { width, height: 800 },
      });
      if (width < 768) await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();
      const hub = () => navLinks().find((link) => link.textContent.includes("People"));
      await expect.poll(() => hub()?.querySelector('[data-slot="nav-badge"] .flex')).toBeTruthy();
      const trigger = hub()?.querySelector('[data-slot="nav-badge"] .flex');
      if (!(trigger instanceof HTMLElement)) throw new Error("No badge trigger.");

      await act(() => userEvent.hover(trigger));

      await expect.poll(() => document.querySelector('[data-slot="tooltip-content"]')).toBeTruthy();
      const tip = document.querySelector('[data-slot="tooltip-content"]')?.getBoundingClientRect();
      if (tip === undefined) throw new Error("No tooltip.");
      const others = navLinks().filter((link) => link !== hub());
      expect(
        others
          .filter((link) => overlaps(tip, link.getBoundingClientRect()))
          .map((link) => link.textContent),
      ).toEqual([]);
    },
  );
});

describe("navigation hubs", () => {
  it("should_show_one_row_for_a_hub_that_links_to_its_first_entry", async () => {
    await shell("/products");

    await expect
      .poll(() => navLinks().some((link) => link.textContent.includes("People")))
      .toBe(true);
    const names = navLinks().map((link) => link.textContent);
    expect(names.some((name) => name.includes("Buyers"))).toBe(false);
    expect(names.some((name) => name.includes("Purchases"))).toBe(false);
    const hub = navLinks().find((link) => link.textContent.includes("People"));
    expect(hub?.getAttribute("href")).toBe("/customers");
  });

  it("should_sum_the_entry_badges_on_the_hub_row_with_its_wording", async () => {
    await shell("/products");

    const hub = () => navLinks().find((link) => link.textContent.includes("People"));
    await expect
      .poll(() => hub()?.querySelector('[data-slot="nav-badge"]')?.textContent)
      .toContain(String(OPEN_ORDERS + NEW_CUSTOMERS));
    expect(hub()?.textContent).toContain(`${String(OPEN_ORDERS + NEW_CUSTOMERS)} people waiting`);
  });

  it("should_mark_the_hub_current_on_every_entry_page", async () => {
    await shell("/orders");

    const hub = () => navLinks().find((link) => link.textContent.includes("People"));
    await expect.poll(() => hub()?.getAttribute("aria-current")).toBe("page");
  });

  it("should_show_the_entries_as_tabs_with_counts_on_an_entry_list", async () => {
    const { screen } = await shell("/orders");

    await expect.poll(() => hubTabs()).not.toBeNull();
    const tabs = screen.getByRole("navigation", { name: "People" });
    await expect.element(tabs.getByRole("link", { name: /Buyers/u })).toBeVisible();
    await expect
      .element(tabs.getByRole("link", { name: /Purchases/u }))
      .toHaveAttribute("aria-current", "page");
    await expect.element(tabs.getByRole("link", { name: /Daily/u })).toBeVisible();
    await expect.poll(() => hubTabs()?.textContent).toContain(String(OPEN_ORDERS));

    await act(() => userEvent.click(tabs.getByRole("link", { name: /Daily/u })));

    await expect.element(screen.getByText("Pulse body")).toBeVisible();
    await expect
      .element(tabs.getByRole("link", { name: /Daily/u }))
      .toHaveAttribute("aria-current", "page");
  });

  it("should_link_the_tabs_once_under_the_base_path", async () => {
    const { screen } = await renderShell("/admin/orders", {
      admin: createTestAdmin([counters(), ...emptyLists()]),
      pages: [PULSE],
      navigation: [SALES],
      basePath: "/admin",
    });

    await expect.poll(() => hubTabs()).not.toBeNull();
    const tabs = screen.getByRole("navigation", { name: "People" });
    await expect
      .element(tabs.getByRole("link", { name: /Buyers/u }))
      .toHaveAttribute("href", "/admin/customers");
  });

  it("should_leave_the_tabs_off_record_pages", async () => {
    await shell(`/customers/${String(CUSTOMER_ID)}`);

    await expect.poll(() => crumbTexts().at(-1)).toBe("Ada Byron");
    expect(hubTabs()).toBeNull();
  });

  it("should_put_the_hub_and_entry_labels_into_the_crumbs", async () => {
    await shell("/orders");
    await expect.poll(crumbTexts).toEqual(["Lumen Store", "People", "Purchases"]);
  });

  it("should_keep_the_hub_level_above_a_record", async () => {
    await shell(`/customers/${String(CUSTOMER_ID)}`);
    await expect.poll(crumbTexts).toEqual(["Lumen Store", "People", "Buyers", "Ada Byron"]);
  });

  it("should_put_the_hub_above_a_page_entry_in_the_crumbs", async () => {
    await shell("/pulse");
    await expect.poll(crumbTexts).toEqual(["Lumen Store", "People", "Daily"]);
  });

  it("should_name_a_page_under_a_hub_resource_path_by_its_entry", async () => {
    await renderShell("/orders/insights", {
      pages: [{ path: "/orders/insights", element: <p>Insights</p>, label: "Order insights" }],
      navigation: [
        {
          label: "Shop",
          items: [
            {
              label: "Orders",
              items: [
                { resource: "orders", label: "All" },
                { path: "/orders/insights" as const, label: "Insights" },
              ],
            },
          ],
        },
      ],
    });

    await expect.poll(crumbTexts).toEqual(["Lumen Store", "Orders", "Insights"]);
    await expect.poll(() => document.title).toBe("Insights · Orders · Lumen Store");
  });

  it("should_name_the_browser_tab_by_the_entry_title", async () => {
    await shell("/orders");
    await expect.poll(() => document.title).toBe("All purchases ever · Lumen Store");
  });

  it("should_name_the_browser_tab_from_the_crumbs_without_a_title", async () => {
    await shell("/customers");
    await expect.poll(() => document.title).toBe("Buyers · People · Lumen Store");
  });

  it("should_list_hub_entries_as_hub_and_tab_in_the_palette", async () => {
    const { screen } = await shell("/products");

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
    const dialog = screen.getByRole("dialog");
    await act(() => userEvent.keyboard("people"));

    await expect.element(dialog.getByRole("option", { name: "People · Purchases" })).toBeVisible();
    await expect.element(dialog.getByRole("option", { name: "People · Buyers" })).toBeVisible();
    await expect.element(dialog.getByRole("option", { name: "People · Daily" })).toBeVisible();
  });

  it("should_go_to_top_pages_and_lists_in_sidebar_order_without_unlisted_ones", async () => {
    const { screen } = await renderShell("/products", {
      pages: [
        PULSE,
        { path: "/waiting", element: <p>Waiting</p>, label: "Waiting" },
        { path: "/today", element: <p>Today</p>, label: "Today" },
      ],
      unlisted: ["/waiting"],
      navigation: [
        {
          label: "Sales",
          items: [
            { label: "People", items: ["customers", { path: "/pulse" as const, label: "Daily" }] },
            { label: "Services", items: [{ resource: "orders", label: "Balances" }] },
            "products",
          ],
        },
      ],
    });

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
    const dialog = screen.getByRole("dialog");
    const group = dialog.getByRole("group", { name: "Go to" });
    await expect.element(group).toBeVisible();
    const names = group
      .getByRole("option")
      .elements()
      .map((option) => option.textContent);
    expect(names.slice(1, 6)).toEqual([
      "Today",
      "People · Customers",
      "People · Daily",
      "Services · Balances",
      "Products",
    ]);
    expect(names).not.toContain("Waiting");
    await act(() => userEvent.keyboard("wait"));
    await expect.element(dialog.getByRole("option", { name: "Waiting" })).toBeVisible();
  });

  it("should_name_a_hub_with_one_entry_by_the_hub_alone", async () => {
    await renderShell("/orders", {
      navigation: [{ label: "System", items: [{ label: "Services", items: ["orders"] }] }],
    });

    await expect.poll(crumbTexts).toEqual(["Lumen Store", "Services"]);
    expect(hubTabs()).toBeNull();
    expect(navLinks().some((link) => link.textContent.includes("Services"))).toBe(true);
  });

  it("should_label_a_plain_entry_apart_from_the_resource", async () => {
    await renderShell("/orders", {
      navigation: [{ label: "Shop", items: [{ resource: "orders", label: "Checkout" }] }],
    });

    await expect.poll(crumbTexts).toEqual(["Lumen Store", "Checkout"]);
    expect(navLinks().some((link) => link.textContent.includes("Checkout"))).toBe(true);
  });
});

describe("saved views in the sidebar", () => {
  const views = {
    resources: {
      orders: {
        views: [
          {
            id: "pending",
            resource: "orders",
            name: "Pending",
            scope: "global" as const,
            query: {
              filters: [{ field: "status", op: "eq" as const, value: "pending" }],
              sort: [],
              page: PAGE,
            },
          },
        ],
      },
    },
  };

  it("should_keep_saved_views_out_of_the_sidebar_when_views_is_false", async () => {
    await renderShell("/products", {
      admin: createTestAdmin(emptyLists(), views),
      navigation: [{ label: "Shop", items: [{ resource: "orders", views: false }, "products"] }],
    });

    await expect
      .poll(() => navLinks().some((link) => link.textContent.includes("Orders")))
      .toBe(true);
    expect(navLinks().some((link) => link.textContent.includes("Pending"))).toBe(false);
  });

  it("should_list_the_saved_views_of_hub_entries_under_the_hub", async () => {
    await renderShell("/products", {
      admin: createTestAdmin(emptyLists(), views),
      navigation: [{ label: "Shop", items: [{ label: "Deals", items: ["orders"] }, "products"] }],
    });

    await expect
      .poll(() => navLinks().some((link) => link.textContent.includes("Pending")))
      .toBe(true);
  });
});
