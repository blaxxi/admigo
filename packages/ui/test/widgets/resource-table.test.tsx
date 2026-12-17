import { allowMotion } from "../motion";
import type { AdminResource } from "@admigo/core";
import { useRouterState } from "@tanstack/react-router";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { useAdmin } from "../../src/shared/api";
import { ResourceTable, useListState, useTableModel } from "../../src/widgets/resource-table";
import { RowsTable } from "../../src/widgets/resource-table/ui/preview-table";
import { axeViolations } from "../axe";
import {
  createTestAdmin,
  customer,
  lumenSpecWith,
  order,
  product,
  products,
  withResources,
} from "../factories";
import { focusClipFindings, scaleFindings } from "../gates";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { controlHeight, heightOf } from "../control-scale";
import { gate, settled } from "../settled";
import { DESKTOP, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const PREFIX = "rel.";
const OTHER_PREFIX = "other.";
const PER_PAGE = 2;
const PAGE_TWO = "2";
const RECORD_COUNT = 5;
const MANY_ROWS = 50;
const PINNED_ORDER_COLUMNS = [
  "id",
  "customer",
  "customer_id",
  "status",
  "total",
  "refunded",
  "placed_on",
  "payment",
  "payment.due_on",
  "created_at",
];
const WRITE_ONLY = "description";
const CATEGORY_IDS = [3, 4, 3, 5, 4];
const CATEGORY_NAMES: Readonly<Record<number, string>> = { 3: "Lamps", 4: "Chairs", 5: "Desks" };
const ROW_PX = 36;
const CENTER_TOLERANCE_PX = 0.5;
const HEADER_PX = 32;
const FOOTER_PX = 36;
const VISIBLE_ROWS_AT_900 = 19;
const RELATIVE = /^(Today|Yesterday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b|ago$/;
const STATUS_CONTENT_PX = 120;
const TEXT_ROOM_PX = 480;
const NO_TOTAL_MAPPING = {
  filter: { param: "filter[{field}]", ops: { eq: "" }, opStyle: "suffix", arraySeparator: "," },
  sort: { param: "sort", descPrefix: "-", separator: "," },
  page: { kind: "offset", pageParam: "page", perPageParam: "per_page" },
  response: { itemsPath: "data" },
} as const;
const SMALL_PAGES = {
  resources: {
    products: {
      views: [
        {
          id: "all",
          resource: PRODUCTS,
          name: "All",
          scope: "global" as const,
          isDefault: true,
          query: {
            filters: [],
            sort: [],
            page: { kind: "offset" as const, page: 1, perPage: PER_PAGE },
          },
        },
      ],
    },
  },
};
const STATUSES = {
  "orders.status": {
    pending: { glyph: "dashed", hue: "amber" },
    paid: { glyph: "half", hue: "blue" },
    shipped: { glyph: "check", hue: "green" },
    refunded: { glyph: "reverted", hue: "violet" },
    cancelled: { glyph: "slashed", hue: "neutral" },
  },
} as const;

function Location(): ReactElement {
  const search = useRouterState({ select: (state) => state.location.searchStr });
  return <output aria-label="location">{search}</output>;
}

function Grid({ prefix }: { readonly prefix: string }): ReactElement {
  const admin = useAdmin();
  const resource: AdminResource = admin.resource(PRODUCTS);
  const state = useListState(resource, { prefix });
  const model = useTableModel(resource, state);
  return (
    <section aria-label={prefix} className="flex h-96 flex-col">
      <ResourceTable model={model} />
    </section>
  );
}

function searchParams(): URLSearchParams {
  return new URLSearchParams(document.querySelector("output")?.textContent ?? "");
}

function rect(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) throw new Error(`No ${selector}.`);
  return element.getBoundingClientRect();
}

async function sortBy(screen: Awaited<ReturnType<typeof renderWithProviders>>, name: string) {
  await screen.getByRole("columnheader", { name }).getByRole("button").click();
  await screen.getByRole("menuitem", { name: "Ascending" }).click();
}

describe("resource table", () => {
  it("should_keep_a_lone_column_under_its_header", async () => {
    const admin = createTestAdmin(
      [lumen.list("tags", [{ id: 1, name: "Bestseller", color: "teal" }])],
      {
        resources: {
          tags: {
            views: [
              {
                id: "all",
                resource: "tags",
                name: "All",
                scope: "global",
                isDefault: true,
                columns: ["name"],
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } },
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/tags", { admin });
    await expect.element(screen.getByText("Bestseller")).toBeVisible();

    const head = document.querySelectorAll("table[role=grid] thead th")[1];
    const cell = document.querySelectorAll("table[role=grid] tbody tr td")[1];

    expect(cell?.getBoundingClientRect().x).toBe(head?.getBoundingClientRect().x);
  });

  it("should_load_an_embedded_preview_with_rows_shaped_like_its_header", async () => {
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, () => new Promise<never>(() => undefined)),
    ]);
    function Preview(): ReactElement {
      const resource = useAdmin().resource(PRODUCTS);
      return <RowsTable resource={resource} rows={[]} loading skeletonRows={PER_PAGE} />;
    }
    await renderWithProviders(<Preview />, { admin, path: `/${PRODUCTS}` });
    const rows = () => [...document.querySelectorAll("table[role=grid] tbody tr")];
    await expect.poll(() => rows().length).toBe(PER_PAGE);

    const header = document.querySelectorAll("table[role=grid] thead tr:first-child th").length;
    expect(rows().every((row) => row.children.length === header)).toBe(true);
    expect(
      rows()
        .flatMap((row) => [...row.children])
        .every((cell) => getComputedStyle(cell).borderRightWidth === "0px"),
    ).toBe(true);
  });

  it("should_hide_the_page_range_when_nothing_matches", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, [])]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("No products yet")).toBeVisible();

    const footer = document.querySelector('[data-slot="table-footer"]');
    expect(footer?.textContent).not.toMatch(/\d+\u2013\d+ of/u);
    expect(footer?.querySelector('button[aria-label="Next page"]')).toBeNull();
  });

  it("should_build_columns_from_fields_without_write_only_or_the_id_when_a_name_exists", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))], {
      resources: { products: { fields: { [WRITE_ONLY]: { writeOnly: true } } } },
    });
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });

    await expect.element(screen.getByRole("columnheader", { name: "Name" })).toBeVisible();

    const headers = screen
      .getByRole("columnheader")
      .elements()
      .map((cell) => cell.textContent);
    expect(headers).not.toContain("Description");
    expect(headers).not.toContain("Meta");
    expect(headers).not.toContain("ID");
    expect(headers).not.toContain("Id");
  });

  it("should_round_trip_sort_and_page_through_url_when_prefixed", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))], SMALL_PAGES);
    const screen = await renderWithProviders(
      <>
        <Grid prefix={PREFIX} />
        <Location />
      </>,
      { admin, path: `/${PRODUCTS}?${PREFIX}pp=${PER_PAGE}` },
    );
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    await sortBy(screen, "Name");
    await screen.getByRole("button", { name: "Next page" }).click();

    await expect.poll(() => searchParams().get(`${PREFIX}p`)).toBe(PAGE_TWO);
    expect(searchParams().get(`${PREFIX}s`)).toBe("name");
    await expect
      .element(screen.getByRole("columnheader", { name: "Name" }))
      .toHaveAttribute("aria-sort", "ascending");
  });

  it("should_not_collide_when_two_grids_use_different_prefixes", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const screen = await renderWithProviders(
      <>
        <Grid prefix={PREFIX} />
        <Grid prefix={OTHER_PREFIX} />
        <Location />
      </>,
      { admin, path: `/${PRODUCTS}?${PREFIX}pp=${PER_PAGE}&${OTHER_PREFIX}pp=${PER_PAGE}` },
    );
    const first = screen.getByRole("region", { name: PREFIX });
    await expect.element(first.getByText("Product 1", { exact: true })).toBeVisible();

    await first.getByRole("button", { name: "Next page" }).click();

    await expect.poll(() => searchParams().get(`${PREFIX}p`)).toBe(PAGE_TWO);
    expect(searchParams().get(`${OTHER_PREFIX}p`)).toBeNull();
  });

  it("should_show_dropped_params_notice_when_url_is_malformed", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen, router } = await renderShell(`/${PRODUCTS}?bogus=1`, { admin });

    await expect.element(screen.getByText(/Unknown or invalid: bogus/)).toBeVisible();
    await screen.getByRole("button", { name: "Dismiss" }).click();

    await expect.poll(() => router.state.location.searchStr).toBe("");
  });

  it("should_ignore_a_search_in_the_link_when_the_list_offers_no_search", async () => {
    const requested: string[] = [];
    const orders = http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
      requested.push(request.url);
      return HttpResponse.json({ data: [order(1), order(2)], meta: { total: 2 } });
    });
    const admin = createTestAdmin([orders]);
    const { screen } = await renderShell("/orders?q=lamp", { admin });

    await expect.element(screen.getByText(/Unknown or invalid: search/)).toBeVisible();
    expect(screen.getByRole("searchbox").elements()).toHaveLength(0);
    expect(requested.length).toBeGreaterThan(0);
    expect(requested.filter((url) => url.includes("lamp"))).toEqual([]);
  });

  it("should_size_the_dropped_params_dismiss_button_to_the_control_height", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}?bogus=1`, { admin });

    const dismiss = screen.getByRole("button", { name: "Dismiss" });
    await expect.element(dismiss).toBeVisible();
    expect(heightOf(dismiss.element())).toBe(controlHeight());
  });

  it("should_name_the_field_of_a_filter_the_list_could_not_apply", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}?f.status.zz=1`, { admin });

    await expect.element(screen.getByText(/Unknown or invalid: Status filter/)).toBeVisible();
  });

  it("should_keep_rows_and_show_a_refresh_bar_when_page_changes", async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hold = async (pageNumber: number) => (pageNumber === 2 ? held : undefined);
    const admin = createTestAdmin(
      [lumen.list(PRODUCTS, products(RECORD_COUNT), hold)],
      SMALL_PAGES,
    );
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    await screen.getByRole("button", { name: "Next page" }).click();

    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    await expect.poll(() => document.querySelector('[data-slot="refresh-bar"]')).not.toBeNull();
    release();
    await expect.element(screen.getByText("Product 3", { exact: true })).toBeVisible();
  });

  it("should_mark_the_grid_busy_while_its_rows_are_skeletons", async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT), async () => held)]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    const skeletonGrid = () =>
      document.querySelector('table[role="grid"]:has(tbody [data-slot="skeleton"])');
    await expect.poll(skeletonGrid).not.toBeNull();

    expect(skeletonGrid()?.getAttribute("aria-busy")).toBe("true");
    release();
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    expect(document.querySelector('table[role="grid"]')?.hasAttribute("aria-busy")).toBe(false);
  });

  it("should_mark_a_relation_busy_while_its_title_loads", async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const rows = CATEGORY_IDS.map((categoryId, index) =>
      product(index + 1, { category_id: categoryId }),
    );
    const categories = http.get(`${LUMEN_BASE_URL}/categories`, async ({ request }) => {
      await held;
      const ids = new URL(request.url).searchParams.get("filter[id]") ?? "";
      const data = ids
        .split(",")
        .map((id) => ({ id: Number(id), name: CATEGORY_NAMES[Number(id)], parent_id: null }));
      return HttpResponse.json({ data, meta: { total: data.length } });
    });
    const admin = createTestAdmin([lumen.list(PRODUCTS, rows), categories]);
    const screen = await renderWithProviders(<Grid prefix={PREFIX} />, {
      admin,
      path: `/${PRODUCTS}`,
    });
    const pending = () => document.querySelector('section [data-slot="skeleton"]');
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    await expect.poll(pending).not.toBeNull();

    expect(pending()?.closest('[aria-busy="true"]')).not.toBeNull();
    release();
    await expect.element(screen.getByText("Desks")).toBeVisible();
    expect(document.querySelector('section [aria-busy="true"]')).toBeNull();
  });

  it("should_load_relations_in_one_request_per_resource_when_page_renders", async () => {
    const requests: string[] = [];
    const rows = CATEGORY_IDS.map((categoryId, index) =>
      product(index + 1, { category_id: categoryId }),
    );
    const categories = http.get(`${LUMEN_BASE_URL}/categories`, ({ request }) => {
      const ids = new URL(request.url).searchParams.get("filter[id]") ?? "";
      requests.push(ids);
      const data = ids
        .split(",")
        .map((id) => ({ id: Number(id), name: CATEGORY_NAMES[Number(id)], parent_id: null }));
      return HttpResponse.json({ data, meta: { total: data.length } });
    });
    const admin = createTestAdmin([lumen.list(PRODUCTS, rows), categories]);
    const screen = await renderWithProviders(<Grid prefix={PREFIX} />, {
      admin,
      path: `/${PRODUCTS}`,
    });

    await expect.element(screen.getByText("Desks")).toBeVisible();

    expect(requests).toHaveLength(1);
    expect(requests[0]?.split(",").sort()).toEqual(["3", "4", "5"]);
  });

  it("should_offer_load_more_without_page_arrows_when_pages_follow_a_cursor", async () => {
    const base = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const plain = base.resource(PRODUCTS);
    const cursor: AdminResource = {
      ...plain,
      capabilities: () => ({ ...plain.capabilities(), cursor: true }),
      list: async () => ({
        items: products(2),
        total: RECORD_COUNT,
        nextCursor: "next",
      }),
    };
    const admin = withResources(base, (item) => (item.def.name === PRODUCTS ? cursor : item));
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 2", { exact: true })).toBeVisible();

    await expect.element(screen.getByRole("button", { name: "Load more" })).toBeVisible();
    expect(
      document.querySelector('[data-slot="table-footer"] [aria-label="Next page"]'),
    ).toBeNull();
  });

  it("should_render_load_more_when_total_is_absent", async () => {
    const admin = createTestAdmin(
      [lumen.list(PRODUCTS, products(RECORD_COUNT))],
      {
        resources: {
          products: { ...SMALL_PAGES.resources.products, listing: { unset: ["total"] } },
        },
      },
      { mapping: NO_TOTAL_MAPPING },
    );
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 2", { exact: true })).toBeVisible();

    await screen.getByRole("button", { name: "Load more" }).click();

    await expect.element(screen.getByText("Product 4", { exact: true })).toBeVisible();
  });
});

