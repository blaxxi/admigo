import { spokenText } from "../spoken";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, customer, order, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const STATUSES = {
  "orders.status": {
    paid: { glyph: "half" as const, hue: "blue" as const },
    pending: { glyph: "dashed" as const, hue: "amber" as const },
  },
};
const MONEY = {
  resources: {
    orders: { fields: { total: { type: "money" as const }, refunded: { type: "money" as const } } },
  },
};
const READ_ONLY = { operations: { update: false } };
const PAID_ORDER = order(22, {
  customer: customer(4, { name: "Joséphine Charrier" }),
  customer_id: 4,
  total: 553.58,
  placed_on: "2026-11-10",
  created_at: "2026-11-10T09:00:00Z",
  updated_at: "2026-11-11T10:00:00Z",
});
const ORDERS = [PAID_ORDER, order(23, { status: "pending" }), order(24)];
const TITLE_PX = "20px";
const SEARCH_FLOOR_PX = 160;
const FOLDED_RAIL = 2;
const MAX_FACTS = 5;
const RAIL_PX = 340;
const ORDER_COUNT = 9;
const LIFETIME = 4064.31;
const CUSTOMER_UPDATED = "2026-11-05T09:00:00Z";

function ordersAdmin(extra: Parameters<typeof createTestAdmin>[0] = [], writable = true) {
  return createTestAdmin(
    [
      ...extra,
      lumen.record("orders", () => PAID_ORDER),
      lumen.list("orders", ORDERS),
      lumen.list("customers", [customer(4)]),
    ],
    writable
      ? MONEY
      : { ...MONEY, resources: { orders: { ...MONEY.resources.orders, ...READ_ONLY } } },
  );
}

const WIDE_WIDTH = 1440;
const WIDE_HEIGHT = 900;

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`No ${selector}.`);
  return found;
}

