import { format, subDays } from "date-fns";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import axe from "axe-core";
import { axeViolations } from "../axe";
import { createTestAdmin, hourlyAggregates, order, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const ISO_DATE = "yyyy-MM-dd";
const ORDER_COUNT = 3;
const PAID = 2;
const PENDING = 1;
const RECENT_TOTAL = 500;
const EARLIER_TOTAL = 250;
const MONEY = { total: { type: "money" as const }, refunded: { type: "money" as const } };
const OVERRIDES = {
  resources: {
    orders: { fields: MONEY },
    products: { fields: { price: { type: "money" as const } } },
  },
};
const CONTROL_MIN_PX = 28;
const LONG_LIST = 60;
const SMALL_PRICES = [0.001, 0.002, 0.003, 0.005, 0.004];
const PENDING_FILTER = { field: "status", op: "eq" as const, value: "pending" };
const STATUSES = {
  "orders.status": {
    pending: { glyph: "dashed" as const, hue: "amber" as const },
    paid: { glyph: "half" as const, hue: "blue" as const },
  },
};

function day(daysAgo: number): string {
  return format(subDays(FIXED_NOW, daysAgo), ISO_DATE);
}

interface Traffic {
  readonly urls: string[];
}

function orderAggregates(traffic: Traffic) {
  return http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) => {
    traffic.urls.push(request.url);
    const params = new URL(request.url).searchParams;
    const metric = params.get("metric");
    const groupBy = params.get("groupBy");
    if (groupBy === "status") {
      return HttpResponse.json({
        data: [
          { key: "paid", value: PAID },
          { key: "pending", value: PENDING },
        ],
      });
    }
    if (metric === "sum:total") {
      return HttpResponse.json({
        data: [
          { key: day(2), value: RECENT_TOTAL },
          { key: day(40), value: EARLIER_TOTAL },
        ],
      });
    }
    return HttpResponse.json({ data: [{ key: day(1), value: ORDER_COUNT }] });
  });
}

function orderList(traffic: Traffic) {
  return http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
    traffic.urls.push(request.url);
    const status = new URL(request.url).searchParams.get("filter[status]");
    const all = [
      order(1, { status: "paid", total: 100 }),
      order(2, { status: "paid", total: 200 }),
      order(3, { status: "pending", total: 300 }),
    ];
    const data = status === null ? all : all.filter((item) => item.status === status);
    return HttpResponse.json({ data, meta: { total: data.length } });
  });
}

function setup(traffic: Traffic, first: readonly RequestHandler[] = []) {
  return createTestAdmin(
    [
      ...first,
      orderAggregates(traffic),
      orderList(traffic),
      lumen.list("products", [product(1, { price: 10 }), product(2, { price: 30 })]),
      http.get(`${LUMEN_BASE_URL}/products/aggregate`, () =>
        HttpResponse.json({ data: [{ key: "active", value: 2 }] }),
      ),
      lumen.list("customers", []),
      lumen.list("categories", []),
    ],
    OVERRIDES,
  );
}

function aggregateCalls(traffic: Traffic): readonly URL[] {
  return traffic.urls
    .map((url) => new URL(url))
    .filter((url) => url.pathname.endsWith("/aggregate"));
}

function cutCaptions(): readonly string[] {
  return [...band().querySelectorAll<HTMLElement>('[data-slot="metrics-tile"] *')]
    .filter((element) => element.scrollWidth > element.clientWidth + 1)
    .filter((element) => getComputedStyle(element).textOverflow === "ellipsis")
    .map((element) => element.textContent);
}

function band(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="metrics-band"]');
  if (element === null) throw new Error("No metrics band.");
  return element;
}

afterEach(() => {
  localStorage.clear();
});

beforeEach(() => fixClock());
afterEach(() => freeClock());