describe("table geometry", () => {
  it("should_size_rows_header_and_footer_and_fit_19_rows_at_1440_by_900", async () => {
    const admin = createTestAdmin([
      lumen.list(
        "orders",
        Array.from({ length: MANY_ROWS }, (_, index) => order(index + 1)),
      ),
    ]);
    await renderShell("/orders", {
      admin,
      viewport: { width: 1440, height: 900 },
      metrics: { orders: false },
    });
    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBe(MANY_ROWS);

    const rows = [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];
    expect(rows[0]?.getBoundingClientRect().height).toBe(ROW_PX);
    expect(rect("thead tr").height).toBe(HEADER_PX);
    expect(rect('[data-slot="table-footer"]').height).toBe(FOOTER_PX);
    const scroller = rect('[data-slot="grid-scroller"]');
    const fully = rows.filter((row) => row.getBoundingClientRect().bottom <= scroller.bottom);
    expect(fully.length).toBeGreaterThanOrEqual(VISIBLE_ROWS_AT_900);
  });

  it("should_draw_vertical_and_horizontal_lines_on_body_cells_and_reach_the_right_edge", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    const cell = document.querySelector<HTMLElement>('tr[data-slot="row"] td[data-col]');
    const style = getComputedStyle(cell ?? document.body);
    expect(style.borderInlineEndWidth).toBe("1px");
    expect(style.borderBottomWidth).toBe("1px");
    const scroller = rect('[data-slot="grid-scroller"]');
    await expect.poll(() => rect("table").right).toBeGreaterThanOrEqual(scroller.right - 1);
    expect(rect('tr[data-slot="row"]').right).toBeGreaterThanOrEqual(scroller.right - 1);
    expect(Math.abs(rect("thead th:last-child").right - scroller.right)).toBeLessThanOrEqual(1);
  });

  it("should_scroll_the_body_so_the_last_row_ends_above_the_footer", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(MANY_ROWS))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    const rows = document.querySelectorAll<HTMLElement>('tr[data-slot="row"]');
    const scroller = document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');
    const last = rows[rows.length - 1];
    if (scroller === null || last === undefined) throw new Error("No grid.");

    scroller.scrollTop = scroller.scrollHeight;

    await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      rect('[data-slot="table-footer"]').top + 1,
    );
    expect(rect("thead").top).toBeCloseTo(scroller.getBoundingClientRect().top, 0);
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
  });

  it("should_center_every_chip_on_one_line_when_a_row_mixes_status_and_relations", async () => {
    const ada = customer(2, { name: "Ada Lovelace" });
    const admin = createTestAdmin([
      lumen.list("orders", [order(1, { customer: ada, customer_id: 2 })]),
      lumen.list("customers", [ada]),
    ]);
    const { screen } = await renderShell("/orders", { admin, statuses: STATUSES });
    await expect.element(screen.getByText("Ada Lovelace").first()).toBeVisible();

    const row = document.querySelector<HTMLElement>('tr[data-slot="row"]');
    const chips = [
      ...(row?.querySelectorAll(
        '[data-slot="chip"], [data-slot="status-text"], [data-slot="tag"]',
      ) ?? []),
    ];
    const centers = chips.map((chip) => {
      const box = chip.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    expect(chips.length).toBeGreaterThan(1);
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(CENTER_TOLERANCE_PX);
  });

  it("should_keep_cells_on_one_line_with_absolute_dates_and_no_dash_for_a_missing_value", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(1), order(2, { payment: null })])]);
    const { screen } = await renderShell("/orders", { admin, statuses: STATUSES });
    await expect.element(screen.getByText("Paid").first()).toBeVisible();

    for (const cell of document.querySelectorAll<HTMLElement>('tr[data-slot="row"] td')) {
      expect(cell.getBoundingClientRect().height).toBe(ROW_PX);
      expect(cell.textContent?.trim()).not.toBe("—");
      expect(cell.textContent?.trim() ?? "").not.toMatch(RELATIVE);
    }
    const payment = document.querySelector('tr[data-row-id="2"] td[data-col="payment"]');
    expect(payment?.querySelector('[data-slot="cell-empty"]')).not.toBeNull();
    expect(payment?.textContent).not.toContain("—");
    for (const time of document.querySelectorAll("time")) {
      expect(time.getAttribute("data-full-value")).toMatch(/2026/);
      expect(time.getAttribute("data-relative-value")).not.toBeNull();
    }
  });

  it("should_lead_orders_with_the_identifier_as_primary", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(22)])]);
    await renderShell("/orders", { admin });

    await expect
      .poll(() => document.querySelector('tr[data-slot="row"] td[data-col]'))
      .not.toBeNull();
    const first = document.querySelector<HTMLElement>('tr[data-slot="row"] td[data-col]');
    expect(first?.textContent).toBe("#22");
  });

  it("should_jump_to_the_last_and_the_first_page_from_the_footer", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}?pp=${PER_PAGE}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    const footer = () => document.querySelector('[data-slot="table-footer"]')?.innerHTML ?? "";
    const first = screen.getByRole("button", { name: "Go to the first page" });
    const last = screen.getByRole("button", { name: "Go to the last page" });
    await expect.element(first).toBeDisabled();

    await last.click();

    await expect.poll(footer).toContain(`${RECORD_COUNT}\u2013${RECORD_COUNT} of ${RECORD_COUNT}`);
    await expect.element(last).toBeDisabled();

    await first.click();

    await expect.poll(footer).toContain(`1\u2013${PER_PAGE} of ${RECORD_COUNT}`);
  });

  it("should_leave_out_the_page_jumps_when_two_pages_hold_every_row", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText(`${RECORD_COUNT} products`)).toBeVisible();

    expect(screen.getByRole("button", { name: "Go to the first page" }).elements()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Go to the last page" }).elements()).toHaveLength(0);
  });

  it("should_show_the_count_and_prev_next_only_in_the_footer", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });

    await expect.element(screen.getByText(`${RECORD_COUNT} products`)).toBeVisible();
    const footer = document.querySelector('[data-slot="table-footer"]');
    expect(footer?.textContent).toContain(`${RECORD_COUNT} products`);
    expect(footer?.querySelector('button[aria-label="Next page"]')).not.toBeNull();
    expect(footer?.querySelectorAll('[role="combobox"], select')).toHaveLength(0);
    expect(footer?.textContent).not.toMatch(/Rows per page/);
  });

  it("should_stay_on_the_scale_and_unclipped_when_focus_moves_through_the_table", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin,
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    const grid = document.querySelector('[data-slot="grid-scroller"]') ?? document.body;

    expect(scaleFindings(grid).map((finding) => `${finding.element} ${finding.detail}`)).toEqual(
      [],
    );
    const clipped = await focusClipFindings(grid, async (element) => {
      element.focus({ focusVisible: true } as FocusOptions);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(clipped.map((finding) => `${finding.element} ${finding.detail}`)).toEqual([]);
  });
});