describe("record page", () => {
  it("should_narrow_the_search_field_before_cutting_the_last_crumb", async () => {
    const name = "Josephine Vandenberghe";
    const rows = [customer(1, { name }), customer(2)];
    const admin = createTestAdmin([
      lumen.list("customers", rows),
      lumen.record("customers", () => rows[0] ?? {}),
      lumen.list("orders", []),
    ]);
    const { screen } = await renderShell("/customers/1", {
      admin,
      viewport: { width: 1100, height: 800 },
    });
    await expect.element(screen.getByRole("heading", { level: 1, name })).toBeVisible();

    const crumb = [
      ...document.querySelectorAll<HTMLElement>(
        'nav[aria-label="Breadcrumb"] [aria-current="page"]',
      ),
    ].find((element) => element.clientWidth > 0);
    const search = document.querySelector<HTMLElement>('[data-slot="search-button"]');
    expect(crumb?.textContent).toBe(name);
    expect((crumb?.scrollWidth ?? 0) - (crumb?.clientWidth ?? 0)).toBe(0);
    expect(search?.getBoundingClientRect().width ?? 0).toBeGreaterThanOrEqual(SEARCH_FLOOR_PX);
  });

  it("should_show_a_long_search_hint_whole_on_a_wide_screen", async () => {
    const hint = "Search products, people, pages";
    const rows = [customer(1, { name: "Ada Park" })];
    const admin = createTestAdmin([
      lumen.list("customers", rows),
      lumen.record("customers", () => rows[0] ?? {}),
      lumen.list("orders", []),
    ]);
    const { screen } = await renderShell("/customers/1", {
      admin,
      viewport: { width: 1440, height: 900 },
      i18n: { overrides: { en: { admigo: { shell: { searchHint: hint } } } } },
    });
    await expect.element(screen.getByRole("heading", { level: 1, name: "Ada Park" })).toBeVisible();

    const text = [
      ...document.querySelectorAll<HTMLElement>('[data-slot="search-button"] span'),
    ].find((element) => element.textContent === hint);
    expect(text).toBeDefined();
    expect((text?.scrollWidth ?? 0) - (text?.clientWidth ?? 0)).toBe(0);
  });

  it("should_keep_the_back_crumb_whole_on_a_phone", async () => {
    const rows = [customer(1, { name: "Benoît Francois" }), customer(2)];
    const admin = createTestAdmin([
      lumen.list("customers", rows),
      lumen.record("customers", () => rows[0] ?? {}),
      lumen.list("orders", []),
    ]);
    const { screen } = await renderShell("/customers/1", {
      admin,
      viewport: { width: 390, height: 844 },
    });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    const back = [
      ...document.querySelectorAll<HTMLElement>('nav[aria-label="Breadcrumb"] .truncate'),
    ].find((element) => element.clientWidth > 0);
    expect(back?.textContent).toBe("Customers");
    expect((back?.scrollWidth ?? 0) - (back?.clientWidth ?? 0)).toBe(0);
  });

  it("should_wrap_a_long_record_title_instead_of_cutting_it", async () => {
    const long = "Café & Co desk lamp with a brass arm, linen shade and a dimmer switch";
    const row = product(1, { name: { en: long, de: long } });
    const admin = createTestAdmin([
      lumen.list("products", [row]),
      lumen.record("products", () => row),
      lumen.list("categories", []),
      lumen.list("tags", []),
    ]);
    const { screen } = await renderShell("/products/1", {
      admin,
      viewport: { width: 1100, height: 800 },
    });
    const heading = screen.getByRole("heading", { level: 1, name: long });
    await expect.element(heading).toBeVisible();

    const element = heading.element();
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
    expect(getComputedStyle(element).textOverflow).not.toBe("ellipsis");
  });

  it("should_lead_with_the_amount_on_its_own_line_and_the_status_as_glyph_and_text", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: ordersAdmin(),
      statuses: STATUSES,
    });

    const heading = screen.getByRole("heading", { level: 1 });
    await expect.element(heading).toBeVisible();
    expect(heading.element().textContent).toContain("553.58");
    expect(getComputedStyle(heading.element()).fontSize).toBe(TITLE_PX);
    expect(document.querySelectorAll('[data-slot="status-tag"]')).toHaveLength(0);
    const titleLine = element('[data-slot="title-line"]');
    expect(titleLine.querySelector('[data-slot="status-text"]')).toBeNull();
    const facts = element('[data-slot="facts"]');
    expect(facts.querySelector('[data-slot="status-text"]')).not.toBeNull();
    expect(facts.querySelectorAll("dt").length).toBeLessThanOrEqual(MAX_FACTS + FOLDED_RAIL);
    expect(getComputedStyle(facts.querySelector("dt") ?? facts).fontSize).toBe("12px");
  });

  it("should_fold_a_thin_details_rail_into_the_facts_without_repeating_a_fact", async () => {
    await renderShell("/orders/22", { admin: ordersAdmin(), statuses: STATUSES });
    await expect.poll(() => document.querySelector('[data-slot="facts"]')).not.toBeNull();

    expect(document.querySelector('[data-slot="details"]')).toBeNull();
    const labels = [...element('[data-slot="facts"]').querySelectorAll("dt")].map(
      (term) => term.textContent,
    );
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("Status");
    expect(labels).not.toContain("Refunded");
  });

  it("should_list_dated_events_newest_first_in_the_timeline", async () => {
    await renderShell("/orders/22", { admin: ordersAdmin(), statuses: STATUSES });
    await expect.poll(() => document.querySelector('[data-slot="timeline"]')).not.toBeNull();

    const stamps = [...element('[data-slot="timeline"]').querySelectorAll("time")].map((time) =>
      Date.parse(time.dateTime),
    );
    expect(stamps.length).toBeGreaterThanOrEqual(2);
    expect([...stamps].sort((left, right) => right - left)).toEqual(stamps);
  });

  it("should_show_related_orders_with_the_list_cells_on_a_customer", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4, { name: "Joséphine Charrier" })),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      MONEY,
    );
    const { screen } = await renderShell("/customers/4", { admin, statuses: STATUSES });

    await expect.element(screen.getByRole("heading", { name: "Orders" })).toBeVisible();
    const related = element('[data-slot="related-list"]');
    await expect.poll(() => related.querySelectorAll('tr[data-slot="row"]').length).toBe(3);
    expect(related.querySelector('[data-slot="status-text"]')).not.toBeNull();
  });

  it("should_keep_records_of_a_related_list_out_of_the_timeline", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4, { updated_at: CUSTOMER_UPDATED })),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      MONEY,
    );
    const rows = '[data-slot="related-list"] tr[data-slot="row"]';
    const { router } = await renderShell("/customers/4", { admin, statuses: STATUSES });
    await expect.poll(() => document.querySelectorAll(rows)).toHaveLength(ORDERS.length);
    await router.navigate({ to: "/customers" });
    await router.navigate({ to: "/customers/4" });
    await expect.poll(() => document.querySelector('[data-slot="timeline"]')).not.toBeNull();

    const events = element('[data-slot="timeline"]').querySelectorAll("li");
    expect(
      [...events].map(
        (event) => event.querySelector(":scope > span:not([aria-hidden])")?.textContent,
      ),
    ).toEqual(["Updated at", "Created at"]);
  });

  it("should_show_a_full_height_rail_with_the_customer_payment_and_metadata", async () => {
    const stats = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) => {
      const metric = new URL(request.url).searchParams.get("metric") ?? "";
      return HttpResponse.json({
        data: [{ key: null, value: metric === "count" ? ORDER_COUNT : LIFETIME }],
      });
    });
    const { screen } = await renderShell("/orders/22", {
      admin: ordersAdmin([stats]),
      statuses: STATUSES,
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => document.querySelector('[data-slot="relation-card"]')).not.toBeNull();

    const page = element('[data-slot="record-page"]').getBoundingClientRect();
    const panel = element('[data-slot="record-rail-panel"]');
    expect(panel.getBoundingClientRect().width).toBe(RAIL_PX);
    expect(panel.getBoundingClientRect().top).toBe(page.top);
    expect(panel.getBoundingClientRect().bottom).toBe(page.bottom);
    expect(getComputedStyle(panel).borderInlineStartWidth).toBe("1px");
    const card = screen.getByRole("link", { name: /Joséphine Charrier/ });
    await expect.element(card).toHaveAttribute("href", "/customers/4");
    const rail = screen.getByRole("complementary");
    await expect.element(rail.getByText(String(ORDER_COUNT), { exact: true })).toBeVisible();
    await expect.element(rail.getByText("$4,064.31")).toBeVisible();
    await expect.element(rail.getByRole("heading", { name: "Payment" })).toBeVisible();
    await expect.element(rail.getByRole("heading", { name: "Metadata" })).toBeVisible();
    const facts = [...element('[data-slot="facts"]').querySelectorAll("dt")].map(
      (term) => term.textContent,
    );
    expect(facts).toEqual(["Status", "Placed on"]);
  });

  it("should_not_list_a_persons_other_orders_as_filler_on_an_order", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: ordersAdmin([
        lumen.record("customers", () => customer(4, { name: "Joséphine Charrier" })),
      ]),
      statuses: STATUSES,
    });

    await expect.element(screen.getByRole("heading", { name: "Timeline" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Orders · Joséphine Charrier" }).query()).toBeNull();
  });

  it("should_render_the_not_found_state_when_the_record_is_missing", async () => {
    const missing = http.get(`${LUMEN_BASE_URL}/orders/:id`, () =>
      HttpResponse.json({ message: "Not found" }, { status: 404 }),
    );
    const admin = createTestAdmin([missing, lumen.list("orders", ORDERS)], MONEY);
    const { screen } = await renderShell("/orders/999", { admin });

    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(screen.getByRole("link", { name: /back/i }).query()).not.toBeNull();
  });

  it("should_offer_no_edit_or_delete_when_the_resource_cannot_write", async () => {
    const { screen } = await renderShell("/orders/22", { admin: ordersAdmin([], false) });
    await expect.element(screen.getByRole("button", { name: "More actions" })).toBeVisible();

    expect(screen.getByRole("link", { name: "Edit" }).query()).toBeNull();
    await screen.getByRole("button", { name: "More actions" }).click();
    await expect.element(screen.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Delete" }).query()).toBeNull();
  });
});

