import { format, subDays } from "date-fns";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  Dashboard,
  DashboardRow,
  Funnel,
  Metric,
  MetricsBand,
  useAggregate,
  useMetric,
} from "../../src";
import type { DashboardPeriod } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import "../../src/app/styles/styles.css";

const ISO_DATE = "yyyy-MM-dd";
const WIDE = { width: 1440, height: 1600 } as const;
const PAID = 6;
const PENDING = 3;
const RECENT = 120;
const OVERRIDES = {
  resources: {
    orders: { fields: { total: { type: "money" as const }, refunded: { type: "money" as const } } },
  },
};

function day(daysAgo: number): string {
  return format(subDays(FIXED_NOW, daysAgo), ISO_DATE);
}

function admin(overrides: Parameters<typeof createTestAdmin>[1] = OVERRIDES) {
  return createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) => {
        const groupBy = new URL(request.url).searchParams.get("groupBy");
        if (groupBy === "status") {
          return HttpResponse.json({
            data: [
              { key: "pending", value: PENDING },
              { key: "paid", value: PAID },
            ],
          });
        }
        return HttpResponse.json({ data: [{ key: day(1), value: RECENT }] });
      }),
      lumen.list("orders", [order(1)]),
      lumen.list("customers", []),
    ],
    overrides,
  );
}

function PaidShare() {
  const groups = useAggregate("orders", { metric: { fn: "count" }, groupBy: { field: "status" } });
  const paid = groups.buckets.find((bucket) => bucket.key === "paid")?.value ?? 0;
  const total = groups.buckets.reduce((sum, bucket) => sum + bucket.value, 0);
  return (
    <output data-testid="paid-share">{groups.status === "ready" ? `${paid}/${total}` : ""}</output>
  );
}

function Headless() {
  const revenue = useMetric({ resource: "orders", metric: "sum:total" });
  return (
    <output data-testid="headless">
      {revenue.status === "ready" ? revenue.format.value(revenue.series?.current ?? 0) : ""}
    </output>
  );
}

function Custom() {
  const [period, setPeriod] = useState<DashboardPeriod>({ preset: "7d", compare: "previous" });
  return (
    <Dashboard title="Tuned" value={period} onPeriodChange={setPeriod} className="tuned">
      <DashboardRow title="Numbers" columns={3} period>
        <Metric
          resource="orders"
          metric="sum:total"
          label="Revenue in cents"
          format={(value) => `${String(Math.round(value * 100))}¢`}
          className="revenue"
          actions={<button type="button">Export</button>}
        />
        <Funnel
          resource="orders"
          field="status"
          steps={["shipped"]}
          label="Shipped only"
          empty={<p>No shipments yet</p>}
        />
        <PaidShare />
      </DashboardRow>
      <DashboardRow>
        <MetricsBand
          resource="orders"
          className="band"
          metrics={[
            { kind: "breakdown", field: "status" },
            { kind: "custom", label: "Hand-made", render: () => <Headless /> },
          ]}
        />
      </DashboardRow>
      <output data-testid="period">
        {period.preset === "custom" ? period.from : period.preset}
      </output>
    </Dashboard>
  );
}

async function page() {
  return renderShell("/", { admin: admin(), viewport: WIDE, home: Custom });
}

beforeEach(() => fixClock());
afterEach(() => freeClock());

const MINOR = {
  resources: {
    orders: {
      fields: {
        total: { type: "money" as const, money: { scale: "minor" as const, currency: "EUR" } },
      },
    },
  },
};

describe("money metrics over a field kept in minor units", () => {
  it("should_show_the_sum_in_major_units_of_the_fields_currency", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(MINOR),
      viewport: WIDE,
      home: Headless,
    });

    await expect.element(screen.getByTestId("headless")).toHaveTextContent("€1.20");
  });
});

describe("tuning building blocks from user code", () => {
  it("should_format_values_and_add_actions_and_classes_where_the_user_asks", async () => {
    const { screen } = await page();

    await expect.element(screen.getByText(`${String(RECENT * 100)}¢`).first()).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Export" })).toBeVisible();
    expect(document.querySelector(".revenue")?.getAttribute("data-slot")).toBe("tile");
    expect(document.querySelector(".tuned")?.getAttribute("data-slot")).toBe("dashboard");
    expect(document.querySelector(".band")?.getAttribute("data-slot")).toBe("metrics-band");
  });

  it("should_show_the_users_empty_state_instead_of_the_default_one", async () => {
    const { screen } = await page();

    await expect.element(screen.getByText("No shipments yet")).toBeVisible();
  });

  it("should_feed_custom_markup_from_the_headless_hooks_and_a_custom_band_tile", async () => {
    const { screen } = await page();

    await expect.element(screen.getByTestId("paid-share")).toHaveTextContent(`${String(PAID)}/9`);
    await expect.element(screen.getByText("Hand-made")).toBeVisible();
    await expect.element(screen.getByTestId("headless")).toHaveTextContent("$120.00");
  });

  it("should_hand_period_changes_to_the_owner_of_a_controlled_dashboard", async () => {
    const { screen } = await page();
    const control = screen.getByRole("button", { name: /^Period:/u });
    await expect.element(control).toHaveTextContent("Last 7 days · vs previous");

    await control.click();
    await screen.getByRole("button", { name: "Last 90 days" }).click();

    await expect.element(screen.getByTestId("period")).toHaveTextContent("90d");
    await expect.element(control).toHaveTextContent("Last 90 days · vs previous");
  });
});