describe("table column fit", () => {
  const NARROW = { width: 760, height: 800 } as const;
  const FIRST_LINE = 6200;
  const DAY_MS = 86_400_000;

  it("should_hide_low_priority_columns_before_cutting_names_and_offer_them_in_display", async () => {
    const people = Array.from({ length: MANY_ROWS }, (_, index) =>
      customer(index + 1, {
        name: `Bartholomew Featherstonehaugh ${index + 1}`,
        email: `bartholomew.featherstonehaugh${index + 1}@example.test`,
        phone: `+1646697${String(FIRST_LINE + index)}`,
        created_at: new Date(Date.UTC(2026, 10, 1) + index * DAY_MS).toISOString(),
      }),
    );
    const admin = createTestAdmin([lumen.list("customers", people)]);
    const { screen } = await renderShell("/customers", { admin, viewport: NARROW });
    const name = screen.getByText("Bartholomew Featherstonehaugh 1", { exact: true });
    await expect.element(name).toBeVisible();

    const cell = name.element();
    expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
    expect(screen.getByRole("columnheader", { name: /^Created/ }).query()).toBeNull();
    await expect
      .element(screen.getByRole("button", { name: /^Display/ }))
      .toHaveAttribute("title", "1 column is hidden to fit");
    await screen.getByRole("button", { name: /^Display/ }).click();
    const created = screen.getByRole("menuitemcheckbox", { name: /^Created/ });
    await expect.element(created).toHaveAccessibleName("Created at No room");
    await expect.element(created).not.toBeChecked();

    await created.click();

    await expect.element(screen.getByRole("columnheader", { name: /^Created/ })).toBeVisible();
    localStorage.removeItem("admigo:table:customers:default");
  });
});

