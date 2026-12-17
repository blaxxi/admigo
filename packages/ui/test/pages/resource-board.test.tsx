import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { act } from "../act";
import { axeViolations } from "../axe";
import { createTestAdmin, order, product } from "../factories";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderShell } from "../shell";
import { heightOf } from "../control-scale";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const STATUSES = {
  "products.status": {
    draft: { glyph: "dashed" as const, hue: "neutral" as const },
    active: { glyph: "check" as const, hue: "green" as const },
    archived: { glyph: "slashed" as const, hue: "neutral" as const },
  },
};
const PHONE_PX = 390;
const PHONE_HEIGHT_PX = 800;
const REJECTED = "A product with open orders can’t be archived.";
const TOOLTIP_DELAY_MS = 500;
const TABLE_FIRST = { [PRODUCTS]: "table" } as const;
const NARROW_DESKTOP_PX = 800;
const MID_DESKTOP_PX = 780;
const MIN_COLUMN_PX = 256;
const LINE_PX = 24;
const LONG_NAME = "Brushed brass adjustable floor lamp with a hand-stitched linen shade";

interface Store {
  readonly rows: LumenRecord[];
  readonly sent: unknown[];
}

function store(): Store {
  return {
    rows: [
      product(1, { name: "Desk lamp", status: "active" }),
      product(2, { name: "Floor lamp", status: "active" }),
      product(3, { name: "Wall sconce", status: "draft" }),
    ],
    sent: [],
  };
}

function listing(data: Store) {
  return http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    const status = params.get("filter[status]");
    const search = params.get("search") ?? params.get("filter[search]");
    const rows = data.rows.filter(
      (row) =>
        (status === null || row.status === status) &&
        (search === null || String(row.name).toLowerCase().includes(search.toLowerCase())),
    );
    return HttpResponse.json({ data: rows, meta: { total: rows.length } });
  });
}

function saving(data: Store) {
  return http.put(`${LUMEN_BASE_URL}/${PRODUCTS}/:id`, async ({ request, params }) => {
    const body = await request.json();
    data.sent.push(body);
    const index = data.rows.findIndex((row) => String(row.id) === params.id);
    const saved = { ...data.rows[index], ...(typeof body === "object" ? body : {}) };
    data.rows[index] = saved;
    return HttpResponse.json({ data: saved });
  });
}

function boardAdmin(data: Store, extra: Parameters<typeof createTestAdmin>[0] = []) {
  return createTestAdmin([...extra, saving(data), listing(data), lumen.list("categories", [])]);
}

function column(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[data-slot="board-column"]')].find(
    (element) => element.querySelector("h2")?.textContent?.includes(name) === true,
  );
  if (found === undefined) throw new Error(`No column ${name}.`);
  return found;
}

function titles(name: string): string[] {
  return [...column(name).querySelectorAll('[data-slot="board-card"]')].map(
    (card) => card.textContent ?? "",
  );
}

function count(name: string): string {
  return column(name).querySelector('[data-slot="board-count"] .sr-only')?.textContent ?? "";
}

function card(title: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[data-slot="board-card"]')].find(
    (element) => element.textContent?.includes(title) === true,
  );
  if (found === undefined) throw new Error(`No card ${title}.`);
  return found;
}

afterEach(async () => {
  try {
    await cleanup();
  } finally {
    vi.useRealTimers();
  }
});