describe("record delete", () => {
  it("should_return_to_the_list_when_the_record_is_deleted_from_its_page", async () => {
    let deleted = false;
    const tag = { id: 1, name: "Bestseller", color: "amber" };
    const admin = createTestAdmin([
      http.delete(`${LUMEN_BASE_URL}/tags/:id`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(`${LUMEN_BASE_URL}/tags/:id`, () =>
        deleted
          ? HttpResponse.json({ message: "Not found" }, { status: 404 })
          : HttpResponse.json({ data: tag }),
      ),
      lumen.list("tags", [tag]),
      lumen.list("products", []),
      lumen.list("categories", []),
    ]);
    const { screen, router } = await renderShell("/tags/1", { admin });
    await screen.getByRole("button", { name: "More actions" }).click();
    await screen.getByRole("menuitem", { name: "Delete" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/tags");
  });
});

describe("record delete label", () => {
  it("should_name_the_delete_item_and_button_from_the_resource_copy", async () => {
    const tag = { id: 1, name: "Bestseller", color: "amber" };
    const admin = createTestAdmin(
      [
        lumen.record("tags", () => tag),
        lumen.list("tags", [tag]),
        lumen.list("products", []),
        lumen.list("categories", []),
      ],
      { resources: { tags: { confirmDelete: { label: "Unblock", title: "Unblock {name}?" } } } },
    );
    const { screen } = await renderShell("/tags/1", { admin });
    await screen.getByRole("button", { name: "More actions" }).click();
    await screen.getByRole("menuitem", { name: "Unblock" }).click();

    await expect
      .element(screen.getByRole("alertdialog").getByRole("button", { name: "Unblock" }))
      .toBeVisible();
  });
});

describe("record metadata", () => {
  it("should_leave_out_a_metadata_section_that_would_only_repeat_the_id", async () => {
    const admin = createTestAdmin([
      lumen.record("tags", () => ({ id: 1, name: "Bestseller", color: "amber" })),
      lumen.list("products", []),
      lumen.list("categories", []),
    ]);
    const { screen } = await renderShell("/tags/1", { admin });
    await expect
      .element(screen.getByRole("heading", { name: "Bestseller", level: 1 }))
      .toBeVisible();
    await expect.element(screen.getByText("Amber")).toBeVisible();

    expect(screen.getByRole("heading", { name: "Metadata" }).query()).toBeNull();
  });
});

function peekAdmin() {
  return createTestAdmin(
    [
      lumen.record("customers", () => customer(4, { name: "Joséphine Charrier" })),
      lumen.list("orders", ORDERS),
      lumen.list("customers", [customer(4)]),
    ],
    MONEY,
  );
}

function peekRows(): number {
  return document.querySelectorAll(
    '[data-slot="peek"] [data-slot="related-list"] tr[data-slot="row"]',
  ).length;
}

function peekGrid(): HTMLElement {
  return element('[data-slot="peek"] [data-slot="related-list"] [role="grid"]');
}

describe("record peek", () => {
  it("should_open_the_peek_and_write_the_url_when_a_row_is_clicked", async () => {
    const { screen, router } = await renderShell("/orders", {
      admin: ordersAdmin(),
      statuses: STATUSES,
    });
    await expect.element(screen.getByText("#22")).toBeVisible();

    await screen.getByRole("link", { name: "#22" }).click();

    await expect.element(screen.getByRole("dialog", { name: "Record preview" })).toBeVisible();
    expect(router.state.location.searchStr).toContain("peek=22");
    expect(document.querySelector('[data-slot="peek"] ~ *, [data-slot="scrim"]')).toBeNull();
    expect(element('tr[data-row-id="22"]').hasAttribute("data-active")).toBe(true);
  });

  it("should_show_only_the_related_columns_that_fit_inside_the_peek", async () => {
    await renderShell("/customers?peek=4", { admin: peekAdmin(), statuses: STATUSES });

    await expect.poll(peekRows).toBe(ORDERS.length);
    await expect.poll(() => peekGrid().getAttribute("aria-busy")).toBeNull();
    const scroller = element(
      '[data-slot="peek"] [data-slot="related-list"] [data-slot="grid-scroller"]',
    );
    expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth + 1);
  });

  it("should_not_keep_a_hidden_related_list_busy", async () => {
    const hidden = document.head.appendChild(document.createElement("style"));
    hidden.textContent = '[data-slot="peek"] [data-slot="related-list"] { display: none; }';
    try {
      await renderShell("/customers?peek=4", { admin: peekAdmin(), statuses: STATUSES });
      await expect.poll(peekRows).toBe(ORDERS.length);

      await expect.poll(() => peekGrid().getAttribute("aria-busy")).toBeNull();
    } finally {
      hidden.remove();
    }
  });

  it("should_mark_columns_a_related_list_in_the_peek_had_no_room_for", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4, { name: "Joséphine Charrier" })),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      MONEY,
    );
    await renderShell("/customers?peek=4", {
      admin,
      statuses: STATUSES,
      viewport: { width: 1100, height: 800 },
    });

    await expect
      .poll(() => document.querySelector('[data-slot="peek"] [data-slot="related-hidden"]'))
      .not.toBeNull();
    expect(
      document
        .querySelector('[data-slot="peek"] [data-slot="related-hidden"]')
        ?.getAttribute("title"),
    ).toMatch(/hidden to fit/);
  });

  it("should_keep_every_column_a_related_list_names_and_scroll_instead", async () => {
    const named = ["id", "status", "total", "refunded", "payment", "placed_on"];
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4, { name: "Joséphine Charrier" })),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      {
        ...MONEY,
        resources: {
          ...MONEY.resources,
          customers: { relations: { orders: { columns: named } } },
        },
      },
    );
    await renderShell("/customers?peek=4", {
      admin,
      statuses: STATUSES,
      viewport: { width: 1100, height: 800 },
    });

    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="peek"] [data-slot="related-list"] th').length,
      )
      .toBeGreaterThanOrEqual(named.length);
    expect(document.querySelector('[data-slot="peek"] [data-slot="related-hidden"]')).toBeNull();
  });

  it("should_keep_the_peek_open_when_the_page_loads_with_peek_in_the_url", async () => {
    const { screen } = await renderShell("/orders?peek=22", {
      admin: ordersAdmin(),
      statuses: STATUSES,
    });

    const peek = screen.getByRole("dialog", { name: "Record preview" });
    await expect
      .poll(() => peek.getByRole("heading", { level: 1 }).query()?.textContent)
      .toContain("553.58");
    expect(document.body.textContent).not.toContain("were ignored");
  });

  it("should_move_to_the_next_row_when_pressing_next_record", async () => {
    const { screen, router } = await renderShell("/orders?peek=22", {
      admin: ordersAdmin(),
      statuses: STATUSES,
    });
    const next = screen.getByRole("button", { name: "Next record" });
    await expect.element(next).toBeEnabled();

    await next.click();

    await expect.poll(() => router.state.location.searchStr).toContain("peek=23");
    await expect.element(screen.getByText("2 of 3")).toBeVisible();
  });

  it("should_return_focus_to_the_row_when_closing_with_escape", async () => {
    const { screen, router } = await renderShell("/orders", {
      admin: ordersAdmin(),
      statuses: STATUSES,
    });
    await expect.element(screen.getByText("#22")).toBeVisible();
    element('tr[data-row-id="22"]').focus();
    await userEvent.keyboard("{Enter}");
    const peek = screen.getByRole("dialog", { name: "Record preview" });
    await expect.element(peek).toBeVisible();
    peek.getByRole("link", { name: "Open as page" }).element().focus();

    await userEvent.keyboard("{Escape}");

    await expect.poll(() => router.state.location.searchStr).not.toContain("peek");
    await expect.poll(() => document.activeElement?.getAttribute("data-row-id")).toBe("22");
  });

  it("should_open_the_full_page_when_pressing_meta_enter_on_a_row", async () => {
    const { screen, router } = await renderShell("/orders", {
      admin: ordersAdmin(),
      statuses: STATUSES,
    });
    await expect.element(screen.getByText("#22")).toBeVisible();
    element('tr[data-row-id="22"]').focus();

    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");

    await expect.poll(() => router.state.location.pathname).toBe("/orders/22");
  });
});