describe("table column density", () => {
  const CARD = { method: "card", brand: "visa", last4: "4242" };
  const INVOICE = { method: "invoice", number: "INV-1", due_on: "2026-11-30" };

  it("should_hide_a_column_that_is_empty_on_almost_every_loaded_row", async () => {
    const cards = Array.from({ length: MANY_ROWS }, (_, index) =>
      order(index + 1, { payment: CARD }),
    );
    const admin = createTestAdmin([lumen.list("orders", cards), lumen.list("customers", [])]);
    const { screen } = await renderShell("/orders", { admin, statuses: STATUSES });
    await expect.element(screen.getByText("#1", { exact: true })).toBeVisible();

    expect(screen.getByRole("columnheader", { name: /^Due/ }).query()).toBeNull();
    await screen.getByRole("button", { name: "Display" }).click();
    const due = screen.getByRole("menuitemcheckbox", { name: /^Due/ });
    await expect.element(due).toHaveAccessibleName("Due on Hidden: empty");
    await expect.element(due).not.toBeChecked();

    await due.click();

    await expect.element(screen.getByRole("columnheader", { name: /^Due/ })).toBeVisible();
  });

  it("should_keep_a_column_that_has_values_on_enough_rows", async () => {
    const mixed = Array.from({ length: MANY_ROWS }, (_, index) =>
      order(index + 1, { payment: index % 2 === 0 ? INVOICE : CARD }),
    );
    const admin = createTestAdmin([lumen.list("orders", mixed), lumen.list("customers", [])]);
    const { screen } = await renderShell("/orders", { admin, statuses: STATUSES });

    await expect.element(screen.getByRole("columnheader", { name: /^Due/ })).toBeVisible();
  });
});

