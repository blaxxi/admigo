import { format, subDays } from "date-fns";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { ComponentType } from "react";
import type { StatusStyles } from "../../src/shared/config";
import { Dashboard, DashboardRow, Leaderboard, Metric, Queues, RecordList } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import "../../src/app/styles/styles.css";

const ISO_DATE = "yyyy-MM-dd";
const WIDE = { width: 1440, height: 1600 } as const;
const FULL_HD = { width: 1920, height: 1600 } as const;
const PHONE = { width: 390, height: 1600 } as const;
const PLOT_GAP_MIN = 12;
const PLOT_GAP_MAX = 16;
const EDGE_SLACK = 1;
const CONTROL_PX = 28;
const STATUSES: StatusStyles = {
  "orders.status": {
    pending: { glyph: "dashed", hue: "amber" },
    paid: { glyph: "half", hue: "blue" },
  },
};
const OVERRIDES = {
  resources: {
    customers: { fields: { email: { type: "email" as const } } },
    orders: {
      fields: { total: { type: "money" as const }, refunded: { type: "money" as const } },
      views: [
        {
          id: "pending",
          resource: "orders",
          name: "Pending",
          scope: "global" as const,
          query: {
            filters: [{ field: "status", op: "eq" as const, value: "pending" }],
            sort: [],
            page: { kind: "offset" as const, page: 1, perPage: 50 },
          },
        },
      ],
    },
  },
};
const LISTS = "minmax(0, 2fr) minmax(0, 1fr)";

function Commerce() {
  return (
    <Dashboard period="30d">
      <DashboardRow title="Today" columns="1.2fr 1fr 1.5fr">
        <Metric resource="orders" metric="sum:total" label="Gross volume" variant="today" />
        <Metric resource="orders" label="Orders" variant="today" />
        <Queues />
      </DashboardRow>
      <DashboardRow title="Overview" columns={3} period>
        <Metric resource="orders" metric="sum:total" label="Gross volume" />
        <Metric resource="orders" label="Orders" />
        <Metric resource="orders" metric="sum:refunded" label="Refunded" polarity="down-good" />
      </DashboardRow>
      <DashboardRow columns={LISTS}>
        <RecordList resource="orders" />
        <Leaderboard resource="orders" by="customer_id" metric="sum:total" />
      </DashboardRow>
    </Dashboard>
  );
}

const PENDING = 4;

function TodayOnly() {
  return (
    <Dashboard>
      <DashboardRow title="Today">
        <Metric resource="orders" variant="today" />
        <Queues />
      </DashboardRow>
    </Dashboard>
  );
}

function WithUnanswerable() {
  return (
    <Dashboard>
      <DashboardRow title="Overview" columns={3} period>
        <Metric resource="orders" label="Orders" />
        <Metric resource="products" metric="sum:price" time="created_at" label="Catalogue value" />
        <Metric resource="orders" metric="sum:total" label="Gross volume" />
      </DashboardRow>
    </Dashboard>
  );
}

function SignUps() {
  return (
    <Dashboard period="30d">
      <DashboardRow title="Overview" columns={3} period>
        <Metric resource="customers" time="created_at" source="rows" label="Sign-ups" />
      </DashboardRow>
    </Dashboard>
  );
}

function NewCustomers() {
  return (
    <Dashboard>
      <DashboardRow title="Overview" columns={3} period>
        <Metric resource="customers" time="created_at" label="New customers" />
      </DashboardRow>
    </Dashboard>
  );
}

function day(daysAgo: number): string {
  return format(subDays(FIXED_NOW, daysAgo), ISO_DATE);
}

function aggregate(path: string, answer: (metric: string, groupBy: string | null) => unknown) {
  return http.get(`${LUMEN_BASE_URL}/${path}/aggregate`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    return HttpResponse.json({
      data: answer(params.get("metric") ?? "count", params.get("groupBy")),
    });
  });
}

function orderBuckets(metric: string, groupBy: string | null) {
  if (groupBy === "status")
    return [
      { key: "paid", value: 12 },
      { key: "pending", value: PENDING },
    ];
  if (groupBy === "customer_id") return [{ key: "1", value: 640.5 }];
  if (metric === "sum:refunded")
    return [
      { key: day(3), value: 10 },
      { key: day(35), value: 40 },
    ];
  const scale = metric === "count" ? 1 : 100;
  return [
    { key: day(0), value: 2 * scale },
    { key: day(1), value: 3 * scale },
    { key: day(40), value: 1 * scale },
  ];
}