describe("key numbers", () => {
  it("should_leave_out_a_latest_tile_that_has_no_value", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4)),
        lumen.list("customers", [customer(4)]),
        lumen.list("orders", []),
      ],
      MONEY,
    );
    await renderShell("/customers/4", { admin, statuses: STATUSES });

    await expect.poll(() => document.querySelector('[data-slot="record-profile"]')).not.toBeNull();
    await expect
      .poll(() => document.querySelectorAll('[data-slot="key-number"] [aria-busy]').length)
      .toBe(0);
    expect(document.body.textContent).not.toContain("None yet");
    expect(document.querySelectorAll('[data-slot="key-number"]')).toHaveLength(0);
  });
});

describe("peek and page", () => {
  const LINED = order(22, {
    customer: customer(4, { name: "Joséphine Charrier" }),
    customer_id: 4,
    total: 191.5,
    placed_on: "2026-11-10",
    lines: [
      { product_id: 7, quantity: 2, unit_price: 45.75 },
      { product_id: 8, quantity: 1, unit_price: 100 },
    ],
  });
  const PRODUCTS = [product(7, { name: "Arc floor lamp" }), product(8, { name: "Linen shade" })];

  function linedAdmin() {
    return createTestAdmin(
      [
        lumen.record("orders", () => LINED),
        lumen.list("orders", [LINED]),
        lumen.list("customers", [customer(4)]),
        lumen.list("products", PRODUCTS),
      ],
      MONEY,
    );
  }

  function itemRows(scope: Element): string[] {
    return [...scope.querySelectorAll('[data-slot="item-row"]')].map((row) =>
      [...row.querySelectorAll('[role="cell"]:not([data-slot="item-meta"])')]
        .map((cell) => spokenText(cell))
        .filter((text) => text !== "")
        .join(" | "),
    );
  }

  function factLabels(scope: Element): string[] {
    return [...scope.querySelectorAll('[data-slot="facts"] dt')].map(
      (term) => term.textContent ?? "",
    );
  }

  it("should_put_the_items_before_the_rail_and_its_metadata_when_the_screen_is_a_phone", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: linedAdmin(),
      statuses: STATUSES,
      viewport: { width: 390, height: 844 },
    });
    await expect.element(screen.getByText("Arc floor lamp")).toBeInTheDocument();

    const items = element('[data-slot="item-row"]').getBoundingClientRect().top;
    const rail = element('[data-slot="record-rail-panel"]').getBoundingClientRect().top;
    expect(items).toBeLessThan(rail);
  });

  it("should_render_the_same_item_rows_and_facts_in_the_peek_and_on_the_page", async () => {
    const page = await renderShell("/orders/22", { admin: linedAdmin(), statuses: STATUSES });
    await expect.element(page.screen.getByText("Arc floor lamp")).toBeVisible();
    const pageRows = itemRows(element('[data-slot="record-page"]'));
    const pageFacts = factLabels(element('[data-slot="record-page"]'));
    page.screen.unmount();

    const { screen } = await renderShell("/orders?peek=22", {
      admin: linedAdmin(),
      statuses: STATUSES,
    });
    const peek = screen.getByRole("dialog", { name: "Record preview" });
    await expect.element(peek.getByText("Arc floor lamp")).toBeVisible();

    expect(pageRows).toEqual([
      "Arc floor lamp | 2 | $45.75 | $91.50",
      "Linen shade | 1 | $100.00 | $100.00",
    ]);
    expect(itemRows(peek.element())).toEqual(pageRows);
    expect(factLabels(peek.element())).toEqual(pageFacts);
    const rowHeights = [...peek.element().querySelectorAll('[data-slot="item-row"]')].map((row) =>
      Math.round(row.getBoundingClientRect().height),
    );
    expect(new Set(rowHeights).size).toBe(1);
    expect(peek.element().querySelector('[data-slot="meta-line"]')).toBeNull();
  });
});