describe("table column stability", () => {
  const CARD = { method: "card", brand: "visa", last4: "4242" };
  const INVOICE = { method: "invoice", number: "INV-1", due_on: "2026-11-30" };

  it("should_keep_the_same_columns_when_a_filter_narrows_the_rows", async () => {
    const mixed = Array.from({ length: MANY_ROWS }, (_, index) =>
      order(index + 1, { payment: index % 2 === 0 ? INVOICE : CARD }),
    );
    const cards = mixed.filter((row) => row["payment"] === CARD);
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
        const filtered = new URL(request.url).searchParams.has("filter[status]");
        const data = filtered ? cards : mixed;
        return HttpResponse.json({ data, meta: { total: data.length } });
      }),
      lumen.list("customers", []),
    ]);
    const { screen } = await renderShell("/orders?f.status.eq=paid", {
      admin,
      statuses: STATUSES,
    });
    await expect.element(screen.getByText("#2", { exact: true })).toBeVisible();

    await expect.element(screen.getByRole("columnheader", { name: /^Due/ })).toBeVisible();
  });
});

describe("table keyboard and selection", () => {
  it("should_keep_one_row_in_the_tab_order_when_a_shorter_page_replaces_the_focused_row", async () => {
    const FULL_PAGE = 50;
    const LAST_ROW = FULL_PAGE - 1;
    const SHORT_PAGE = 3;
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(FULL_PAGE + SHORT_PAGE))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    const rows = () => [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];

    rows()[LAST_ROW]?.focus();
    await screen.getByRole("button", { name: "Next page" }).click();
    await expect.poll(() => rows().length).toBe(SHORT_PAGE);

    expect(rows().filter((row) => row.tabIndex === 0)).toHaveLength(1);
  });

  it("should_move_row_focus_with_arrows_and_j_k_and_select_with_space", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    const rows = () => [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];

    rows()[0]?.focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => document.activeElement).toBe(rows()[1]);
    await userEvent.keyboard("j");
    await expect.poll(() => document.activeElement).toBe(rows()[2]);
    await userEvent.keyboard("k");
    await expect.poll(() => document.activeElement).toBe(rows()[1]);
    await userEvent.keyboard(" ");

    await expect.poll(() => rows()[1]?.getAttribute("aria-selected")).toBe("true");
    await expect.element(screen.getByText("1 selected")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sort" }).elements()).toHaveLength(0);
  });

  it("should_show_a_centred_checkbox_without_row_numbers_and_tint_selected_rows", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    const row = document.querySelector<HTMLElement>('tr[data-slot="row"]');
    const lead = row?.querySelector("td");
    const box = lead?.querySelector('[data-slot="checkbox"]');
    expect(lead?.textContent).toBe("");
    await expect.poll(() => lead?.getBoundingClientRect().width).toBe(48);
    expect(box === null || box === undefined ? 0 : getComputedStyle(box).opacity).toBe("1");
    const leadBox = lead?.getBoundingClientRect();
    const checkBox = box?.getBoundingClientRect();
    expect(Math.round((checkBox?.left ?? 0) + (checkBox?.width ?? 0) / 2)).toBe(
      Math.round((leadBox?.left ?? 0) + (leadBox?.width ?? 0) / 2),
    );
    await screen.getByRole("checkbox", { name: "Select row 1" }).click({ force: true });

    await expect.poll(() => row?.getAttribute("aria-selected")).toBe("true");
    const tints = [...(row?.querySelectorAll("td") ?? [])].map((cell) =>
      getComputedStyle(cell)
        .boxShadow.split(/,(?![^(]*\))/u)
        .at(-1)
        ?.trim(),
    );
    expect(tints.length).toBeGreaterThan(2);
    expect(new Set(tints).size).toBe(1);
    expect(tints[0]).toContain("inset");
    expect(tints[0]).not.toMatch(/rgba\(0, 0, 0, 0\)/u);
  });

  it("should_fade_the_row_tint_instead_of_snapping_when_a_row_is_hovered", async () => {
    await allowMotion();
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    const cell = document.querySelector<HTMLElement>('tr[data-slot="row"] td[data-col]');
    const style = getComputedStyle(cell ?? document.body);
    expect(style.transitionProperty).toContain("box-shadow");
    expect(Number.parseFloat(style.transitionDuration)).toBeGreaterThan(0);
  });

  it("should_show_a_dash_in_the_header_checkbox_when_only_some_rows_are_selected", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    await screen.getByRole("checkbox", { name: "Select row 1" }).click({ force: true });

    const all = document.querySelector<HTMLElement>('thead [data-slot="checkbox"]');
    await expect.poll(() => all?.hasAttribute("data-indeterminate")).toBe(true);
    const icons = [...(all?.querySelectorAll("svg") ?? [])].filter(
      (icon) => getComputedStyle(icon).display !== "none",
    );
    expect(icons).toHaveLength(1);
    expect(icons[0]?.innerHTML).not.toBe("");
  });

  it("should_fill_the_width_by_widening_text_and_keep_statuses_at_their_content", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin,
      viewport: { width: 1920, height: 1080 },
    });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    const scroller = rect('[data-slot="grid-scroller"]');
    expect(Math.abs(rect("thead th:last-child").right - scroller.right)).toBeLessThanOrEqual(1);
    const status = screen.getByRole("columnheader", { name: /^Status/ }).element();
    const name = screen.getByRole("columnheader", { name: /^Name/ }).element();
    await expect
      .poll(() => status.getBoundingClientRect().width)
      .toBeLessThanOrEqual(STATUS_CONTENT_PX);
    expect(name.getBoundingClientRect().width).toBeGreaterThan(TEXT_ROOM_PX);
    expect(name.hasAttribute("data-grows")).toBe(true);
    expect(status.hasAttribute("data-grows")).toBe(false);
  });

  it("should_not_keep_a_blank_band_for_row_actions_when_the_pointer_can_hover", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin,
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    expect(
      document.querySelector(
        '[data-slot="grid-scroller"] [data-reserved]:not([data-slot="row-actions-overlay"])',
      ),
    ).toBeNull();
    expect(document.querySelector('[data-slot="row-actions-overlay"]')).not.toBeNull();
  });

  it("should_stretch_the_table_to_its_scroller_before_the_columns_are_laid_out_again", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(RECORD_COUNT))]);
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin,
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    const table = document.querySelector<HTMLElement>('[data-slot="grid-scroller"] table');
    for (const col of document.querySelectorAll<HTMLElement>("colgroup col")) {
      col.style.inlineSize = "60px";
    }
    if (table !== null) table.style.inlineSize = "200px";

    const scroller = rect('[data-slot="grid-scroller"]');
    expect(Math.abs(rect("thead th:last-child").right - scroller.right)).toBeLessThanOrEqual(1);
  });

  it("should_hint_at_hidden_columns_until_the_table_is_scrolled_to_its_end", async () => {
    const admin = createTestAdmin([
      lumen.list(
        "orders",
        Array.from({ length: RECORD_COUNT }, (_, index) => order(index + 1)),
      ),
    ]);
    localStorage.setItem(
      "admigo:table:orders:default",
      JSON.stringify({ widths: {}, pinned: PINNED_ORDER_COLUMNS }),
    );
    await renderShell("/orders", {
      admin,
      viewport: { width: 900, height: 800 },
      metrics: { orders: false },
    });
    await expect.poll(() => document.querySelectorAll('tr[data-slot="row"]').length).toBe(5);
    const scroller = document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');
    if (scroller === null) throw new Error("No grid scroller.");
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);

    await expect.poll(() => scroller.hasAttribute("data-overflow-end")).toBe(true);
    scroller.scrollLeft = scroller.scrollWidth;
    await expect.poll(() => scroller.hasAttribute("data-overflow-end")).toBe(false);
    localStorage.removeItem("admigo:table:orders:default");
  });

  it("should_keep_row_actions_at_the_visible_edge_when_the_table_scrolls_sideways", async () => {
    const admin = createTestAdmin([
      lumen.list(
        "orders",
        Array.from({ length: RECORD_COUNT }, (_, index) => order(index + 1)),
      ),
    ]);
    localStorage.setItem(
      "admigo:table:orders:default",
      JSON.stringify({ widths: {}, pinned: PINNED_ORDER_COLUMNS }),
    );
    await renderShell("/orders", {
      admin,
      viewport: { width: 900, height: 800 },
      metrics: { orders: false },
    });
    await expect.poll(() => document.querySelectorAll('tr[data-slot="row"]').length).toBe(5);
    const scroller = document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');
    if (scroller === null) throw new Error("No grid scroller.");
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);

    localStorage.removeItem("admigo:table:orders:default");
    const actions = () =>
      document
        .querySelector('tr[data-slot="row"] [data-slot="row-actions-overlay"]')
        ?.getBoundingClientRect();
    const visible = scroller.getBoundingClientRect();
    await expect.poll(() => actions()?.right ?? Infinity).toBeLessThanOrEqual(visible.right + 1);
    expect(actions()?.left ?? -Infinity).toBeGreaterThanOrEqual(visible.left);
  });

  it("should_hide_low_priority_columns_instead_of_scrolling_when_a_desktop_table_is_narrow", async () => {
    const admin = createTestAdmin([
      lumen.list(
        "orders",
        Array.from({ length: RECORD_COUNT }, (_, index) => order(index + 1)),
      ),
    ]);
    const { screen } = await renderShell("/orders", {
      admin,
      viewport: { width: 1100, height: 800 },
    });
    await expect.poll(() => document.querySelectorAll('tr[data-slot="row"]').length).toBe(5);
    const scroller = document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');

    await expect.element(screen.getByRole("button", { name: /^Display \+\d/ })).toBeVisible();
    expect(scroller?.scrollWidth).toBe(scroller?.clientWidth);
  });
});

