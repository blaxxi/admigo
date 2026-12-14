import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { act } from "../act";
import { createTestAdmin, customer, order, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { thumbCovers } from "../thumb";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const PAGE = { kind: "offset" as const, page: 1, perPage: 50 };
const SEARCH_TERM = "lamp";
const PRODUCT_COUNT = 3;
const LONG_LIST = 40;
const WATCHED_FRAMES = 30;

function view(
  id: string,
  name: string,
  filters: readonly { field: string; op: "eq"; value: string }[],
) {
  return {
    id,
    resource: "orders",
    name,
    scope: "global" as const,
    isDefault: id === "all",
    query: { filters, sort: [{ field: "placed_on", dir: "desc" as const }], page: PAGE },
  };
}

const SEARCHABLE = { resources: { products: { globalSearch: { title: "name" } } } };

const ORDER_VIEWS = {
  resources: {
    orders: {
      views: [
        view("all", "All", []),
        view("pending", "Pending", [{ field: "status", op: "eq", value: "pending" }]),
      ],
    },
  },
};

const TIGHT = { width: 800, height: 800 } as const;
const PHONE = { width: 390, height: 800 } as const;
const NARROW_PHONE = { width: 240, height: 800 } as const;

function ordersAdmin() {
  return createTestAdmin(
    [lumen.list("orders", [order(1, { customer: customer(2) })]), lumen.list("customers", [])],
    ORDER_VIEWS,
  );
}

function tab(name: string): HTMLAnchorElement {
  const nav = document.querySelector('main nav[aria-label="Views"]');
  const link = [...(nav?.querySelectorAll("a") ?? [])].find((a) => a.textContent?.startsWith(name));
  if (link === undefined) throw new Error(`No ${name} tab.`);
  return link;
}

const TOOLBAR_PX = 40;
const TAB_PX = 28;
const TARGET_PX = 24;
const GUTTER = "16px";

function rect(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) throw new Error(`No ${selector}.`);
  return element.getBoundingClientRect();
}