describe("record title mark", () => {
  it.each([
    ["categories", { id: 3, name: "Lighting", parent_id: null }, false],
    ["tags", { id: 7, name: "Clearance", color: "cyan" }, true],
  ] as const)(
    "should_dot_the_%s_title_only_when_the_record_has_its_own_color",
    async (name, row, dotted) => {
      const { screen } = await renderShell(`/${name}/${String(row.id)}`, {
        admin: createTestAdmin([lumen.record(name, () => row), lumen.list(name, [row])]),
      });
      await expect.element(screen.getByRole("heading", { level: 1, name: row.name })).toBeVisible();

      const line = element('[data-slot="title-line"]');
      expect(line.querySelector('[data-slot="hue-dot"]') !== null).toBe(dotted);
    },
  );
});

describe("record rail contact", () => {
  it("should_wrap_a_long_email_after_the_at_sign_instead_of_cutting_it", async () => {
    const email = "christopher.carvalho.longname@example.test";
    const buyer = customer(4, { name: "Christopher Carvalho", email });
    const { screen } = await renderShell("/orders/22", {
      admin: createTestAdmin(
        [
          lumen.record("orders", () => ({ ...PAID_ORDER, customer: buyer })),
          lumen.record("customers", () => buyer),
          lumen.list("orders", ORDERS),
          lumen.list("customers", [buyer]),
        ],
        {
          ...MONEY,
          resources: {
            ...MONEY.resources,
            customers: { fields: { email: { type: "email" as const } } },
          },
        },
      ),
      statuses: STATUSES,
      viewport: { width: 1440, height: 900 },
    });
    const link = screen.getByRole("link", { name: email });
    await expect.element(link).toBeVisible();

    const element = link.element();
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
    expect(element.textContent).toBe(email);
  });
});