describe("named view columns", () => {
  const DESKTOP = { width: 1280, height: 800 } as const;
  const NAMED = [
    "id",
    "customer",
    "status",
    "total",
    "refunded",
    "payment",
    "placed_on",
    "created_at",
    "updated_at",
  ];

  function namedAdmin() {
    return createTestAdmin(
      [
        lumen.list(
          "orders",
          Array.from({ length: RECORD_COUNT }, (_, index) =>
            order(index + 1, {
              customer: customer(1, { name: "Bartholomew Featherstonehaugh-Wolfeschlegel" }),
            }),
          ),
        ),
      ],
      {
        resources: {
          orders: {
            views: [
              {
                id: "all",
                resource: "orders",
                name: "All",
                scope: "global",
                isDefault: true,
                columns: NAMED,
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } },
              },
            ],
          },
        },
      },
    );
  }

  it("should_keep_every_column_a_view_names_at_desktop_width", async () => {
    const { screen } = await renderShell("/orders", { admin: namedAdmin(), viewport: DESKTOP });
    await expect.poll(() => document.querySelectorAll('tr[data-slot="row"]').length).toBe(5);

    await expect.element(screen.getByRole("button", { name: /^Display$/ })).toBeVisible();
    expect(document.querySelectorAll("table[role=grid] thead th[data-col]").length).toBe(
      NAMED.length,
    );
  });

  it("should_still_hide_named_columns_on_a_narrow_table", async () => {
    const { screen } = await renderShell("/orders", {
      admin: namedAdmin(),
      viewport: { width: 760, height: 800 },
    });

    await expect.element(screen.getByRole("button", { name: /^Display \+\d/ })).toBeVisible();
  });

  it("should_keep_a_named_count_column_that_is_all_zero", async () => {
    const admin = createTestAdmin(
      [
        lumen.list(
          "orders",
          Array.from({ length: RECORD_COUNT }, (_, index) =>
            order(index + 1, { returns_count: 0 }),
          ),
        ),
      ],
      {
        resources: {
          orders: {
            views: [
              {
                id: "all",
                resource: "orders",
                name: "All",
                scope: "global",
                isDefault: true,
                columns: ["id", "status", "returns_count", "placed_on"],
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } },
              },
            ],
          },
        },
      },
      {},
      lumenSpecWith({ OrderResource: { returns_count: { type: "integer" } } }),
    );
    await renderShell("/orders", { admin, viewport: DESKTOP });
    await expect.poll(() => document.querySelectorAll('tr[data-slot="row"]').length).toBe(5);

    expect(
      document.querySelector('table[role=grid] thead th[data-col="returns_count"]'),
    ).not.toBeNull();
  });
});