describe("metrics band", () => {
  it("should_show_count_status_and_revenue_for_the_listed_orders", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });

    const region = screen.getByRole("region", { name: "Orders metrics" });
    await expect.element(region.getByText("By status")).toBeVisible();
    await expect.element(region.getByText("Total, 30 days")).toBeVisible();
    await expect.poll(() => band().textContent).toContain("$500");
    expect(band().textContent).toContain(String(ORDER_COUNT));
    expect(band().textContent).toMatch(/\+100%/);
  });

  it("should_leave_out_an_empty_breakdown_when_nothing_matches", async () => {
    const empty = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
      HttpResponse.json({ data: [] }),
    );
    const admin = createTestAdmin(
      [empty, lumen.list("orders", []), lumen.list("customers", [])],
      OVERRIDES,
    );
    const { screen } = await renderShell("/orders", { admin, statuses: STATUSES });

    const region = screen.getByRole("region", { name: "Orders metrics" });
    await expect.element(region.getByText("Total, 30 days")).toBeVisible();
    await expect.poll(() => region.getByText("By status").query()).toBeNull();
  });

  it("should_build_daily_tiles_from_hours_in_the_business_time_zone", async () => {
    const timed = createTestAdmin(
      [orderList({ urls: [] }), lumen.list("customers", []), lumen.list("categories", [])],
      {
        resources: {
          orders: {
            fields: {
              ...MONEY,
              placed_on: { type: "datetime" as const },
              created_at: {
                filterOps: ["gte" as const, "lt" as const],
                filterParams: { gte: "filter[created_at][gte]", lt: "filter[created_at][lt]" },
              },
            },
          },
        },
      },
    );
    const { admin, buckets } = hourlyAggregates(timed);
    await renderShell("/orders", { admin, statuses: STATUSES, format: { timeZone: "Asia/Tokyo" } });

    await expect.poll(buckets).toContain("hour");
    expect(buckets()).not.toContain("day");
  });

  it("should_keep_to_one_request_per_tile_on_first_paint", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });

    await expect
      .element(screen.getByRole("region", { name: "Orders metrics" }).getByText("By status"))
      .toBeVisible();
    await expect.poll(() => band().textContent).toContain("$500");

    const tiles = band().querySelectorAll('[data-slot="metrics-tile"]').length;
    const banded = aggregateCalls(traffic).filter((url) => url.searchParams.has("groupBy"));
    expect(banded.length).toBeLessThanOrEqual(tiles);
  });

  it("should_show_a_huge_segment_count_compact_with_the_exact_value_in_its_tooltip_and_name", async () => {
    const HUGE = 541_232_286_615_744;
    const EXACT = "541,232,286,615,744";
    const huge = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) =>
      new URL(request.url).searchParams.get("groupBy") === "status"
        ? HttpResponse.json({ data: [{ key: "paid", value: HUGE }] })
        : undefined,
    );
    const { screen } = await renderShell("/orders", {
      admin: setup({ urls: [] }, [huge]),
      statuses: STATUSES,
    });

    const segment = screen.getByRole("button", { name: new RegExp(`^Paid\\s*${EXACT}`) });
    await expect.element(segment).toBeVisible();
    const count = segment
      .element()
      .querySelector<HTMLElement>('[data-slot="metrics-segment-count"]');
    expect(count?.title).toBe(EXACT);
    expect(count?.querySelector('[aria-hidden="true"]')?.textContent).toBe("541.2T");
  });

  it("should_filter_the_list_and_every_tile_when_a_status_segment_is_clicked", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen, router } = await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
    });
    const segment = screen.getByRole("button", { name: /^Pending\s*1\s*Show only these$/ });
    await expect.element(segment).toBeVisible();
    traffic.urls.length = 0;

    await segment.click();

    await expect.poll(() => JSON.stringify(router.state.location.search)).toContain("pending");
    await expect
      .poll(() =>
        aggregateCalls(traffic).every(
          (url) => url.searchParams.get("filter[status]") === "pending",
        ),
      )
      .toBe(true);
    expect(aggregateCalls(traffic).length).toBeGreaterThan(0);
  });

  it("should_mark_a_value_tile_with_the_function_it_applies", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });

    await expect
      .element(screen.getByRole("region", { name: "Orders metrics" }).getByText("Total, 30 days"))
      .toBeVisible();
    const total = [...band().querySelectorAll('[data-slot="metrics-tile"]')].find((tile) =>
      tile.textContent.includes("Total, 30 days"),
    );
    expect(total?.getAttribute("data-fn")).toBe("sum");
  });

  it("should_measure_this_page_honestly_when_the_backend_cannot_average", async () => {
    const traffic: Traffic = { urls: [] };
    const many = Array.from({ length: LONG_LIST }, (_, index) =>
      product(index + 1, { price: index + 1 }),
    );
    const { screen } = await renderShell("/products", {
      admin: setup(traffic, [lumen.list("products", many)]),
    });

    const region = screen.getByRole("region", { name: "Products metrics" });
    await expect.element(region.getByText("Average price")).toBeVisible();
    await expect.element(region.getByText("This page")).toBeVisible();
    await expect.poll(() => band().textContent).toContain("$25.50");
    const tile = [...band().querySelectorAll('[data-slot="metrics-tile"]')].find((item) =>
      item.textContent.includes("Average price"),
    );
    expect(tile?.textContent).not.toContain("All matching");
    expect(tile?.textContent).toMatch(/From the \d+ shown/);
  });

  it("should_average_a_whole_list_without_a_this_page_mark_and_with_cents_that_matter", async () => {
    const traffic: Traffic = { urls: [] };
    const cheap = SMALL_PRICES.map((price, index) => product(index + 1, { price }));
    const { screen } = await renderShell("/products", {
      admin: setup(traffic, [lumen.list("products", cheap)]),
    });

    const region = screen.getByRole("region", { name: "Products metrics" });
    await expect.element(region.getByText("Average price")).toBeVisible();
    await expect.poll(() => band().textContent).toContain("$0.003");
    expect(band().textContent).not.toContain("This page");
    expect(band().textContent).not.toContain("$0.00 ");
  });

  it("should_leave_out_an_average_over_a_list_of_two", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/products", { admin: setup(traffic) });

    const region = screen.getByRole("region", { name: "Products metrics" });
    await expect.element(region.getByText("Products", { exact: true })).toBeVisible();
    await expect.poll(() => band().textContent).toContain("All matching");
    expect(band().textContent).not.toContain("Average price");
    expect(band().textContent).not.toContain("This page");
  });

  it("should_offer_a_failed_tile_retry_at_control_height", async () => {
    const traffic: Traffic = { urls: [] };
    const failing = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) =>
      new URL(request.url).searchParams.get("metric") === "sum:total"
        ? HttpResponse.json({ message: "Failed" }, { status: 500 })
        : undefined,
    );
    const { screen } = await renderShell("/orders", { admin: setup(traffic, [failing]) });

    const retry = screen.getByRole("region", { name: "Orders metrics" }).getByRole("button", {
      name: "Retry",
    });
    await expect.element(retry).toBeVisible();
    expect(retry.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(CONTROL_MIN_PX);
  });

  it("should_leave_the_error_to_the_list_when_the_list_itself_cannot_load", async () => {
    const down = http.get(`${LUMEN_BASE_URL}/orders*`, () =>
      HttpResponse.json({ message: "Failed" }, { status: 500 }),
    );
    const { screen } = await renderShell("/orders", {
      admin: setup({ urls: [] }, [down]),
    });

    await expect.element(screen.getByText("Couldn’t load orders")).toBeVisible();
    await expect.poll(() => document.querySelector('[data-slot="metrics-band"]')).toBeNull();
    expect(screen.getByRole("button", { name: /retry|try again/i }).elements()).toHaveLength(1);
  });

  it("should_start_every_tile_label_on_one_line_without_a_column_for_the_toggle", async () => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });
    await expect.poll(() => band().textContent).toContain("$500");

    const tops = [...band().querySelectorAll('[data-slot="metrics-tile"]')].map((tile) =>
      Math.round(tile.firstElementChild?.getBoundingClientRect().top ?? 0),
    );
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
    const toggle = band().querySelector('button[aria-label="Hide metrics"]');
    expect(toggle?.parentElement?.className).not.toContain("border-s");
  });

  it("should_line_up_a_linked_value_with_the_values_beside_it", async () => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
      metrics: {
        orders: [
          { kind: "count" },
          { kind: "filter", label: "Pending", filters: [PENDING_FILTER] },
        ],
      },
    });
    const linked = () => band().querySelector('[data-slot="metrics-tile"] button data');
    await expect.poll(() => linked()).not.toBeNull();

    const tops = [...band().querySelectorAll('[data-slot="metrics-tile"] data.text-xl')].map(
      (value) => Math.round(value.getBoundingClientRect().top),
    );
    expect(tops).toHaveLength(2);
    expect(Math.abs((tops[0] ?? 0) - (tops[1] ?? 0))).toBeLessThanOrEqual(1);
    const button = linked()?.closest("button")?.getBoundingClientRect();
    expect(button?.height).toBeGreaterThanOrEqual(CONTROL_MIN_PX);
  });

  it("should_name_a_filter_tile_button_by_its_label_and_count_and_describe_it_by_its_hint", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
      metrics: { orders: [{ kind: "filter", label: "Pending", filters: [PENDING_FILTER] }] },
    });

    const button = screen.getByRole("button", { name: `Pending ${PENDING}` });
    await expect.element(button).toBeVisible();
    await expect.element(button).toHaveAccessibleDescription("Show these orders");
  });

  it("should_leave_out_a_sparkline_that_has_a_single_day_of_activity", async () => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });
    await expect.poll(() => band().textContent).toContain("in the last 30 days");

    expect(band().querySelector('[data-slot="metrics-spark"]')).toBeNull();
  });

  it("should_remember_a_collapsed_band_per_resource", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });
    await screen.getByRole("button", { name: "Hide metrics" }).click();

    await expect.element(screen.getByRole("button", { name: "Show metrics" })).toBeVisible();

    expect(band().dataset["collapsed"]).toBe("true");
    expect(localStorage.getItem("admigo:metrics:orders")).toContain("true");
  });

  it("should_scroll_tiles_sideways_on_a_phone", async () => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
      viewport: { width: 390, height: 800 },
    });
    await expect.poll(() => band().textContent).toContain("$500");

    const scroller = band().firstElementChild;
    expect(scroller instanceof HTMLElement && scroller.scrollWidth > scroller.clientWidth).toBe(
      true,
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  });

  it("should_mark_the_tile_strip_as_scrolling_sideways_and_the_breakdown_bar_as_a_chart", async () => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
      viewport: { width: 390, height: 800 },
    });
    await expect.poll(() => band().querySelector('[data-slot="metrics-segments"]')).not.toBeNull();

    expect(band().firstElementChild?.getAttribute("data-scroll")).toBe("sideways");
    expect(band().querySelector('[data-slot="metrics-segments"]')?.hasAttribute("data-chart")).toBe(
      true,
    );
  });

  it("should_end_the_scrolling_tiles_before_the_collapse_toggle_on_a_phone", async () => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
      viewport: { width: 390, height: 800 },
    });
    await expect.poll(() => band().textContent).toContain("$500");

    const scroller = band().firstElementChild?.getBoundingClientRect();
    const toggle = band()
      .querySelector('button[aria-label="Hide metrics"]')
      ?.getBoundingClientRect();
    expect(scroller?.right ?? 0).toBeLessThanOrEqual((toggle?.left ?? 0) + 0.5);
  });

  it.each([1100, 390])("should_show_whole_captions_when_the_band_is_%ipx_wide", async (width) => {
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", {
      admin: setup(traffic),
      statuses: STATUSES,
      viewport: { width, height: 800 },
    });
    await expect.poll(() => band().textContent).toContain("$500");

    expect(cutCaptions()).toEqual([]);
  });

  it.each(["light", "dark"] as const)("should_pass_axe_in_%s", async (scheme) => {
    await commands.emulateColorScheme(scheme);
    const traffic: Traffic = { urls: [] };
    await renderShell("/orders", { admin: setup(traffic), statuses: STATUSES });
    await expect.poll(() => band().textContent).toContain("$500");

    expect(await axeViolations()).toEqual([]);
    await commands.emulateColorScheme("light");
  });
});