function admin() {
  return createTestAdmin(
    [
      aggregate("orders", orderBuckets),
      aggregate("customers", () => [{ key: day(2), value: 1 }]),
      lumen.list(
        "orders",
        [order(1, { status: "pending", customer: customer(1) })],
        async () => undefined,
      ),
      lumen.list("customers", [customer(1)]),
      lumen.list("products", []),
      lumen.list("categories", []),
      lumen.record("customers", () => customer(1)),
    ],
    OVERRIDES,
  );
}

async function home(
  page: ComponentType = Commerce,
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  const shell = await renderShell("/", {
    admin: admin(),
    statuses: STATUSES,
    viewport,
    home: page,
  });
  await expect.element(shell.screen.getByRole("heading", { name: "Overview" })).toBeVisible();
  return shell;
}

function contentBox(element: HTMLElement): { readonly left: number; readonly right: number } {
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return {
    left: box.left + Number.parseFloat(style.paddingLeft),
    right: box.right - Number.parseFloat(style.paddingRight),
  };
}

function shown(element: HTMLElement): boolean {
  return getComputedStyle(element).display !== "none";
}

function all(selector: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(selector)];
}

beforeEach(() => fixClock());
afterEach(() => freeClock());

describe("dashboard", () => {
  it("should_title_the_page_home_and_compose_today_overview_and_lists_in_order", async () => {
    const { screen } = await home();

    await expect
      .element(screen.getByRole("heading", { level: 1, name: "Home" }))
      .toBeInTheDocument();
    const order = all('[data-slot="dashboard-row"]').map((row) => row.getBoundingClientRect().top);
    expect(order).toHaveLength(3);
    expect(order.every((top) => top >= 0)).toBe(true);
    expect([...order].sort((left, right) => left - right)).toEqual(order);
    expect(document.body.textContent).not.toMatch(
      /Good (morning|afternoon|evening)|endpoint|aggregate/,
    );
  });

  it("should_run_section_hairlines_full_bleed_and_start_every_block_at_one_inset", async () => {
    await home(Commerce, FULL_HD);

    const scroller = document
      .querySelector<HTMLElement>('[data-slot="dashboard"]')
      ?.closest(".overflow-y-auto");
    const frame = scroller?.getBoundingClientRect();
    const rules = all('[data-slot="dashboard"] hr')
      .filter(shown)
      .map((rule) => rule.getBoundingClientRect());
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(Math.abs(rule.left - (frame?.left ?? -1))).toBeLessThanOrEqual(1);
      expect(Math.abs(rule.right - (frame?.right ?? -1))).toBeLessThanOrEqual(1);
    }
    const starts = all('[data-slot="dashboard-row"]').map(
      (row) => row.getBoundingClientRect().left,
    );
    expect(new Set(starts).size).toBe(1);
  });

  it("should_divide_rows_that_a_page_component_renders_together", async () => {
    function Rows() {
      return (
        <>
          <DashboardRow title="Overview" columns={1}>
            <p>One</p>
          </DashboardRow>
          <DashboardRow title="Second" columns={1}>
            <p>Two</p>
          </DashboardRow>
          <DashboardRow title="Third" columns={1}>
            <p>Three</p>
          </DashboardRow>
        </>
      );
    }
    function Grouped() {
      return (
        <Dashboard title="Grouped">
          <Rows />
        </Dashboard>
      );
    }
    await home(Grouped, WIDE);

    await expect.poll(() => all('[data-slot="dashboard"] hr').filter(shown).length).toBe(2);
  });

  it("should_keep_28px_for_today_only_and_put_every_big_number_alone_on_its_line", async () => {
    await home();
    await expect.poll(() => all('[data-slot="tile"] [data-slot="big-number"]').length).toBe(3);

    const sizes = all('[data-slot="big-number"]').map(
      (element) => getComputedStyle(element).fontSize,
    );
    expect(new Set(sizes)).toEqual(new Set(["28px", "20px"]));
    expect(
      all('[data-slot="dashboard-row"]:first-of-type [data-slot="big-number"]').every(
        (element) => getComputedStyle(element).fontSize === "28px",
      ),
    ).toBe(true);
    for (const number of all('[data-slot="big-number"]')) {
      const next = number.nextElementSibling;
      expect(next === null ? Infinity : next.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        number.getBoundingClientRect().bottom,
      );
    }
    expect(
      all('[data-slot="meta-line"] [style*="background"], [data-slot="delta"][class*="bg-"]'),
    ).toHaveLength(0);
  });

  it("should_colour_a_falling_refund_total_as_good", async () => {
    const { screen } = await home();

    const tile = screen
      .getByText("Refunded", { exact: true })
      .element()
      .closest('[data-slot="tile"]');
    await expect.poll(() => tile?.querySelector('[data-slot="delta"]')?.textContent).toMatch(/^−/);
    expect(tile?.querySelector('[data-slot="delta"]')?.className).toContain(
      "text-success-foreground",
    );
  });

  it("should_draw_every_trend_with_the_public_chart_dated_axes_and_value_ticks", async () => {
    await home();
    await expect.poll(() => all('[data-slot="chart"] [data-slot="chart-x-axis"]').length).toBe(3);

    for (const chart of all('[data-slot="tile"] [data-slot="chart"]')) {
      const dates = [...chart.querySelectorAll('[data-slot="chart-x-axis"] span')].map(
        (label) => label.textContent ?? "",
      );
      const ticks = [...chart.querySelectorAll('[data-slot="chart-y-axis"] span')].map(
        (label) => label.textContent ?? "",
      );
      expect(dates.length).toBeGreaterThanOrEqual(2);
      expect(dates.join(" ")).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.some((tick) => /^\$?0$/.test(tick))).toBe(true);
      expect(chart.querySelector('[data-slot="chart-legend"]')).toBeNull();
      expect(chart.querySelector('[data-slot="chart-plot"]')?.getAttribute("aria-label")).toBe(
        chart.closest('[data-slot="tile"]')?.querySelector("span span")?.textContent,
      );
    }
  });

  it("should_read_a_trend_point_with_its_previous_period_from_the_keyboard", async () => {
    const { screen } = await home();
    const plot = screen.getByRole("group", { name: "Gross volume" });
    await expect.element(plot).toBeVisible();

    plot.element().focus();
    await userEvent.keyboard("{End}");

    const announcer = plot.element().parentElement?.querySelector('[data-slot="chart-announcer"]');
    await expect.poll(() => announcer?.textContent).toMatch(/^Tue, Nov 10, 2026: Gross volume /u);
    expect(announcer?.textContent).toContain("Previous period");
  });

  it.each([
    ["phone", PHONE],
    ["wide", WIDE],
  ])(
    "should_hang_the_ticks_inside_the_tile_below_the_meta_line_on_a_%s",
    async (_name, viewport) => {
      await home(Commerce, viewport);
      await expect
        .poll(() => all('[data-slot="chart"] [data-slot="chart-y-axis"] span').length)
        .toBeGreaterThanOrEqual(6);

      for (const tile of all('[data-slot="tile"]').filter((item) =>
        item.querySelector('[data-slot="chart"]'),
      )) {
        const plot = tile.querySelector<HTMLElement>('[data-slot="chart-plot"]');
        const meta = tile.querySelector('[data-slot="meta-line"]');
        if (plot === null || meta === null) throw new Error("No chart.");
        const edge = contentBox(tile);
        const box = plot.getBoundingClientRect();
        const gap = box.top - meta.getBoundingClientRect().bottom;
        expect(gap).toBeGreaterThanOrEqual(PLOT_GAP_MIN);
        expect(gap).toBeLessThanOrEqual(PLOT_GAP_MAX);
        expect(Math.abs(box.left - edge.left)).toBeLessThanOrEqual(EDGE_SLACK);
        expect(Math.abs(box.right - edge.right)).toBeLessThanOrEqual(EDGE_SLACK);
        for (const tick of plot.querySelectorAll<HTMLElement>('[data-slot="chart-y-axis"] span')) {
          const label = tick.getBoundingClientRect();
          expect(label.right).toBeLessThanOrEqual(edge.right + EDGE_SLACK);
          expect(label.top).toBeGreaterThanOrEqual(box.top - EDGE_SLACK);
          expect(getComputedStyle(tick).fontSize).toBe("12px");
        }
      }
    },
  );

  it.each([
    ["phone", PHONE],
    ["wide", WIDE],
  ])(
    "should_keep_the_period_settings_in_one_compact_control_on_the_title_row_on_a_%s",
    async (_name, viewport) => {
      const { screen } = await home(Commerce, viewport);
      const title = screen.getByRole("heading", { name: "Overview" }).element();
      const header = title.closest("header");
      const controls = all('[data-slot="period-control"]');
      if (header === null) throw new Error("No header.");

      expect(controls).toHaveLength(1);
      const [control] = controls;
      if (control === undefined) throw new Error("No control.");
      expect(control.textContent).toBe("Last 30 days · vs previous");
      const box = control.getBoundingClientRect();
      const row = title.getBoundingClientRect();
      expect(box.height).toBe(CONTROL_PX);
      expect(Math.abs(box.top + box.height / 2 - (row.top + row.height / 2))).toBeLessThanOrEqual(
        EDGE_SLACK,
      );
      expect(Math.abs(box.right - header.getBoundingClientRect().right)).toBeLessThanOrEqual(
        EDGE_SLACK,
      );
      expect(header.getBoundingClientRect().height).toBeLessThanOrEqual(CONTROL_PX);
      expect(header.querySelectorAll("button")).toHaveLength(1);
    },
  );

  it("should_change_period_interval_and_comparison_from_the_control_popover", async () => {
    const { screen } = await home();
    const control = screen.getByRole("button", { name: /^Period:/u });

    await control.click();
    await screen.getByRole("button", { name: "Last 90 days" }).click();
    await expect.element(control).toHaveTextContent("Last 90 days · vs previous");
    await screen.getByRole("button", { name: "Weekly" }).click();
    await expect.element(control).toHaveTextContent("Last 90 days · Weekly · vs previous");
    await screen.getByRole("button", { name: "None" }).click();
    await expect.element(control).toHaveTextContent("Last 90 days · Weekly");
  });

  it("should_give_overview_tiles_in_a_row_equal_heights", async () => {
    await home();
    await expect.poll(() => all('[data-slot="tile"]').length).toBe(3);

    const heights = new Set(
      all('[data-slot="tile"]').map((tile) => Math.round(tile.getBoundingClientRect().height)),
    );
    expect(heights.size).toBe(1);
  });

  it("should_lead_every_attention_row_with_an_icon", async () => {
    await renderShell("/", {
      admin: createTestAdmin([lumen.list("orders", []), lumen.list("customers", [])], {
        ...OVERRIDES,
        resources: {
          ...OVERRIDES.resources,
          orders: {
            ...OVERRIDES.resources.orders,
            views: [
              ...OVERRIDES.resources.orders.views,
              {
                id: "open",
                resource: "orders",
                name: "Open",
                scope: "global" as const,
                query: {
                  filters: [{ field: "status", op: "in" as const, value: ["pending", "paid"] }],
                  sort: [],
                  page: { kind: "offset" as const, page: 1, perPage: 50 },
                },
              },
            ],
          },
        },
      }),
      statuses: STATUSES,
      viewport: WIDE,
      home: TodayOnly,
    });

    await expect.poll(() => all('[data-slot="attention"] li').length).toBe(2);
    expect(
      all('[data-slot="attention"] li a').map((row) =>
        row.firstElementChild?.tagName.toLowerCase(),
      ),
    ).toEqual(["svg", "svg"]);
  });

  it("should_link_attention_rows_to_saved_views_with_their_counts", async () => {
    const { screen } = await home();

    const row = screen.getByRole("link", { name: /^Pending/ }).first();
    await expect.element(row).toHaveAttribute("href", "/orders?f.status.eq=pending");
    await expect
      .poll(() => row.element().querySelector('[data-slot="count-badge"]'))
      .not.toBeNull();
  });

  it("should_say_a_tile_whose_metric_the_backend_cannot_answer_is_not_available", async () => {
    await home(WithUnanswerable);

    await expect
      .poll(() => document.querySelector('[data-slot="widget-unsupported"]')?.textContent)
      .toBe("Not available from this data source");
    const tile = document.querySelector('[data-slot="widget-unsupported"]')?.closest("[data-slot]");
    expect(tile?.parentElement?.textContent).toContain("Catalogue value");
    expect(all('[data-slot="tile"]')).toHaveLength(3);
  });

  it("should_chart_a_metric_from_listed_rows_when_the_tile_reads_rows", async () => {
    const rows = [
      customer(1, { created_at: `${day(1)}T09:00:00` }),
      customer(2, { created_at: `${day(1)}T15:00:00` }),
      customer(3, { created_at: `${day(4)}T11:00:00` }),
      customer(4, { created_at: `${day(45)}T11:00:00` }),
    ];
    const { screen } = await renderShell("/", {
      admin: createTestAdmin([lumen.list("customers", rows), lumen.list("orders", [])], OVERRIDES),
      statuses: STATUSES,
      viewport: WIDE,
      home: SignUps,
    });

    const tile = screen.getByText("Sign-ups").element().closest<HTMLElement>('[data-slot="tile"]');
    await expect.poll(() => tile?.querySelector('[data-slot="big-number"]')?.textContent).toBe("3");
    expect(tile?.textContent).toContain("1 previous period");
  });

  it("should_offer_a_retry_in_place_when_a_tile_fails_to_load", async () => {
    const failing = http.get(`${LUMEN_BASE_URL}/customers/aggregate`, () =>
      HttpResponse.json({ message: "Down" }, { status: 500 }),
    );
    const admin = createTestAdmin(
      [
        failing,
        aggregate("orders", orderBuckets),
        lumen.list("orders", []),
        lumen.list("customers", []),
      ],
      OVERRIDES,
    );
    const { screen } = await renderShell("/", {
      admin,
      statuses: STATUSES,
      viewport: WIDE,
      home: NewCustomers,
    });

    await expect.element(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/endpoint|aggregate/i);
  });
});
