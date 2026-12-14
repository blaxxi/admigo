import { format, subDays } from "date-fns";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import {
  Breakdown,
  Dashboard,
  DashboardRow,
  Funnel,
  KeyNumbers,
  Leaderboard,
  MetricsBand,
  RecordList,
  Workload,
} from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin, customer, order, product } from "../factories";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import "../../src/app/styles/styles.css";

const ISO_DATE = "yyyy-MM-dd";
const DUE_HOUR = 17;
const WIDE = { width: 1440, height: 2200 } as const;
const PAID = 6;
const PENDING = 3;
const SHIPPED = 2;
const REFUNDED = 1;
const STEPS = ["pending", "paid", "shipped"] as const;
const OVERRIDES = {
  resources: {
    orders: { fields: { total: { type: "money" as const }, refunded: { type: "money" as const } } },
    products: { fields: { price: { type: "money" as const } } },
  },
};

function day(daysAgo: number): string {
  return format(subDays(FIXED_NOW, daysAgo), ISO_DATE);
}

const ORDERS = [
  order(1, { status: "pending", placed_on: day(2), customer_id: 1 }),
  order(2, { status: "paid", placed_on: day(0), customer_id: 2, customer: customer(2) }),
  order(3, { status: "shipped", placed_on: day(9), customer_id: 1, refunded: 20 }),
];

function aggregates() {
  return http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) => {
    const groupBy = new URL(request.url).searchParams.get("groupBy");
    if (groupBy === "status") {
      return HttpResponse.json({
        data: [
          { key: "pending", value: PENDING },
          { key: "paid", value: PAID },
          { key: "shipped", value: SHIPPED },
          { key: "refunded", value: REFUNDED },
        ],
      });
    }
    if (groupBy === "customer_id") {
      return HttpResponse.json({
        data: [
          { key: "1", value: 4 },
          { key: "2", value: 2 },
        ],
      });
    }
    return HttpResponse.json({ data: [{ key: day(1), value: 2 }] });
  });
}

function admin() {
  return createTestAdmin(
    [
      aggregates(),
      lumen.list("orders", ORDERS),
      lumen.list("customers", [customer(1), customer(2)]),
      lumen.list("products", [product(1, { price: 90 }), product(2, { price: 40 })]),
      lumen.list("categories", []),
      lumen.record("customers", () => customer(1)),
    ],
    OVERRIDES,
  );
}

function Composed() {
  return (
    <Dashboard title="Custom page">
      <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
        <Funnel resource="orders" field="status" steps={STEPS} label="Order flow" />
        <Breakdown resource="orders" label="Orders by status" />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
        <Leaderboard resource="products" sort="price" label="Priciest products" />
        <Workload resource="orders" by="customer_id" label="Orders by customer" />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
        <RecordList resource="orders" variant="due" time="placed_on" label="Placed lately" />
        <RecordList resource="orders" variant="feed" label="Order feed" />
      </DashboardRow>
      <DashboardRow>
        <MetricsBand resource="orders" />
      </DashboardRow>
      <DashboardRow>
        <KeyNumbers resource="customers" id={1} />
      </DashboardRow>
    </Dashboard>
  );
}

async function page() {
  const shell = await renderShell("/", { admin: admin(), viewport: WIDE, home: Composed });
  await expect
    .element(shell.screen.getByRole("heading", { level: 1, name: "Custom page" }))
    .toBeVisible();
  return shell;
}

function text(slot: string): string {
  return document.querySelector(`[data-slot="${slot}"]`)?.textContent ?? "";
}

beforeEach(() => fixClock());
afterEach(() => freeClock());

describe("building blocks in a page the user composes", () => {
  it("should_show_how_many_orders_reach_each_step_and_how_many_left", async () => {
    const { screen } = await page();

    const flow = screen.getByRole("region", { name: "Order flow" });
    await expect.element(flow.getByText("Left the flow")).toBeVisible();
    expect(text("funnel")).toContain(String(PENDING + PAID + SHIPPED));
    expect(text("funnel")).toContain(String(REFUNDED));
  });

  it("should_rank_records_by_a_field_and_link_each_to_its_page", async () => {
    const { screen } = await page();

    const board = screen.getByRole("region", { name: "Priciest products" });
    await expect.element(board.getByText("$90.00")).toBeVisible();
    await expect
      .element(board.getByRole("link", { name: /Product 1/ }))
      .toHaveAttribute("href", "/products/1");
  });

  it("should_group_by_date_and_list_events_newest_first", async () => {
    const { screen } = await page();

    await expect
      .element(
        screen
          .getByRole("region", { name: "Placed lately" })
          .getByRole("heading", { name: /^Today/ }),
      )
      .toBeVisible();
    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="record-list-feed"] [role="listitem"]').length,
      )
      .toBe(ORDERS.length);
  });

  it("should_draw_workload_bars_per_related_record", async () => {
    const { screen } = await page();

    await expect.element(screen.getByRole("region", { name: "Orders by customer" })).toBeVisible();
    await expect.poll(() => text("workload")).toContain("Customer 1");
    expect(
      [...document.querySelectorAll('[data-slot="workload-bar"]')].every((bar) =>
        bar.hasAttribute("data-chart"),
      ),
    ).toBe(true);
  });

  it("should_place_the_metrics_band_and_key_numbers_outside_their_default_screens", async () => {
    const { screen } = await page();

    await expect.element(screen.getByRole("region", { name: "Orders metrics" })).toBeVisible();
    await expect.element(screen.getByRole("region", { name: /^Numbers for/ })).toBeVisible();
  });

  it.each(["light", "dark"] as const)("should_pass_axe_in_%s", async (scheme) => {
    await commands.emulateColorScheme(scheme);
    await page();
    await expect.poll(() => text("funnel")).toContain("Left the flow");

    expect(await axeViolations()).toEqual([]);
    await commands.emulateColorScheme("light");
  });

  it("should_show_the_time_of_each_arrival_when_the_due_field_is_a_moment", async () => {
    const soon = createTestAdmin(
      [lumen.list("orders", [order(5, { created_at: `${day(0)}T15:45:00` })])],
      OVERRIDES,
    );
    function Arrivals() {
      return (
        <Dashboard title="Arrivals">
          <DashboardRow>
            <RecordList resource="orders" variant="due" time="created_at" label="Due" />
          </DashboardRow>
        </Dashboard>
      );
    }
    await renderShell("/", { admin: soon, viewport: WIDE, home: Arrivals });

    await expect.poll(() => text("due-group")).toMatch(/3:45\sPM/u);
  });

  it("should_show_the_time_of_a_datetime_that_falls_due", async () => {
    const due = new Date();
    due.setHours(DUE_HOUR, 0, 0, 0);
    function Arrivals() {
      return <RecordList resource="trips" variant="due" time="scheduledEnd" label="Arrivals" />;
    }
    await renderShell("/", {
      admin: fleetAdmin({
        trips: [
          {
            id: "t1",
            reference: "TR-1",
            status: "IN_TRANSIT",
            scheduledStart: new Date(due.getTime() - DUE_HOUR * 60_000).toISOString(),
            scheduledEnd: due.toISOString(),
          },
        ],
      }),
      viewport: WIDE,
      home: Arrivals,
    });

    await expect
      .poll(
        () => document.querySelector('[data-slot="due-group"]')?.parentElement?.textContent ?? "",
      )
      .toContain("TR-1");
    expect(document.querySelector('[data-slot="due-group"]')?.parentElement?.textContent).toContain(
      "5:00 PM",
    );
  });
});