describe("table tree and grouping", () => {
  it("should_nest_categories_with_chevrons_child_counts_and_20px_indents", async () => {
    const admin = createTestAdmin(
      [
        lumen.list("categories", [
          { id: 1, name: "Lighting", parent_id: null },
          { id: 2, name: "Desk lamps", parent_id: 1 },
          { id: 3, name: "Floor lamps", parent_id: 1 },
        ]),
      ],
      {
        resources: {
          categories: {
            fields: {
              parent_id: {
                type: "relation",
                relation: { resource: "categories", kind: "belongsTo" },
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/categories", { admin });
    const toggle = screen.getByRole("button", { name: "Collapse Lighting" });
    await expect.element(toggle).toBeVisible();

    const parent = screen.getByText("Lighting", { exact: true }).element().closest("td");
    const child = screen.getByText("Desk lamps", { exact: true }).element().parentElement;
    expect(parent?.textContent).toContain("2");
    expect(getComputedStyle(child ?? document.body).paddingInlineStart).toBe("20px");
    expect(document.body.textContent).not.toContain("└");
    await toggle.click();

    await expect.element(screen.getByText("Desk lamps", { exact: true })).not.toBeInTheDocument();
  });
});

describe("list page accessibility", () => {
  it.each(["light", "dark"] as const)(
    "should_render_orders_list_without_axe_violations (%s)",
    async (scheme) => {
      await commands.emulateColorScheme(scheme);
      const rows = [
        order(1),
        order(2, { status: "pending", payment: null }),
        order(3, { status: "refunded", customer: customer(4, { name: "Анастасия Колесникова" }) }),
      ];
      const admin = createTestAdmin([lumen.list("orders", rows)], {
        resources: {
          orders: { fields: { total: { type: "money" }, refunded: { type: "money" } } },
        },
      });
      const { screen } = await renderShell("/orders", { admin, statuses: STATUSES });

      await expect.element(screen.getByText("Анастасия Колесникова")).toBeVisible();

      expect(await axeViolations()).toEqual([]);
    },
  );

  it("should_mark_hidden_columns_on_display_once_without_changing_the_count_later", async () => {
    const people = Array.from({ length: 5 }, (_, index) =>
      customer(index + 1, { name: `Bartholomew Featherstonehaugh-Wolfeschlegel ${index + 1}` }),
    );
    const orders = Array.from({ length: MANY_ROWS }, (_, index) =>
      order(index + 1, { customer_id: (index % people.length) + 1 }),
    );
    const lookup = gate();
    const seen: string[] = [];
    const watch = new MutationObserver(() => {
      const title = [...document.querySelectorAll("button")]
        .find((button) => (button.textContent ?? "").startsWith("Display"))
        ?.getAttribute("title");
      if (title !== null && title !== undefined && seen.at(-1) !== title) seen.push(title);
    });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
    const admin = createTestAdmin([
      lumen.list("orders", orders),
      http.get(`${LUMEN_BASE_URL}/customers`, async () => {
        await lookup.passed();
        return HttpResponse.json({ data: people, meta: { total: people.length } });
      }),
    ]);
    const { screen } = await renderShell("/orders", {
      admin,
      viewport: { width: 900, height: 800 },
    });
    await expect.element(screen.getByText("#1", { exact: true })).toBeVisible();
    await settled();
    lookup.open();
    await settled();
    watch.disconnect();

    expect(seen.length).toBeLessThanOrEqual(1);
  });
});