describe("resource board", () => {
  it("should_switch_to_the_board_from_the_view_bar_and_keep_it_in_the_url", async () => {
    const data = store();
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();
    const layout = screen.getByRole("group", { name: "Layout" });

    await layout.getByRole("button", { name: "Board" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("board=status");
    await expect.element(screen.getByRole("region", { name: "Products board" })).toBeVisible();
    await expect
      .element(layout.getByRole("button", { name: "Board" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Group by/ }).elements()).toEqual([]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      await layout.getByRole("button", { name: "Table" }).hover();
      await layout.getByRole("button", { name: "Board" }).hover();
      await vi.advanceTimersByTimeAsync(TOOLTIP_DELAY_MS);
    });
    await expect
      .poll(() => document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? "")
      .toContain("Board · Status");
    expect(
      [...document.querySelectorAll('[data-slot="board-column"] h2')].map((h) => h.textContent),
    ).toEqual(["Draft", "Active", "Archived"]);

    await act(async () => {
      await layout.getByRole("button", { name: "Table" }).click();
      await vi.advanceTimersByTimeAsync(0);
    });

    await expect.poll(() => router.state.location.searchStr).not.toContain("board=");
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();
  });

  it("should_keep_the_derived_view_when_only_the_board_field_is_set", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      boards: { [PRODUCTS]: "status" },
      views: {},
    });

    const layout = screen.getByRole("group", { name: "Layout" });
    await expect
      .element(layout.getByRole("button", { name: "Board" }))
      .toHaveAttribute("aria-pressed", "false");
    expect(document.querySelector('[data-slot="board-column"]')).toBeNull();
  });

  it("should_open_the_configured_board_and_still_offer_the_table", async () => {
    const data = store();
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      boards: { [PRODUCTS]: "status" },
      views: { [PRODUCTS]: "board" },
    });

    await expect.element(screen.getByRole("region", { name: "Products board" })).toBeVisible();
    const layout = screen.getByRole("group", { name: "Layout" });
    await expect
      .element(layout.getByRole("button", { name: "Board" }))
      .toHaveAttribute("aria-pressed", "true");

    await layout.getByRole("button", { name: "Table" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("view=table");
    expect(router.state.location.searchStr).not.toContain("board");
    await expect
      .element(screen.getByRole("region", { name: "Products board" }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();
  });

  it("should_set_the_retry_link_of_a_failed_column_on_a_text_line", async () => {
    const data = store();
    const failing = http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, ({ request }) =>
      new URL(request.url).searchParams.get("filter[status]") === "draft"
        ? HttpResponse.json({ message: "down" }, { status: 500 })
        : undefined,
    );
    const { screen } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data, [failing]),
      statuses: STATUSES,
    });

    const retry = screen.getByRole("button", { name: "Try again" });
    await expect.element(retry).toBeVisible();
    expect(heightOf(retry.element())).toBeLessThan(LINE_PX);
  });

  it("should_offer_reset_view_instead_of_retry_when_the_view_is_rejected", async () => {
    const data = store();
    const rejecting = http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, ({ request }) =>
      new URL(request.url).searchParams.get("sort") === "name"
        ? HttpResponse.json({ message: "Sort is not allowed." }, { status: 422 })
        : undefined,
    );
    const { screen } = await renderShell(`/${PRODUCTS}?board=status&s=name`, {
      admin: boardAdmin(data, [rejecting]),
      statuses: STATUSES,
    });

    await expect
      .poll(() => column("Draft").textContent)
      .toContain("This view’s filters or sort can’t be applied here.");
    expect(screen.getByRole("button", { name: "Try again" }).elements()).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "Reset view" }).first());

    await expect.poll(() => titles("Draft")).toEqual([expect.stringContaining("Wall sconce")]);
  });

  it("should_keep_columns_readable_and_wrap_long_titles", async () => {
    const data = store();
    data.rows[0] = product(1, { name: LONG_NAME, status: "active" });
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      viewport: { width: NARROW_DESKTOP_PX, height: PHONE_HEIGHT_PX },
    });
    await expect.poll(() => titles("Active").join(" ")).toContain("Brushed brass");

    const widths = [...document.querySelectorAll('[data-slot="board-column"]')].map(
      (element) => element.getBoundingClientRect().width,
    );
    const title = card(LONG_NAME).querySelector<HTMLElement>('[data-slot="board-title"]');
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(MIN_COLUMN_PX);
    expect(title?.scrollHeight).toBeLessThanOrEqual((title?.clientHeight ?? 0) + 1);
    expect(title?.textContent).toBe(LONG_NAME);
    expect(title?.getBoundingClientRect().height).toBeGreaterThan(LINE_PX);
  });

  it("should_show_card_properties_as_chips_without_repeated_labels", async () => {
    const data = store();
    data.rows[0] = product(1, {
      name: "Desk lamp",
      status: "active",
      tags: [
        { id: 1, name: "Bestseller" },
        { id: 2, name: "Gift idea" },
      ],
    });
    const admin = createTestAdmin([saving(data), listing(data), lumen.list("categories", [])], {
      resources: {
        products: {
          views: [
            {
              id: "all",
              resource: PRODUCTS,
              name: "All",
              scope: "global",
              isDefault: true,
              columns: ["name", "status", "tags", "price"],
              query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } },
            },
          ],
        },
      },
    });
    await renderShell(`/${PRODUCTS}?board=status`, { admin, statuses: STATUSES });

    await expect
      .poll(() => card("Desk lamp").querySelectorAll('[data-slot="field-chip"]').length)
      .toBe(2);
    const [price, tags] = card("Desk lamp").querySelectorAll<HTMLElement>(
      '[data-slot="field-chip"]',
    );
    expect(tags?.querySelector(".sr-only")?.textContent).toBe("Tags");
    expect(tags?.textContent).toContain("Bestseller");
    expect(price?.querySelector("svg")).toBeNull();
    expect(price?.textContent).toMatch(/^Price/);
    const rows = [
      ...card("Desk lamp").querySelectorAll<HTMLElement>('[data-slot="board-fact-row"]'),
    ];
    expect(rows.map((row) => row.dataset["row"])).toEqual(["measure", "set"]);
  });

  it("should_fold_group_by_to_an_icon_so_the_phone_toolbar_never_overlaps", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}?f.status.eq=draft&board=status`, {
      admin: createTestAdmin([saving(data), listing(data), lumen.list("categories", [])], {
        resources: {
          products: {
            fields: { description: { type: "enum", enumValues: ["short", "long"] } },
            views: [
              {
                id: "all",
                resource: PRODUCTS,
                name: "All",
                scope: "global",
                isDefault: true,
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } },
              },
              {
                id: "wide",
                resource: PRODUCTS,
                name: "Waiting for review",
                scope: "global",
                query: {
                  filters: [{ field: "status", op: "eq", value: "draft" }],
                  sort: [],
                  page: { kind: "offset", page: 1, perPage: 50 },
                },
              },
            ],
          },
        },
      }),
      statuses: STATUSES,
      viewport: { width: PHONE_PX, height: PHONE_HEIGHT_PX },
    });

    const groupBy = screen.getByRole("button", { name: "Group by: Status" });
    await expect.element(groupBy).toBeVisible();
    const toolbar = document.querySelector('[data-slot="toolbar"]');
    const parts = [...(toolbar?.querySelectorAll("button, a") ?? [])]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0);
    const overlaps = parts.flatMap((box, index) =>
      parts
        .slice(index + 1)
        .filter(
          (other) =>
            box.left < other.right - 1 &&
            other.left < box.right - 1 &&
            box.top < other.bottom - 1 &&
            other.top < box.bottom - 1 &&
            !(box.left >= other.left && box.right <= other.right) &&
            !(other.left >= box.left && other.right <= box.right),
        ),
    );
    expect(overlaps).toEqual([]);
  });

  it("should_keep_an_icon_or_the_label_in_group_by_when_the_toolbar_is_mid_width", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin: createTestAdmin([saving(data), listing(data), lumen.list("categories", [])], {
        resources: {
          products: { fields: { description: { type: "enum", enumValues: ["short", "long"] } } },
        },
      }),
      statuses: STATUSES,
      viewport: { width: MID_DESKTOP_PX, height: PHONE_HEIGHT_PX },
    });

    const groupBy = screen.getByRole("button", { name: "Group by: Status" });
    await expect.element(groupBy).toBeVisible();
    const shown = [...groupBy.element().children].filter((child) => {
      const box = child.getBoundingClientRect();
      return child.getAttribute("data-slot") !== "chevron" && box.width > 1 && box.height > 1;
    });
    expect(shown.length).toBeGreaterThan(0);
  });

  it("should_keep_card_chips_whole_and_show_when_a_scheduled_record_starts", async () => {
    const trip = (id: string, status: string) => ({
      id,
      reference: `TR-${id}`,
      routeId: "r1",
      vehicleId: "v1",
      driverId: "d1",
      status,
      scheduledStart: "2026-11-15T09:30:00",
      scheduledEnd: "2026-11-15T17:00:00",
    });
    await renderShell("/trips?view=board", {
      admin: fleetAdmin({
        trips: [trip("1", "PLANNED"), trip("2", "IN_TRANSIT")],
        routes: [{ id: "r1", name: "Barcelona to Madrid" }],
        vehicles: [{ id: "v1", plate: "FW-0176", latitude: 0, longitude: 0, odometer: 1 }],
        drivers: [{ id: "d1", name: "Mohamed El Amrani" }],
      }),
      boards: { trips: "status" },
      views: {},
      viewport: { width: 1440, height: 900 },
    });
    const cards = () => [...document.querySelectorAll<HTMLElement>('[data-slot="board-card"]')];
    await expect.poll(() => cards()[0]?.textContent ?? "").toContain("Barcelona to Madrid");

    const parts = cards().flatMap((card) => [
      ...card.querySelectorAll<HTMLElement>('[data-slot="board-facts"] *'),
    ]);
    expect(parts.length).toBeGreaterThan(0);
    expect(
      parts
        .filter((part) => part.clientWidth > 1 && part.scrollWidth > part.clientWidth + 1)
        .map((part) => part.textContent),
    ).toEqual([]);
    expect(cards()[0]?.textContent).toContain("9:30");
  });

  it("should_pick_the_board_field_from_group_by_when_there_are_several", async () => {
    const data = store();
    const { screen, router } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin: createTestAdmin([saving(data), listing(data), lumen.list("categories", [])], {
        resources: {
          products: {
            fields: { description: { type: "enum", enumValues: ["short", "long"] } },
          },
        },
      }),
      statuses: STATUSES,
    });

    await screen.getByRole("button", { name: "Group by: Status" }).click();
    await screen.getByRole("menuitemradio", { name: "Description" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("board=description");
    await expect
      .element(screen.getByRole("button", { name: "Group by: Description" }))
      .toBeVisible();
  });

  it("should_call_the_display_columns_card_properties_on_a_board", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
    });
    await expect.poll(() => titles("Active").length).toBeGreaterThan(0);

    await screen.getByRole("button", { name: "Display" }).click();

    await expect.element(screen.getByText("Card properties")).toBeVisible();
    expect(screen.getByText("Columns", { exact: true }).elements()).toEqual([]);
  });

  it("should_keep_the_layout_out_of_the_display_menu", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    await screen.getByRole("button", { name: "Display" }).click();

    await expect.element(screen.getByRole("menuitemcheckbox").first()).toBeVisible();
    expect(screen.getByRole("menuitemradio", { name: "Board" }).elements()).toEqual([]);
  });

  it("should_switch_layouts_with_g_b_and_g_t", async () => {
    const data = store();
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    await userEvent.keyboard("gb");

    await expect.poll(() => router.state.location.searchStr).toContain("board=status");

    await userEvent.keyboard("gt");

    await expect.poll(() => router.state.location.searchStr).not.toContain("board=");
  });

  it("should_slide_the_thumb_under_the_chosen_layout", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    const layout = screen.getByRole("group", { name: "Layout" });
    const thumb = () => layout.element().querySelector('[data-slot="segment-thumb"]');
    const under = (name: string) => {
      const item = layout.getByRole("button", { name }).element().getBoundingClientRect();
      const box = thumb()?.getBoundingClientRect();
      return (
        box !== undefined &&
        Math.abs(box.left - item.left) < 1 &&
        Math.abs(box.width - item.width) < 1
      );
    };
    await expect.poll(() => under("Table")).toBe(true);

    await layout.getByRole("button", { name: "Board" }).click();

    await expect.poll(() => under("Board")).toBe(true);
  });

  it("should_draw_one_hairline_around_the_layout_switch_and_none_on_its_thumb", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    const layout = screen.getByRole("group", { name: "Layout" });
    await expect
      .poll(() => layout.element().querySelector('[data-slot="segment-thumb"]'))
      .not.toBeNull();

    const thumb = layout.element().querySelector('[data-slot="segment-thumb"]');
    const style = getComputedStyle(thumb ?? document.body);
    expect(style.boxShadow).toBe("none");
    expect(style.borderTopWidth).toBe("0px");
    expect(getComputedStyle(layout.element()).borderTopWidth).toBe("1px");
  });

  it("should_fill_columns_from_the_list_query_with_counts_and_an_empty_state", async () => {
    const data = store();
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });

    await expect.poll(() => titles("Active").length).toBe(2);
    expect(count("Active")).toBe("2");
    expect(count("Draft")).toBe("1");
    expect(column("Archived").querySelector('[data-slot="board-empty"]')).not.toBeNull();
  });

  it("should_show_only_the_columns_a_status_filter_allows", async () => {
    const data = store();
    await renderShell(`/${PRODUCTS}?board=status&f.status.eq=draft`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });

    await expect.poll(() => titles("Draft").length).toBe(1);
    expect(document.querySelectorAll('[data-slot="board-column"]')).toHaveLength(1);
  });

  it("should_move_a_card_with_the_keyboard_and_save_the_new_status", async () => {
    const data = store();
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.poll(() => titles("Draft").length).toBe(1);

    card("Wall sconce").focus();
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard(" ");

    await expect.poll(() => data.sent).toEqual([{ status: "active" }]);
    await expect
      .poll(() => titles("Active").some((text) => text.includes("Wall sconce")))
      .toBe(true);
    expect(count("Draft")).toBe("0");
  });

  it("should_return_the_card_and_explain_when_the_backend_rejects_the_move", async () => {
    const data = store();
    const admin = boardAdmin(data, [
      lumen.rejectUpdate(PRODUCTS, 422, {
        message: "The given data was invalid.",
        errors: { status: [REJECTED] },
      }),
    ]);
    const { screen } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin,
      statuses: STATUSES,
    });
    await expect.poll(() => titles("Draft").length).toBe(1);

    card("Wall sconce").focus();
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard(" ");

    await expect.element(screen.getByText(REJECTED, { exact: false }).first()).toBeVisible();
    await expect
      .poll(() => titles("Draft").some((text) => text.includes("Wall sconce")))
      .toBe(true);
    expect(titles("Active").some((text) => text.includes("Wall sconce"))).toBe(false);
  });

  it("should_open_the_peek_when_a_card_is_clicked", async () => {
    const data = store();
    const { router, screen } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin: createTestAdmin([
        saving(data),
        listing(data),
        lumen.list("categories", []),
        lumen.record(PRODUCTS, () => data.rows[0] ?? {}),
      ]),
      statuses: STATUSES,
    });
    await expect.poll(() => titles("Active").length).toBe(2);

    await screen
      .getByRole("region", { name: "Products board" })
      .getByText("Desk lamp", { exact: true })
      .click();

    await expect.poll(() => router.state.location.searchStr).toContain("peek=1");
  });

  it("should_show_the_table_when_the_resource_cannot_update", async () => {
    const admin = createTestAdmin(
      [lumen.list("orders", [order(22, { status: "paid" }), order(23, { status: "pending" })])],
      { resources: { orders: { operations: { update: false } } } },
    );
    const { screen } = await renderShell("/orders?board=status", { admin });

    await expect.element(screen.getByRole("grid")).toBeVisible();
    expect(document.querySelector('[data-slot="board-card"]')).toBeNull();
  });

  it("should_stack_the_columns_and_scroll_down_on_a_phone", async () => {
    const data = store();
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      viewport: { width: PHONE_PX, height: PHONE_HEIGHT_PX },
    });
    await expect.poll(() => titles("Active").length).toBe(2);

    const [draft, active] = [column("Draft"), column("Active")].map((element) =>
      element.getBoundingClientRect(),
    );
    expect(active?.top).toBeGreaterThanOrEqual(draft?.bottom ?? Infinity);
    expect(Math.round(active?.left ?? -1)).toBe(Math.round(draft?.left ?? 0));
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE_PX);
  });

  it("should_not_scroll_a_column_inside_the_page_on_a_phone", async () => {
    const data = store();
    const many = Array.from({ length: 12 }, (_, index) =>
      product(10 + index, { name: `Lamp ${index + 1}`, status: "active" }),
    );
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin({ ...data, rows: [...data.rows, ...many] }),
      statuses: STATUSES,
      viewport: { width: PHONE_PX, height: PHONE_HEIGHT_PX },
    });
    await expect.poll(() => titles("Active").length).toBeGreaterThan(2);

    const scrolling = [...column("Active").querySelectorAll<HTMLElement>("*")].filter(
      (element) =>
        ["auto", "scroll"].includes(getComputedStyle(element).overflowY) &&
        element.scrollHeight > element.clientHeight + 1,
    );
    expect(scrolling).toEqual([]);
  });

  it("should_have_no_accessibility_violations_on_the_board", async () => {
    const data = store();
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.poll(() => titles("Active").length).toBe(2);

    expect(await axeViolations()).toEqual([]);
  });
});

describe("board rules per record and column", () => {
  it("should_keep_a_card_out_of_a_column_its_record_does_not_allow", async () => {
    const data = store();
    data.rows[2] = { ...data.rows[2], available_moves: ["archived"] };
    const admin = createTestAdmin([saving(data), listing(data), lumen.list("categories", [])], {
      resources: {
        products: {
          fields: { status: { lifecycle: { transitions: {}, allowedFrom: "available_moves[]" } } },
        },
      },
    });
    const { screen } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin,
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.poll(() => titles("Draft").length).toBe(1);

    card("Wall sconce").focus();
    await userEvent.keyboard(" ");

    await expect.poll(() => column("Active").hasAttribute("data-blocked")).toBe(true);
    expect(column("Archived").hasAttribute("data-blocked")).toBe(false);
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard(" ");
    await expect.poll(() => column("Active").hasAttribute("data-blocked")).toBe(false);
    expect(data.sent).toEqual([]);
    expect(titles("Active").some((text) => text.includes("Wall sconce"))).toBe(false);
    expect(screen.getByText("Wall sconce can’t move to Active").query()).toBeNull();
  });

  it("should_count_matching_cards_sort_them_and_fold_the_old_ones", async () => {
    const data = store();
    data.rows[0] = { ...data.rows[0], rating: null };
    data.rows[1] = { ...data.rows[1], rating: 4 };
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: boardAdmin(data),
      statuses: STATUSES,
      views: TABLE_FIRST,
      boardColumns: {
        products: {
          summary: { label: "rated", when: { field: "rating", op: "notEmpty" } },
          sort: [{ field: "rating", dir: "desc" }],
          fold: { when: { field: "rating", op: "empty" } },
        },
      },
    });
    await expect.poll(() => titles("Active").length).toBe(1);

    const active = column("Active");
    expect(active.querySelector('[data-slot="board-summary"]')?.textContent).toBe("1 rated");
    expect(titles("Active")[0]).toContain("Floor lamp");
    const fold = active.querySelector<HTMLButtonElement>('[data-slot="board-fold"]');
    expect(fold?.textContent).toBe("1 older card");
    await act(() => fold?.click());
    await expect.poll(() => titles("Active").length).toBe(2);
  });
});

describe("item actions inside board cards", () => {
  const text = { nullable: false, readOnly: true, required: false } as const;
  const TASKS = {
    resources: {
      products: {
        fields: {
          tasks: {
            type: "list" as const,
            label: "Tasks",
            items: {
              ...text,
              name: "tasks",
              type: "object" as const,
              label: "Task",
              fields: [
                { ...text, name: "id", type: "integer" as const, label: "Id" },
                { ...text, name: "title", type: "string" as const, label: "Title" },
              ],
            },
            itemOperations: { delete: "products.tags.destroy" },
          },
        },
      },
    },
  };

  function taskAdmin(data: Store, sent: string[]) {
    data.rows[0] = { ...data.rows[0], tasks: [{ id: 5, title: "Call the courier" }] };
    const remove = http.delete(`${LUMEN_BASE_URL}/products/:product/tags/:tag`, ({ params }) => {
      sent.push(`${String(params.product)}/${String(params.tag)}`);
      return new HttpResponse(null, { status: 204 });
    });
    return createTestAdmin(
      [remove, saving(data), listing(data), lumen.list("categories", [])],
      TASKS,
    );
  }

  it("should_run_an_item_action_from_the_card_without_opening_the_record", async () => {
    const data = store();
    const sent: string[] = [];
    const { screen, router } = await renderShell(`/${PRODUCTS}?board=status`, {
      admin: taskAdmin(data, sent),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    const card = () =>
      [...document.querySelectorAll<HTMLElement>('[data-slot="board-card"]')].find((element) =>
        element.textContent?.includes("Desk lamp"),
      );
    await expect.poll(() => card()?.textContent).toContain("Call the courier");

    await act(() =>
      userEvent.click(
        card()?.querySelector('[data-slot="item-actions"] button[aria-label="Delete"]') ??
          document.body,
      ),
    );
    await screen.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

    await expect.poll(() => sent).toEqual(["1/5"]);
    expect(router.state.location.pathname).toBe(`/${PRODUCTS}`);
  });

  it("should_keep_cards_with_items_free_of_accessibility_violations", async () => {
    const data = store();
    await renderShell(`/${PRODUCTS}?board=status`, {
      admin: taskAdmin(data, []),
      statuses: STATUSES,
      views: TABLE_FIRST,
    });
    await expect.poll(() => document.querySelector('[data-slot="item-actions"]')).not.toBeNull();

    expect(await axeViolations()).toEqual([]);
  });
});