describe("metrics band beside a preview", () => {
  it("should_step_aside_while_a_preview_narrows_the_list", async () => {
    const traffic: Traffic = { urls: [] };
    const { screen } = await renderShell("/orders?peek=1", {
      admin: createTestAdmin(
        [
          orderAggregates(traffic),
          orderList(traffic),
          lumen.record("orders", () => order(1, { status: "paid", total: 100 })),
          lumen.list("products", []),
          lumen.list("customers", []),
          lumen.list("categories", []),
        ],
        OVERRIDES,
      ),
      statuses: STATUSES,
    });

    await expect.element(screen.getByRole("dialog", { name: "Record preview" })).toBeVisible();
    expect(document.querySelector('[data-slot="metrics-band"]')).toBeNull();
  });
});

describe("metrics band over a whole list", () => {
  function whole() {
    return createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
          const data = [
            order(1, { status: "paid" }),
            order(2, { status: "paid" }),
            order(3, { status: "pending" }),
          ];
          const asked = [...new URL(request.url).searchParams.keys()].some((key) =>
            key.startsWith("filter"),
          );
          return HttpResponse.json({ data, meta: { total: asked ? 0 : data.length } });
        }),
        lumen.list("customers", []),
      ],
      {
        resources: {
          orders: {
            fields: {
              ...MONEY,
              settled: {
                type: "boolean",
                label: "Settled",
                readOnly: true,
                derive: {
                  cases: [{ when: { field: "status", op: "eq", value: "paid" }, value: "true" }],
                },
              },
            },
            listing: { paginated: false },
          },
        },
      },
    );
  }

  it("should_count_filter_tiles_over_the_loaded_rows_and_word_a_clear_one", async () => {
    await renderShell("/orders", {
      admin: whole(),
      statuses: STATUSES,
      metrics: {
        orders: [
          { kind: "count", label: "Orders" },
          { kind: "filter", label: "Pending", filters: [PENDING_FILTER] },
          {
            kind: "filter",
            label: "Settled",
            filters: [{ field: "settled", op: "eq", value: "true" }],
          },
          {
            kind: "filter",
            label: "Refunded",
            zero: "None refunded",
            filters: [{ field: "status", op: "eq", value: "refunded" }],
          },
        ],
      },
    });

    await expect.poll(() => band().textContent).toContain("None refunded");
    const values = [...band().querySelectorAll('[data-slot="metrics-tile"]')].map(
      (tile) => tile.textContent,
    );
    expect(values.find((text) => text.startsWith("Pending"))).toMatch(/^Pending1/u);
    expect(values.find((text) => text.startsWith("Settled"))).toMatch(/^Settled2/u);
  });

  it("should_sum_a_list_up_on_one_line_with_clear_filters_worded_and_empty_ones_left_out", async () => {
    const { screen } = await renderShell("/orders", {
      admin: whole(),
      statuses: STATUSES,
      lists: { orders: { metricsLayout: "line" } },
      metrics: {
        orders: [
          { kind: "count", label: "Orders" },
          { kind: "filter", label: "Pending", filters: [PENDING_FILTER] },
          {
            kind: "filter",
            label: "Canceled",
            filters: [{ field: "status", op: "eq", value: "canceled" }],
          },
          {
            kind: "filter",
            label: "Refunded",
            zero: "None refunded",
            filters: [{ field: "status", op: "eq", value: "refunded" }],
          },
        ],
      },
    });

    await expect.poll(() => band().textContent).toContain("None refunded");
    expect(band().dataset["collapsed"]).toBe("true");
    await expect.element(screen.getByRole("button", { name: "Show metrics" })).toBeVisible();
    const chips = [...band().querySelectorAll('[data-slot="metrics-chip"]')].map(
      (chip) => chip.textContent,
    );
    expect(chips).toEqual(["Orders3", "Pending1", "None refunded"]);
  });

  it("should_word_line_items_by_their_templates_and_show_toned_counts_as_badges", async () => {
    await renderShell("/orders", {
      admin: whole(),
      statuses: STATUSES,
      lists: { orders: { metricsLayout: "line" } },
      metrics: {
        orders: [
          {
            kind: "count",
            label: "Orders",
            line: { one: "{count} order", other: "{count} orders" },
          },
          {
            kind: "filter",
            label: "Pending",
            line: "{count} pending",
            tone: "warning",
            filters: [PENDING_FILTER],
          },
          {
            kind: "filter",
            label: "Refunded",
            line: "{count} refunded",
            tone: "error",
            zero: "None refunded",
            filters: [{ field: "status", op: "eq", value: "refunded" }],
          },
        ],
      },
    });

    await expect.poll(() => band().textContent).toContain("None refunded");
    const chips = [...band().querySelectorAll<HTMLElement>('[data-slot="metrics-chip"]')];
    expect(chips.map((chip) => chip.textContent)).toEqual([
      `${String(ORDER_COUNT)} orders`,
      `${String(PENDING)} pending`,
      "None refunded",
    ]);
    const badge = chips[1]?.querySelector<HTMLElement>('[data-slot="status-tag"]');
    expect(badge?.dataset["hue"]).toBe("amber");
    expect(chips[0]?.querySelector('[data-slot="status-tag"]')).toBeNull();
    expect(chips[2]?.querySelector('[data-slot="status-tag"]')).toBeNull();
  });

  it.each([
    ["line", { orders: { metricsLayout: "line" as const } }, "metrics-chip"],
    ["tiles", {}, "metrics-tile"],
  ])("should_show_a_toned_zero_copy_as_a_badge_in_the_%s_layout", async (_name, lists, slot) => {
    await renderShell("/orders", {
      admin: whole(),
      statuses: STATUSES,
      lists,
      metrics: {
        orders: [
          { kind: "count", label: "Orders" },
          {
            kind: "filter",
            label: "Refunded",
            zero: { text: "None refunded", tone: "success" },
            filters: [{ field: "status", op: "eq", value: "refunded" }],
          },
        ],
      },
    });

    await expect.poll(() => band().textContent).toContain("None refunded");
    const item = [...band().querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)].find(
      (candidate) => candidate.textContent.includes("None refunded"),
    );
    const badge = item?.querySelector<HTMLElement>('[data-slot="status-tag"]');
    expect(badge?.textContent).toBe("None refunded");
    expect(badge?.dataset["hue"]).toBe("green");
  });

  it.each([
    ["holds", "paid", true],
    ["fails", "shipped", false],
  ])(
    "should_show_the_zero_copy_only_when_its_rule_over_the_loaded_rows_%s",
    async (_name, status, shown) => {
      await renderShell("/orders", {
        admin: whole(),
        statuses: STATUSES,
        lists: { orders: { metricsLayout: "line" } },
        metrics: {
          orders: [
            { kind: "count", label: "Orders" },
            {
              kind: "filter",
              label: "Refunded",
              zero: {
                text: "None refunded",
                when: {
                  field: "$rows",
                  op: "some",
                  where: { field: "status", op: "eq", value: status },
                },
              },
              filters: [{ field: "status", op: "eq", value: "refunded" }],
            },
          ],
        },
      });

      await expect.poll(() => band().textContent).toContain("Orders");
      await settled();
      if (shown) await expect.poll(() => band().textContent).toContain("None refunded");
      else expect(band().textContent).not.toContain("None refunded");
    },
  );
});