describe("record title", () => {
  it("should_name_an_order_led_by_its_total_on_a_phone", async () => {
    await renderShell("/orders/22", {
      admin: ordersAdmin(),
      statuses: STATUSES,
      viewport: { width: 390, height: 844 },
    });

    const name = () => document.querySelector<HTMLElement>('h1 [data-slot="record-name"]');
    await expect.poll(() => name()?.textContent?.replaceAll(/\D/gu, "")).toBe("22");
    expect(name()?.checkVisibility()).toBe(true);
    expect(name()?.closest("h1")?.hasAttribute("data-baseline-group")).toBe(true);
  });
});

describe("derived fields on the record page", () => {
  it("should_leave_out_a_derived_field_that_is_absent_from_the_record", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4, { name: "Joséphine Charrier" })),
        lumen.list("orders", []),
        lumen.list("customers", [customer(4)]),
      ],
      {
        resources: {
          customers: {
            fields: {
              name: { secondary: "{mail_label}" },
              mail_label: {
                type: "string",
                label: "Mail domain",
                readOnly: true,
                absentFrom: ["create", "update", "record"],
                derive: { template: "via {email}" },
              },
              mail_note: {
                type: "string",
                label: "Mail note",
                readOnly: true,
                derive: { template: "note {email}" },
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/customers/4", { admin, statuses: STATUSES });

    await expect.element(screen.getByText("Mail note")).toBeVisible();
    expect(screen.getByText("Mail domain").query()).toBeNull();
  });
});

describe("record title templates", () => {
  it("should_title_a_record_with_static_text_and_a_nested_subtitle", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => PAID_ORDER),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      {
        resources: {
          orders: {
            titleField: "heading",
            fields: {
              heading: { type: "string", readOnly: true, derive: { template: "Order review" } },
              card: {
                type: "string",
                readOnly: true,
                derive: { template: "{payment.brand} ending {payment.last4}" },
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/orders/22", {
      admin,
      statuses: STATUSES,
      records: { orders: { header: ["card"] } },
    });

    await expect
      .element(screen.getByRole("heading", { level: 1, name: "Order review" }))
      .toBeVisible();
    await expect
      .element(screen.getByText("visa ending 4242", { exact: true }).first())
      .toBeVisible();
  });
});

describe("record facts", () => {
  it("should_link_a_related_record_fact_to_its_record_page", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: ordersAdmin(),
      statuses: STATUSES,
      records: { orders: { facts: ["customer", "placed_on"] } },
    });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    const facts = () => document.querySelector<HTMLElement>('[data-slot="facts"]');
    await expect.poll(() => facts()?.querySelector("a")?.getAttribute("href")).toBe("/customers/4");
    expect(facts()?.querySelector("a")?.textContent).toContain("Joséphine Charrier");
  });
});