describe("resource list header", () => {
  it("should_name_the_view_switcher_segments_when_folded_tabs_leave_room", async () => {
    const long = (id: string) => ({
      id,
      resource: "products",
      name: `Products that are waiting for a very long review before they go live ${id}`,
      scope: "global" as const,
      query: {
        filters: [{ field: "status", op: "eq" as const, value: id }],
        sort: [],
        page: { kind: "offset" as const, page: 1, perPage: 50 },
      },
    });
    const admin = createTestAdmin([lumen.list("products", products(3))], {
      resources: {
        products: {
          views: [
            {
              ...long("all"),
              name: "All",
              isDefault: true,
              query: { ...long("all").query, filters: [] },
            },
            long("draft"),
            long("active"),
            long("archived"),
          ],
        },
      },
    });
    await renderShell("/products?view=table", {
      admin,
      viewport: { width: 1440, height: 900 },
    });
    await expect
      .poll(() => document.querySelector('[data-slot="toolbar"] [data-folded]'))
      .not.toBeNull();

    const labels = () => [
      ...document.querySelectorAll<HTMLElement>('[data-slot="view-switcher"] [data-view-label]'),
    ];
    await expect
      .poll(() => labels().every((label) => getComputedStyle(label).position !== "absolute"))
      .toBe(true);
  });

  it("should_keep_every_saved_view_tab_when_they_fit_beside_an_icon_only_switcher", async () => {
    const admin = createTestAdmin(
      [lumen.list("orders", [order(1, { customer: customer(2) })]), lumen.list("customers", [])],
      {
        resources: {
          orders: {
            views: [
              view("all", "All", []),
              view("pending", "Pending payment", [{ field: "status", op: "eq", value: "pending" }]),
              view("paid", "Paid and packed", [{ field: "status", op: "eq", value: "paid" }]),
            ],
          },
        },
      },
    );
    await renderShell("/orders", { admin, viewport: { width: 1280, height: 900 } });
    const nav = () => document.querySelector('main nav[aria-label="Views"]');
    await expect.poll(() => tab("Paid and packed")).toBeTruthy();
    await settled();

    expect(nav()?.hasAttribute("data-folded")).toBe(false);
    expect(nav()?.querySelectorAll('[data-slot="view-tab"]').length).toBe(3);
  });

  it("should_put_one_40px_view_bar_right_under_the_app_header", async () => {
    const { screen } = await renderShell("/orders", { admin: ordersAdmin() });
    await expect.element(screen.getByRole("heading", { name: "Orders" })).toBeInTheDocument();

    const header = rect('[data-slot="app-header"]');
    const toolbar = rect('[data-slot="toolbar"]');
    expect(document.querySelector('[data-slot="title-row"]')).toBeNull();
    expect(toolbar.height).toBe(TOOLBAR_PX);
    expect(toolbar.top).toBe(header.bottom);
    const style = getComputedStyle(
      document.querySelector('[data-slot="toolbar"]') ?? document.body,
    );
    expect([style.paddingInlineStart, style.paddingInlineEnd]).toEqual([GUTTER, GUTTER]);
    const heading = screen.getByRole("heading", { name: "Orders" }).element();
    expect(heading.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  });

  it("should_show_the_page_title_as_the_last_crumb_with_its_count", async () => {
    await renderShell("/orders", { admin: ordersAdmin() });

    await expect
      .poll(() => document.querySelector('[data-slot="crumb-count"]')?.textContent)
      .toBe("1");
    const page = document.querySelector('nav[aria-label="Breadcrumb"] ol [aria-current="page"]');
    expect(page?.textContent).toBe("Orders");
    expect(getComputedStyle(page ?? document.body).fontWeight).toBe("600");
    expect(getComputedStyle(page ?? document.body).fontSize).toBe("13px");
  });

  it("should_keep_filter_chips_in_the_view_bar_when_filters_are_active", async () => {
    await renderShell("/orders?f.customer_id.eq=2", { admin: ordersAdmin() });

    await expect
      .poll(() => document.querySelector('[data-slot="toolbar"] [data-slot="filter-bar"]'))
      .not.toBeNull();
    const bar = rect('[data-slot="filter-bar"]');
    const toolbar = rect('[data-slot="toolbar"]');
    expect(bar.top).toBeGreaterThanOrEqual(toolbar.top - 4);
    expect(bar.bottom).toBeLessThanOrEqual(toolbar.bottom + 4);
    expect(rect('[data-slot="list-header"]').height).toBe(TOOLBAR_PX + 1);
  });

  it("should_show_no_view_tabs_when_the_resource_has_only_the_default_view", async () => {
    const admin = createTestAdmin([lumen.list("customers", [customer(1), customer(2)])], {
      resources: { customers: { views: [{ ...view("all", "All", []), resource: "customers" }] } },
    });
    const { screen } = await renderShell("/customers", { admin });
    await expect.element(screen.getByRole("button", { name: "Display" })).toBeVisible();

    expect(document.querySelector('main nav[aria-label="Views"]')).toBeNull();
    const first = document.querySelector('[data-slot="toolbar"] button');
    expect(first?.textContent).toBe("Filter");
  });

  it("should_show_all_and_the_other_views_as_tabs_when_more_views_exist", async () => {
    await renderShell("/orders", { admin: ordersAdmin() });

    await expect.poll(() => tab("Pending")).toBeTruthy();
    expect(tab("All").getAttribute("aria-current")).toBe("page");
  });

  it("should_fold_the_views_into_one_labeled_icon_control_when_a_phone_has_no_room", async () => {
    const { screen } = await renderShell("/orders", {
      admin: ordersAdmin(),
      viewport: NARROW_PHONE,
    });
    await expect.element(screen.getByRole("button", { name: "Display" })).toBeVisible();

    const trigger = () =>
      document.querySelector<HTMLElement>('main nav[aria-label="Views"] button');
    await expect.poll(() => trigger()?.getAttribute("aria-label")).toBe("Views: All");
    expect(trigger()?.querySelector('[data-slot="views-icon"]')).not.toBeNull();
    const box = trigger()?.getBoundingClientRect();
    expect(box?.width).toBeGreaterThanOrEqual(TAB_PX);
    expect(box?.height).toBe(TAB_PX);
  });

  it("should_name_the_folded_views_control_when_no_view_matches_the_filters", async () => {
    await renderShell("/orders?f.customer_id.eq=2", {
      admin: ordersAdmin(),
      viewport: NARROW_PHONE,
    });

    const trigger = () =>
      document.querySelector<HTMLElement>('main nav[aria-label="Views"] button');
    await expect.poll(() => trigger()?.querySelector('[data-slot="views-icon"]')).not.toBeNull();
    expect(trigger()?.getAttribute("aria-label")).toBe("Views");
  });

  it("should_mark_a_column_held_at_its_minimum_width_for_the_layout_check", async () => {
    await renderShell("/orders", {
      admin: ordersAdmin(),
      viewport: TIGHT,
      metrics: { orders: false },
    });

    const floored = (id: string) =>
      document.querySelector(`th[data-col="${id}"]`)?.hasAttribute("data-floor");
    await expect
      .poll(() => ({
        held: document.querySelector("th[data-col][data-floor]") !== null,
        customer: floored("customer"),
      }))
      .toEqual({ held: true, customer: false });
  });

  it("should_offer_new_only_when_the_resource_can_create", async () => {
    const admin = createTestAdmin([lumen.list("products", products(PRODUCT_COUNT))]);
    const { screen } = await renderShell("/products", { admin });

    await expect
      .element(screen.getByRole("link", { name: "New" }))
      .toHaveAttribute("href", "/products/new");
  });

  it("should_hide_new_when_the_resource_cannot_create", async () => {
    const { screen } = await renderShell("/orders", { admin: ordersAdmin() });
    await expect.element(screen.getByRole("button", { name: "Display" })).toBeVisible();

    expect(screen.getByRole("link", { name: /^New/ }).query()).toBeNull();
  });

  it("should_draw_every_tab_count_as_a_badge_and_mark_the_active_tab_by_fill", async () => {
    await renderShell("/orders", { admin: ordersAdmin() });
    await expect.poll(() => tab("Pending").querySelector('[data-slot="tab-count"]')).not.toBeNull();
    await expect.poll(() => tab("All").querySelector('[data-slot="tab-count"]')).not.toBeNull();

    const counts = [tab("All"), tab("Pending")].map((link) =>
      getComputedStyle(link.querySelector('[data-slot="tab-count"]') ?? link),
    );
    expect(counts[0]?.fontSize).toBe(counts[1]?.fontSize);
    expect(counts[0]?.fontWeight).toBe(counts[1]?.fontWeight);
    expect(counts.map((count) => count?.height)).toEqual(["18px", "18px"]);
    expect(counts[1]?.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(tab("All").getAttribute("aria-current")).toBe("page");
    await expect.poll(() => thumbCovers(tab("All"))).toBe(true);
    const thumb = tab("All").parentElement?.querySelector('[data-slot="segment-thumb"]');
    expect(getComputedStyle(thumb ?? tab("All")).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(tab("All").getBoundingClientRect().height).toBe(TAB_PX);
    const nav = document.querySelector('main nav[aria-label="Views"]');
    expect(nav?.querySelectorAll('[data-slot="tab-indicator"], [data-hue]')).toHaveLength(0);
  });

  it("should_keep_the_resource_nav_item_active_when_a_view_is_current", async () => {
    const { screen } = await renderShell("/orders?f.status.eq=pending", {
      admin: ordersAdmin(),
    });
    const nav = screen.getByRole("navigation", { name: "Main" });

    await expect
      .element(nav.getByRole("link", { name: /^Pending/ }))
      .toHaveAttribute("aria-current", "page");
    expect(tab("Pending").getAttribute("aria-current")).toBe("page");
  });

  it("should_write_search_to_the_url_when_resource_is_searchable", async () => {
    const admin = createTestAdmin([lumen.list("products", products(PRODUCT_COUNT))], SEARCHABLE);
    const { screen, router } = await renderShell("/products", { admin });

    await screen.getByRole("button", { name: "Search products" }).click();
    await expect.element(screen.getByRole("searchbox", { name: "Search products" })).toHaveFocus();
    await userEvent.keyboard(SEARCH_TERM);

    await expect.poll(() => router.state.location.searchStr).toContain(SEARCH_TERM);
  });

  it("should_offer_search_when_the_list_declares_a_search_param", async () => {
    const admin = createTestAdmin([lumen.list("products", products(PRODUCT_COUNT))], {
      resources: { products: { search: true } },
    });
    const { screen } = await renderShell("/products", { admin });

    await expect.element(screen.getByRole("button", { name: "Search products" })).toBeVisible();
  });

  it("should_fold_search_into_more_on_a_phone_and_open_it_from_there", async () => {
    const admin = createTestAdmin([lumen.list("products", products(PRODUCT_COUNT))], SEARCHABLE);
    const { screen } = await renderShell("/products", { admin, viewport: PHONE });
    await expect.element(screen.getByRole("button", { name: "More actions" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Search products" }).query()).toBeNull();

    await screen.getByRole("button", { name: "More actions" }).click();
    await screen.getByRole("menuitem", { name: "Search products" }).click();

    await expect.element(screen.getByRole("searchbox", { name: "Search products" })).toHaveFocus();
  });

  it("should_open_and_focus_search_when_pressing_slash", async () => {
    const admin = createTestAdmin([lumen.list("products", products(PRODUCT_COUNT))], SEARCHABLE);
    const { screen } = await renderShell("/products", { admin });
    await expect.element(screen.getByRole("button", { name: "Search products" })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Search products" }).query()).toBeNull();

    await userEvent.keyboard("/");

    await expect.element(screen.getByRole("searchbox", { name: "Search products" })).toHaveFocus();
  });

  it("should_fold_filter_chips_behind_a_more_button_so_add_filter_is_never_cut", async () => {
    const { screen } = await renderShell(
      "/orders?f.status.eq=paid&f.customer_id.eq=1&f.placed_on.eq=2026-11-01",
      { admin: ordersAdmin(), viewport: { width: 1024, height: 800 } },
    );
    const add = screen.getByRole("button", { name: "Add filter" });
    await expect.element(add).toBeVisible();

    const bar = document.querySelector('[data-slot="filter-bar"]')?.getBoundingClientRect();
    const box = add.element().getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual((bar?.left ?? Infinity) - 0.5);
    expect(box.right).toBeLessThanOrEqual((bar?.right ?? -Infinity) + 0.5);
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect(add.element().contains(hit)).toBe(true);
    await expect.element(screen.getByRole("button", { name: /more filter/ })).toBeVisible();
  });

  it("should_move_active_filters_to_a_scrolling_second_row_on_a_phone", async () => {
    const { screen } = await renderShell(
      "/orders?f.status.eq=paid&f.customer_id.eq=1&f.placed_on.eq=2026-11-01",
      { admin: ordersAdmin(), viewport: PHONE },
    );
    const add = screen.getByRole("button", { name: "Add filter" });
    const clear = screen.getByRole("button", { name: "Clear" });
    await expect.element(clear).toBeVisible();

    const toolbar = rect('[data-slot="toolbar"]');
    const row = document.querySelector<HTMLElement>('[data-slot="filter-row"]');
    expect(row?.querySelector('[data-slot="filter-bar"]')).not.toBeNull();
    expect(row?.getBoundingClientRect().top).toBeGreaterThanOrEqual(toolbar.bottom);
    expect(getComputedStyle(row ?? document.body).overflowX).toBe("auto");
    expect(screen.getByRole("button", { name: /more filter/ }).query()).toBeNull();
    for (const control of [add, clear]) {
      control.element().scrollIntoView({ inline: "nearest" });
      const box = control.element().getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      expect(control.element().contains(hit)).toBe(true);
    }
    const header = document.querySelector('[data-slot="list-header"]');
    for (const control of header?.querySelectorAll("button, a") ?? []) {
      const box = control.getBoundingClientRect();
      if (box.width === 0) continue;
      const size = Math.min(box.width, box.height);
      expect(size, control.textContent ?? "").toBeGreaterThanOrEqual(TARGET_PX);
    }
  });

  it("should_keep_a_phone_view_bar_on_one_row_without_filters", async () => {
    await renderShell("/orders", { admin: ordersAdmin(), viewport: PHONE });
    await expect.poll(() => document.querySelector('[data-slot="filter-bar"]')).not.toBeNull();

    expect(document.querySelector('[data-slot="filter-row"]')).toBeNull();
    expect(rect('[data-slot="list-header"]').height).toBe(TOOLBAR_PX + 1);
  });

  it("should_edit_a_date_filter_by_typing_in_the_locale_order", async () => {
    const { screen, router } = await renderShell("/orders?f.placed_on.eq=2026-11-01", {
      admin: ordersAdmin(),
    });
    const chip = screen.getByRole("button", { name: /Nov 1/ });
    await expect.element(chip).toBeVisible();

    await chip.click();
    const typed = screen.getByRole("textbox", { name: "Placed on" });
    await expect.element(typed).toHaveValue("11/01/2026");
    await typed.fill("11/05/2026");
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => router.state.location.href).toContain("f.placed_on.eq=2026-11-05");
  });

  it("should_link_the_primary_cell_to_the_record_page", async () => {
    await renderShell("/orders", { admin: ordersAdmin() });
    await expect.poll(() => document.querySelector('[data-slot="row-link"]')).not.toBeNull();

    expect(document.querySelector('[data-slot="row-link"]')?.getAttribute("href")).toBe(
      "/orders/1",
    );
  });

  it("should_open_the_peek_on_a_plain_click_of_the_primary_link", async () => {
    const { router } = await renderShell("/orders", { admin: ordersAdmin() });
    await expect.poll(() => document.querySelector('[data-slot="row-link"]')).not.toBeNull();

    const link = document.querySelector<HTMLAnchorElement>('[data-slot="row-link"]');
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    link?.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    await expect.poll(() => router.state.location.searchStr).toContain("peek=1");
    expect(router.state.location.pathname).toBe("/orders");
  });

  it("should_not_open_the_peek_when_a_click_ends_a_text_selection_in_the_row", async () => {
    const { router } = await renderShell("/orders", { admin: ordersAdmin() });
    await expect
      .poll(() => document.querySelector('tr[data-slot="row"]'), { timeout: 5_000 })
      .not.toBeNull();
    const row = document.querySelector<HTMLElement>('tr[data-slot="row"]');
    const status = row?.querySelector('td[data-col="status"]');

    const range = document.createRange();
    range.selectNodeContents(status ?? document.body);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    await act(() => {
      status?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(router.state.location.searchStr).not.toContain("peek=");
    window.getSelection()?.removeAllRanges();
  });

  it("should_not_open_the_peek_when_a_click_starts_on_a_control_in_the_row", async () => {
    const { router } = await renderShell("/orders", { admin: ordersAdmin() });
    await expect
      .poll(() => document.querySelector('tr[data-slot="row"] a[href]'), { timeout: 5_000 })
      .not.toBeNull();
    const control = document.querySelector<HTMLElement>(
      'tr[data-slot="row"] [data-slot="row-action-group"] button',
    );

    await act(() => {
      control?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(router.state.location.searchStr).not.toContain("peek=");
  });
});

describe("small lists", () => {
  const WIDE = { width: 1440, height: 900 } as const;

  function smallAdmin(count: number) {
    const rows = Array.from({ length: count }, (_, index) =>
      customer(index + 1, { name: `Customer ${index + 1}` }),
    );
    return createTestAdmin([
      lumen.list("customers", rows),
      lumen.record("customers", () => rows[0] ?? {}),
      lumen.list("orders", []),
    ]);
  }

  function tagsAdmin(count: number) {
    const rows = Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      name: `Tag ${index + 1}`,
      slug: `tag-${index + 1}`,
    }));
    return createTestAdmin([
      lumen.list("tags", rows),
      lumen.record("tags", () => rows[0] ?? {}),
      lumen.list("products", []),
    ]);
  }

  it("should_open_no_preview_beside_a_short_list_until_a_row_is_opened", async () => {
    const { router } = await renderShell("/tags", {
      admin: tagsAdmin(PRODUCT_COUNT),
      views: {},
      viewport: WIDE,
    });
    const cell = () => document.querySelector<HTMLElement>('tr[data-slot="row"] td:nth-child(2)');
    await expect.poll(() => cell()).not.toBeNull();
    await settled();
    expect(document.querySelector('[data-slot="peek"]')).toBeNull();

    cell()?.click();

    await expect.poll(() => document.querySelector('[data-slot="peek"]')).not.toBeNull();
    expect(router.state.location.searchStr).toContain("peek=");
  });

  it("should_preview_a_record_that_cannot_be_fetched_alone_when_its_row_is_opened", async () => {
    const keys = [
      { id: 1, name: "Warehouse sync", last4: "f19a", created_at: "2026-11-05T02:52:00Z" },
      { id: 2, name: "Product feed", last4: "7bc2", created_at: "2026-10-22T03:52:00Z" },
    ];
    const { screen, router } = await renderShell("/api-keys", {
      admin: createTestAdmin([lumen.list("api-keys", keys)]),
      views: {},
      viewport: WIDE,
    });
    await expect.element(screen.getByText("Warehouse sync")).toBeVisible();
    await settled();
    expect(document.querySelector('[data-slot="peek"]')).toBeNull();
    expect(document.querySelector("tr[data-row-id][data-openable]")).toBeNull();

    await screen.getByText("Warehouse sync").click();

    const preview = screen.getByRole("complementary", { name: "Record preview" });
    await expect.element(preview.getByText("f19a")).toBeVisible();
    expect(preview.getByRole("link", { name: "Open as page" }).query()).toBeNull();
    expect(router.state.location.searchStr).toContain("peek=");
  });

  it("should_not_dock_a_record_when_the_list_would_lose_room_for_its_columns", async () => {
    const rows = Array.from({ length: PRODUCT_COUNT }, (_, index) => order(index + 1));
    await renderShell("/orders", {
      admin: createTestAdmin([
        lumen.list("orders", rows),
        lumen.record("orders", () => rows[0] ?? {}),
      ]),
      views: {},
      viewport: WIDE,
    });

    await expect.poll(() => document.querySelector('tr[data-slot="row"]')).not.toBeNull();
    await settled();
    expect(document.querySelector('[data-slot="peek"]')).toBeNull();
  });

  it("should_lay_the_table_out_for_a_docked_preview_in_the_frame_it_opens", async () => {
    const rows = Array.from({ length: LONG_LIST }, (_, index) => order(index + 1));
    await renderShell("/orders", {
      admin: createTestAdmin([
        lumen.list("orders", rows),
        lumen.record("orders", () => rows[0] ?? {}),
        lumen.list("customers", []),
      ]),
      views: {},
      viewport: { width: 1600, height: 900 },
    });
    const cell = () => document.querySelector<HTMLElement>('tr[data-slot="row"] td:nth-child(3)');
    await expect.poll(() => cell()).not.toBeNull();
    await settled();
    const scroller = () => document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');
    const overflowing: number[] = [];
    let docked = 0;
    const watch = () =>
      new Promise<void>((resolve) => {
        const step = () => {
          const peek = document.querySelector('[data-slot="peek"]');
          const grid = scroller();
          if (peek !== null && grid !== null) {
            docked += 1;
            if (docked > 1 && grid.scrollWidth > grid.clientWidth + 1) overflowing.push(docked);
          }
          if (docked >= WATCHED_FRAMES) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

    cell()?.click();
    await watch();

    expect(overflowing).toEqual([]);
  });

  it("should_shade_the_list_under_an_overlay_preview_and_close_it_on_a_click_there", async () => {
    const rows = Array.from({ length: LONG_LIST }, (_, index) => order(index + 1));
    await renderShell("/orders", {
      admin: createTestAdmin([
        lumen.list("orders", rows),
        lumen.record("orders", () => rows[0] ?? {}),
        lumen.list("customers", []),
      ]),
      views: {},
      viewport: { width: 1100, height: 800 },
    });
    const cell = () => document.querySelector<HTMLElement>('tr[data-slot="row"] td:nth-child(3)');
    await expect.poll(() => cell()).not.toBeNull();
    cell()?.click();
    await expect
      .poll(() => document.querySelector('[data-slot="peek"][data-overlay]'))
      .not.toBeNull();

    const scrim = document.querySelector<HTMLElement>('[data-slot="peek-scrim"]');
    expect(scrim).not.toBeNull();
    scrim?.click();

    await expect.poll(() => document.querySelector('[data-slot="peek"]')).toBeNull();
  });

  it("should_keep_the_footer_sum_clear_of_the_page_range_beside_a_docked_preview", async () => {
    const rows = Array.from({ length: LONG_LIST }, (_, index) => order(index + 1));
    await renderShell("/orders", {
      admin: createTestAdmin([
        lumen.list("orders", rows),
        lumen.record("orders", () => rows[0] ?? {}),
        lumen.list("customers", []),
      ]),
      views: {},
      viewport: { width: 1600, height: 900 },
    });
    const cell = () => document.querySelector<HTMLElement>('tr[data-slot="row"] td:nth-child(3)');
    await expect.poll(() => cell()).not.toBeNull();
    cell()?.click();
    await expect.poll(() => document.querySelector('[data-slot="peek"]')).not.toBeNull();
    await settled();

    const footer = document.querySelector('[data-slot="table-footer"]');
    const boxes = [...(footer?.querySelectorAll("span") ?? [])]
      .filter((span) => span.children.length === 0 && (span.textContent ?? "") !== "")
      .map((span) => span.getBoundingClientRect());
    const overlaps = boxes.filter((box, index) =>
      boxes.some(
        (other, at) =>
          at !== index &&
          box.left < other.right - 1 &&
          other.left < box.right - 1 &&
          box.top < other.bottom &&
          other.top < box.bottom,
      ),
    );
    expect(overlaps).toEqual([]);
  });

  it("should_not_dock_a_record_beside_a_long_list", async () => {
    const { screen } = await renderShell("/customers", {
      admin: smallAdmin(LONG_LIST),
      views: {},
      viewport: WIDE,
    });

    await expect.element(screen.getByText("Customer 1", { exact: true }).first()).toBeVisible();
    expect(document.querySelector('[data-slot="peek"]')).toBeNull();
  });
});