describe("metrics band tiles counted over the loaded rows", () => {
  const DAMAGED = { reason: "Damaged", amount: 5 };
  const LATE = { reason: "Late", amount: 3 };

  function refundsAdmin() {
    return createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders`, () => {
          const data = [
            order(1, { status: "paid", refunds: [DAMAGED, LATE] }),
            order(2, { status: "paid", refunds: [LATE] }),
            order(3, { status: "pending", refunds: [DAMAGED] }),
          ];
          return HttpResponse.json({ data, meta: { total: data.length } });
        }),
        lumen.list("customers", []),
      ],
      { resources: { orders: { fields: MONEY, listing: { paginated: false } } } },
    );
  }

  function refundOf(reason: string, status: string) {
    return {
      field: "refunds",
      op: "some" as const,
      where: {
        all: [
          { field: "reason", op: "eq" as const, value: reason },
          { field: "$parent.status", op: "eq" as const, value: status },
        ],
      },
    };
  }

  function tileText(label: string): string | undefined {
    return [...band().querySelectorAll('[data-slot="metrics-tile"]')]
      .map((tile) => tile.textContent)
      .find((text) => text.startsWith(label));
  }

  it("should_count_the_rows_a_rule_holds_for_once_per_enum_value_with_a_hint_of_named_counts", async () => {
    const { screen, router } = await renderShell("/orders", {
      admin: refundsAdmin(),
      statuses: STATUSES,
      metrics: {
        orders: [
          {
            kind: "filter",
            each: "status",
            label: "{label}",
            filters: [{ field: "status", op: "eq", value: "{value}" }],
            where: refundOf("Damaged", "{value}"),
            hint: "{late} late · {count} damaged",
            counts: { late: refundOf("Late", "{value}") },
          },
        ],
      },
    });

    await expect.poll(() => tileText("Paid")).toBe("Paid12 late · 1 damaged");
    expect(tileText("Pending")).toBe("Pending10 late · 1 damaged");
    expect(tileText("Shipped")).toBe("Shipped00 late · 0 damaged");

    const paid = [...band().querySelectorAll<HTMLElement>('[data-slot="metrics-tile"]')].find(
      (tile) => tile.textContent.startsWith("Paid"),
    );
    await expect.element(screen.getByRole("region", { name: "Orders metrics" })).toBeVisible();
    paid?.querySelector("button")?.click();

    await expect.poll(() => JSON.stringify(router.state.location.search)).toContain("paid");
  });

  const TILE_MIN_PX = 176;
  const MANY = [
    { kind: "count" as const, label: "Orders" },
    ...["Small", "Medium", "Large", "Express", "Gift"].map((label) => ({
      kind: "filter" as const,
      label: `${label} orders waiting`,
      filters: [PENDING_FILTER],
    })),
    {
      kind: "filter" as const,
      each: "status",
      label: "{label}",
      filters: [{ field: "status", op: "eq" as const, value: "{value}" }],
      where: refundOf("Damaged", "{value}"),
      hint: "{late} late · {count} damaged",
      counts: { late: refundOf("Late", "{value}") },
    },
  ];

  function overlaps(items: readonly Element[]): boolean {
    const boxes = items.map((item) => item.getBoundingClientRect());
    return boxes.some((box, index) => {
      const next = boxes[index + 1];
      return next !== undefined && box.right > next.left + 1;
    });
  }

  it.each([
    ["desktop", { width: 1440, height: 900 }],
    ["phone", { width: 390, height: 800 }],
  ])(
    "should_keep_many_tiles_at_their_width_and_scroll_them_with_a_fade_on_%s",
    async (_name, viewport) => {
      await renderShell("/orders", {
        admin: refundsAdmin(),
        statuses: STATUSES,
        viewport,
        metrics: { orders: MANY },
      });

      await expect.poll(() => tileText("Paid")).toBe("Paid12 late · 1 damaged");
      const tiles = [...band().querySelectorAll<HTMLElement>('[data-slot="metrics-tile"]')];
      expect(tiles).toHaveLength(MANY.length - 1 + 5);
      for (const tile of tiles) {
        expect(tile.getBoundingClientRect().width).toBeGreaterThanOrEqual(TILE_MIN_PX);
        expect(tile.scrollWidth).toBeLessThanOrEqual(tile.clientWidth + 1);
      }
      expect(overlaps(tiles)).toBe(false);
      const strip = band().querySelector<HTMLElement>('[data-scroll="sideways"]');
      await expect.poll(() => strip?.dataset["overflowEnd"]).toBe("");
      expect(strip?.dataset["overflowStart"]).toBeUndefined();

      strip?.scrollTo({ left: strip.scrollWidth });
      await expect.poll(() => strip?.dataset["overflowEnd"]).toBeUndefined();
      expect(strip?.dataset["overflowStart"]).toBe("");
    },
  );

  it("should_keep_the_items_of_a_long_summary_line_apart_and_scroll_them_on_a_phone", async () => {
    await renderShell("/orders", {
      admin: refundsAdmin(),
      statuses: STATUSES,
      viewport: { width: 390, height: 800 },
      lists: { orders: { metricsLayout: "line" } },
      metrics: { orders: MANY },
    });

    await expect.poll(() => band().textContent).toContain("Paid");
    const chips = [...band().querySelectorAll('[data-slot="metrics-chip"]')];
    expect(overlaps(chips)).toBe(false);
    const strip = band().querySelector<HTMLElement>('[data-scroll="sideways"]');
    await expect.poll(() => strip?.dataset["overflowEnd"]).toBe("");
  });

  const STATIC_TILES = Array.from({ length: 8 }, (_, index) => ({
    kind: "count" as const,
    label: `Static tile ${String(index + 1)}`,
  }));

  async function scrollRuleViolations(): Promise<number> {
    const result = await axe.run(band(), { runOnly: ["scrollable-region-focusable"] });
    return result.violations.length;
  }

  it("should_let_the_keyboard_scroll_an_overflowing_strip_that_holds_nothing_focusable", async () => {
    await renderShell("/orders", {
      admin: refundsAdmin(),
      statuses: STATUSES,
      viewport: { width: 1440, height: 900 },
      metrics: { orders: STATIC_TILES },
    });
    const strip = () => band().querySelector<HTMLElement>('[data-scroll="sideways"]');

    await expect.poll(() => strip()?.dataset["overflowEnd"]).toBe("");
    await expect.poll(() => strip()?.tabIndex).toBe(0);
    expect(strip()?.getAttribute("role")).toBe("group");
    expect(strip()?.getAttribute("aria-label")).toBe("Orders metrics");
    expect(await scrollRuleViolations()).toBe(0);
  });

  it("should_keep_a_strip_that_fits_out_of_the_tab_order", async () => {
    await renderShell("/orders", {
      admin: refundsAdmin(),
      statuses: STATUSES,
      viewport: { width: 1440, height: 900 },
      metrics: { orders: STATIC_TILES.slice(0, 2) },
    });
    await expect.poll(() => band().textContent).toContain("Static tile 2");
    const strip = band().querySelector<HTMLElement>('[data-scroll="sideways"]');

    expect(strip?.hasAttribute("tabindex")).toBe(false);
    expect(strip?.hasAttribute("role")).toBe(false);
  });
});