describe("values of a related record", () => {
  it("should_read_a_header_value_and_a_fact_from_the_related_record_it_points_at", async () => {
    const phone = "+33 1 23 45 67 89";
    const lean = { ...PAID_ORDER, customer: { id: 4, name: "Joséphine Charrier" } };
    const full = customer(4, { name: "Joséphine Charrier", phone, email: "jo@example.test" });
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => lean),
        lumen.record("customers", () => full),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [full]),
      ],
      MONEY,
    );
    const { screen } = await renderShell("/orders/22", {
      admin,
      statuses: STATUSES,
      records: { orders: { header: ["customer.phone"], facts: ["customer.email", "placed_on"] } },
    });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    const line = () => document.querySelector<HTMLElement>('[data-slot="record-header-line"]');
    const facts = () => document.querySelector<HTMLElement>('[data-slot="facts"]');
    await expect.poll(() => line()?.textContent).toContain(phone);
    await expect.poll(() => facts()?.textContent).toContain("jo@example.test");
  });
});

describe("rules over a related record", () => {
  it("should_show_a_header_value_and_a_notice_when_a_field_matches_one_of_the_related_record", async () => {
    const lean = { ...PAID_ORDER, customer: { id: 4, name: "Joséphine Charrier" } };
    const full = customer(4, { name: "Joséphine Charrier", updated_at: PAID_ORDER.updated_at });
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => lean),
        lumen.record("customers", () => full),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [full]),
      ],
      MONEY,
    );
    const same = { field: "updated_at", op: "eq", valueField: "customer.updated_at" } as const;
    const { screen } = await renderShell("/orders/22", {
      admin,
      statuses: STATUSES,
      records: {
        orders: {
          header: [{ field: "placed_on", when: same, prefix: "Matched" }],
          notices: [{ when: same, title: "Updated with its customer", tone: "info" }],
        },
      },
    });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    const line = () => document.querySelector<HTMLElement>('[data-slot="record-header-line"]');
    await expect.poll(() => line()?.textContent).toContain("Matched");
    await expect.element(screen.getByText("Updated with its customer")).toBeVisible();
  });

  it("should_show_a_header_value_when_an_any_nested_in_an_all_matches_the_related_record", async () => {
    const lean = { ...PAID_ORDER, customer: { id: 4, name: "Joséphine Charrier" } };
    const full = customer(4, {
      name: "Joséphine Charrier",
      draft_order_id: 22,
      live_order_id: 9,
      current_job: { status: "succeeded", version: 1 },
    });
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => ({ ...lean, version: 1 })),
        lumen.record("customers", () => full),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [full]),
      ],
      MONEY,
    );
    const sameJob = {
      field: "customer.current_job.version",
      op: "eq",
      valueField: "version",
    } as const;
    const nested = {
      all: [
        sameJob,
        {
          any: [
            { field: "id", op: "eq", valueField: "customer.draft_order_id" },
            {
              all: [
                { field: "customer.draft_order_id", op: "empty" },
                { field: "id", op: "eq", valueField: "customer.live_order_id" },
              ],
            },
          ],
        },
      ],
    } as const;
    const { screen } = await renderShell("/orders/22", {
      admin,
      statuses: STATUSES,
      records: {
        orders: {
          header: [
            { field: "customer.current_job.status", when: nested },
            { field: "placed_on", when: { not: nested }, prefix: "Unmatched" },
          ],
        },
      },
    });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    const line = () => document.querySelector<HTMLElement>('[data-slot="record-header-line"]');
    await expect.poll(() => line()?.textContent).toContain("succeeded");
    expect(line()?.textContent).not.toContain("Unmatched");
  });
});

