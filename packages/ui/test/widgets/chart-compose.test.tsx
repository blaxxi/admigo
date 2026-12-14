import { format, subDays } from "date-fns";
import { http, HttpResponse } from "msw";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Chart, Dashboard, DashboardRow, Sparkline } from "../../src";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ISO_DATE = "yyyy-MM-dd";
const WIDE = { width: 1280, height: 900 } as const;
const OVERRIDES = {
  resources: { orders: { fields: { total: { type: "money" as const } } } },
};

interface Revenue {
  readonly date: string;
  readonly revenue: number;
}

interface Trend {
  readonly trend: readonly { readonly date: string; readonly questions: number }[];
}

function day(daysAgo: number): string {
  return format(subDays(FIXED_NOW, daysAgo), ISO_DATE);
}

function fetchStats(): Promise<Trend> {
  return Promise.resolve({
    trend: [
      { date: day(2), questions: 3 },
      { date: day(1), questions: 5 },
      { date: day(0), questions: 1 },
    ],
  });
}

function useStats(): { readonly data: Trend | undefined; readonly failed: boolean } {
  const [data, setData] = useState<Trend | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetchStats().then(setData, () => setFailed(true));
  }, []);
  return { data, failed };
}

function QuestionsHome(): ReactElement {
  const stats = useStats();
  return (
    <Dashboard title="Rules">
      <DashboardRow title="Questions per day" columns={1}>
        <Chart
          kind="bar"
          label="Questions per day"
          data={stats.data?.trend}
          status={stats.failed ? "error" : "ready"}
          x="date"
          series={[{ key: "questions", label: "Questions" }]}
        />
      </DashboardRow>
      <DashboardRow title="Revenue" columns={2} period>
        <Chart resource="orders" metric="sum:total" label="Gross volume" />
        <Sparkline resource="orders" label="Orders" />
      </DashboardRow>
    </Dashboard>
  );
}

function admin() {
  return createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/orders/aggregate`, ({ request }) => {
        const metric = new URL(request.url).searchParams.get("metric") ?? "count";
        const scale = metric === "count" ? 1 : 100;
        return HttpResponse.json({
          data: [
            { key: day(1), value: 2 * scale },
            { key: day(31), value: 1 * scale },
          ],
        });
      }),
      lumen.list("orders", []),
    ],
    OVERRIDES,
  );
}

function hover(plot: Element, fraction: number): void {
  const surface = plot.querySelector("svg g rect");
  if (surface === null) throw new Error("No surface.");
  const box = surface.getBoundingClientRect();
  surface.dispatchEvent(
    new MouseEvent("mousemove", {
      bubbles: true,
      clientX: box.left + box.width * fraction,
      clientY: box.top + box.height / 2,
    }),
  );
}

beforeEach(() => fixClock());
afterEach(() => {
  cleanup();
  freeClock();
});

describe("charts composed on a user page", () => {
  it("should_chart_a_custom_endpoint_series_with_hover_and_localized_dates", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: QuestionsHome,
    });
    const plot = screen.getByRole("group", { name: "Questions per day" });
    await expect.element(plot).toBeVisible();
    await expect.poll(() => plot.element().querySelector("svg")).not.toBeNull();

    hover(plot.element(), 0.5);

    await expect
      .poll(() => plot.element().querySelector('[data-slot="chart-tooltip"]')?.textContent)
      .toContain(`Questions5`);
    expect(plot.element().textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("should_format_custom_rows_as_money_in_the_tooltip_and_on_the_axis", async () => {
    const REVENUE: readonly Revenue[] = [
      { date: day(2), revenue: 1_200 },
      { date: day(1), revenue: 2_400 },
      { date: day(0), revenue: 1_800 },
    ];
    function Revenue(): ReactElement {
      return (
        <Dashboard title="Sales">
          <DashboardRow columns={1}>
            <Chart
              kind="bar"
              label="Revenue per day"
              data={REVENUE}
              x="date"
              format="money"
              currency="EUR"
              series={[{ key: "revenue", label: "Revenue" }]}
            />
          </DashboardRow>
        </Dashboard>
      );
    }
    const { screen } = await renderShell("/", { admin: admin(), viewport: WIDE, home: Revenue });
    const plot = screen.getByRole("group", { name: "Revenue per day" });
    await expect.poll(() => plot.element().querySelector("svg")).not.toBeNull();

    hover(plot.element(), 0.5);

    await expect
      .poll(() => plot.element().querySelector('[data-slot="chart-tooltip"]')?.textContent)
      .toContain("€2,400");
    expect(plot.element().textContent).toMatch(/€\d(\.\d)?K/);
  });

  it("should_title_the_tooltip_with_the_page_wording", async () => {
    function Titled(): ReactElement {
      return (
        <Dashboard title="Sales">
          <DashboardRow columns={1}>
            <Chart
              kind="bar"
              label="Revenue per day"
              data={[
                { date: day(2), revenue: 1 },
                { date: day(1), revenue: 2 },
                { date: day(0), revenue: 3 },
              ]}
              x="date"
              series={[{ key: "revenue", label: "Revenue" }]}
              tooltipTitle={(point) => `Day ${String(point.index + 1)} · UTC`}
            />
          </DashboardRow>
        </Dashboard>
      );
    }
    const { screen } = await renderShell("/", { admin: admin(), viewport: WIDE, home: Titled });
    const plot = screen.getByRole("group", { name: "Revenue per day" });
    await expect.poll(() => plot.element().querySelector("svg")).not.toBeNull();

    hover(plot.element(), 0.5);

    await expect
      .poll(() => plot.element().querySelector('[data-slot="chart-tooltip"]')?.textContent)
      .toContain("Day 2 · UTC");
  });

  it("should_head_a_chart_with_its_title_and_actions", async () => {
    function Titled(): ReactElement {
      return (
        <Dashboard title="Sales">
          <DashboardRow columns={1}>
            <Chart
              title="Revenue"
              label="Revenue per day"
              data={[
                { date: day(1), revenue: 2 },
                { date: day(0), revenue: 3 },
              ]}
              x="date"
              series={["revenue"]}
              actions={<button type="button">Per day</button>}
            />
          </DashboardRow>
        </Dashboard>
      );
    }
    const { screen } = await renderShell("/", { admin: admin(), viewport: WIDE, home: Titled });

    const card = screen.getByRole("region", { name: "Revenue" });
    await expect.element(card.getByRole("heading", { name: "Revenue" })).toBeVisible();
    await expect.element(card.getByRole("button", { name: "Per day" })).toBeVisible();
    await expect.element(card.getByRole("group", { name: "Revenue per day" })).toBeVisible();
  });

  it("should_chart_a_resource_metric_with_the_dashboard_period_and_comparison", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: QuestionsHome,
    });
    const plot = screen.getByRole("group", { name: "Gross volume" });
    await expect.element(plot).toBeVisible();
    await expect.poll(() => plot.element().querySelector("svg")).not.toBeNull();

    plot.element().focus();
    await userEvent.keyboard("{End}");

    const announcer = plot.element().parentElement?.querySelector('[data-slot="chart-announcer"]');
    await expect.poll(() => announcer?.textContent).toContain("Gross volume $200.00");
    expect(announcer?.textContent).toContain("Previous period $100.00");
  });

  it("should_draw_a_sparkline_for_a_resource_metric_with_a_readable_summary", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: QuestionsHome,
    });

    const spark = screen.getByRole("img", { name: /^Orders: /u });
    await expect.element(spark).toBeVisible();
  });
});
