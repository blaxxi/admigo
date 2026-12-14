import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Breakdown, Chart, DataTable, Funnel, Leaderboard, Metric } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const CENTS = 15988;
const CENTS_BEFORE = 11986;
const YEN = 1500;
const POINTS = [
  { date: "2026-11-01", revenue: 1000 },
  { date: "2026-11-02", revenue: 4000 },
];

afterEach(() => cleanup());

async function show(node: React.ReactNode) {
  await page.viewport(WIDE.width, WIDE.height);
  await renderWithProviders(<div style={{ padding: 16, inlineSize: 640 }}>{node}</div>);
}

function text(selector: string): string {
  return [...document.querySelectorAll(selector)].map((node) => node.textContent ?? "").join(" ");
}

describe("Money in minor units on value widgets", () => {
  it("should_show_a_metric_in_major_units_when_the_scale_is_minor", async () => {
    await show(
      <Metric
        label="Revenue"
        value={CENTS}
        previous={CENTS_BEFORE}
        format="money"
        currency="EUR"
        scale="minor"
      />,
    );
    await expect.element(page.getByText("Revenue")).toBeVisible();
    const tile = text('[data-slot="value-metric"]');
    expect(tile).toContain("159");
    expect(tile).toContain("vs €119.86");
    expect(tile).not.toContain("15,988");
  });

  it("should_respect_the_digits_of_the_currency", async () => {
    await show(<Metric label="Revenue" value={YEN} format="money" currency="JPY" scale="minor" />);
    await expect.element(page.getByText("Revenue")).toBeVisible();
    expect(text('[data-slot="value-metric"]')).toContain("1,500");
  });

  it("should_scale_table_cells_and_totals", async () => {
    await show(
      <DataTable
        label="Sales"
        totals
        rows={[
          { brand: "A", revenue: CENTS },
          { brand: "B", revenue: CENTS_BEFORE },
        ]}
        columns={[
          { key: "brand", label: "Brand" },
          { key: "revenue", label: "Revenue", format: "money", currency: "EUR", scale: "minor" },
        ]}
      />,
    );
    await expect.poll(() => text("table")).toContain("€159.88");
    expect(text("table")).toContain("€279.74");
  });

  it("should_scale_leaderboard_breakdown_and_funnel_values", async () => {
    await show(
      <>
        <Leaderboard
          label="Countries"
          items={[{ label: "Poland", value: 3, detail: CENTS }]}
          detailFormat="money"
          currency="EUR"
          scale="minor"
        />
        <Breakdown
          label="Products"
          items={[{ label: "Report", value: CENTS }]}
          format="money"
          currency="EUR"
          scale="minor"
        />
        <Funnel
          label="Revenue funnel"
          steps={[
            { label: "Opened", value: 40000 },
            { label: "Paid", value: CENTS },
          ]}
          format="money"
          currency="EUR"
          scale="minor"
        />
      </>,
    );
    await expect.poll(() => text('[data-slot="share-row"]')).toContain("€159.88");
    expect(document.body.textContent).toContain("€400.00");
    expect(document.body.textContent).not.toContain("€15,988");
  });

  it("should_scale_chart_ticks_and_tooltips", async () => {
    await show(
      <Chart
        label="Revenue"
        data={POINTS}
        x="date"
        series={["revenue"]}
        format="money"
        currency="EUR"
        scale="minor"
      />,
    );
    const ticks = () => text('[data-slot="chart-y-axis"] span');
    await expect.poll(ticks).toContain("€40");
    expect(ticks()).not.toContain("K");
  });
});