describe("record links", () => {
  it("should_draw_a_record_link_as_an_outline_button_with_its_icon", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => PAID_ORDER),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      {
        resources: {
          orders: {
            links: [
              {
                label: "Same customer",
                to: { resource: "orders", filters: { customer_id: "{customer_id}" } },
                icon: "order",
                variant: "button",
              },
              { label: "Refunds", href: "/orders/{id}/refunds" },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/orders/22", { admin, statuses: STATUSES });

    const button = screen.getByRole("link", { name: "Same customer" });
    await expect.element(button).toHaveAttribute("data-variant", "button");
    expect(button.element().querySelector("svg")).not.toBeNull();
    await expect
      .element(screen.getByRole("link", { name: "Refunds" }))
      .toHaveAttribute("data-variant", "text");
  });
});

describe("chosen key numbers", () => {
  it("should_show_a_nested_number_value_with_its_enum_label", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => PAID_ORDER),
        lumen.record("customers", () => customer(4)),
        lumen.list("orders", ORDERS),
        lumen.list("customers", [customer(4)]),
      ],
      {
        resources: {
          customers: {
            fields: {
              tier: {
                type: "enum",
                enumValues: ["gold", "silver"],
                enumLabels: { gold: "Gold tier", silver: "Silver tier" },
                derive: { template: "gold" },
              },
            },
          },
        },
      },
    );
    await renderShell("/orders/22", {
      admin,
      statuses: STATUSES,
      records: { orders: { numbers: [{ label: "Tier", field: "customer.tier" }] } },
    });

    const numbers = () => document.querySelector<HTMLElement>('[data-slot="key-numbers"]');
    await expect.poll(() => numbers()?.textContent).toContain("Gold tier");
  });
});

describe("nested records of a tree", () => {
  const lighting = { id: 3, name: "Lighting", parent_id: null };
  const lamps = { id: 4, name: "Lamps", parent_id: 3 };

  const tree = {
    parent_id: { type: "relation", relation: { resource: "categories", kind: "belongsTo" } },
  } as const;

  function categories(relations: Readonly<Record<string, { readonly hidden: true }>> = {}) {
    return createTestAdmin(
      [
        lumen.record("categories", () => lighting),
        lumen.list("categories", [lighting, lamps]),
        lumen.list("products", []),
      ],
      { resources: { categories: { fields: tree, relations } } },
    );
  }

  it("should_list_the_nested_records_under_a_tree_record", async () => {
    await renderShell("/categories/3", { admin: categories() });

    await expect
      .poll(() => document.querySelector('[data-slot="related-list"]')?.textContent)
      .toContain("Lamps");
  });

  it("should_mark_a_related_list_that_holds_the_records_of_the_whole_subtree", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("categories", () => lighting),
        lumen.list("categories", [lighting, lamps]),
        lumen.list("products", [product(9, { name: { en: "Desk lamp" }, category_id: lamps.id })]),
      ],
      { resources: { categories: { fields: tree } } },
    );
    await renderShell("/categories/3", { admin });

    const products = () =>
      document.querySelector('[data-slot="related-list"][data-relation="products"]');
    await expect.poll(() => products()?.textContent).toContain("Desk lamp");
    expect(products()?.hasAttribute("data-subtree")).toBe(true);
  });

  it("should_leave_out_the_nested_list_when_its_resource_is_hidden_as_a_relation", async () => {
    const { screen } = await renderShell("/categories/3", {
      admin: categories({ categories: { hidden: true } }),
    });
    await expect.element(screen.getByRole("heading", { level: 1, name: "Lighting" })).toBeVisible();

    await settled();
    expect(document.querySelector('[data-slot="related-list"]')).toBeNull();
  });

  it("should_give_the_main_column_the_full_width_when_the_side_column_is_empty", async () => {
    await renderShell("/categories/3", {
      admin: categories(),
      viewport: { width: WIDE_WIDTH, height: WIDE_HEIGHT },
    });
    await expect
      .poll(() => document.querySelector('[data-slot="related-list"]')?.textContent)
      .toContain("Lamps");

    const page = element('[data-slot="record-page"]').getBoundingClientRect();
    const main = element("[data-main]").getBoundingClientRect();
    expect(element('[data-slot="record-rail-panel"]').getBoundingClientRect().width).toBe(0);
    expect(main.width).toBeCloseTo(page.width, 0);
  });
});
