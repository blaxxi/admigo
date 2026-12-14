import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Chart } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const FLAT = [
  { date: "2026-11-01", revenue: 0 },
  { date: "2026-11-02", revenue: 0 },
  { date: "2026-11-03", revenue: 0 },
];

afterEach(() => cleanup());

function ticks(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="chart-y-axis"] span')].map(
    (span) => span.textContent ?? "",
  );
}

describe("Chart with nothing but zeros", () => {
  it.each(["bar", "area", "line"] as const)(
    "should_span_zero_to_one_when_a_%s_chart_is_flat_at_zero",
    async (kind) => {
      await page.viewport(900, 600);
      await renderWithProviders(
        <div style={{ inlineSize: 640, padding: 16 }}>
          <Chart
            kind={kind}
            label="Revenue"
            data={FLAT}
            x="date"
            series={["revenue"]}
            format="money"
            currency="EUR"
          />
        </div>,
      );

      await expect.poll(() => ticks().length).toBeGreaterThan(0);
      expect(ticks()).toEqual(["€0", "€1"]);
    },
  );

  it("should_span_one_whole_unit_when_a_flat_chart_counts_minor_units", async () => {
    await page.viewport(900, 600);
    await renderWithProviders(
      <div style={{ inlineSize: 640, padding: 16 }}>
        <Chart
          kind="bar"
          label="Revenue"
          data={FLAT}
          x="date"
          series={["revenue"]}
          format="money"
          currency="EUR"
          scale="minor"
        />
      </div>,
    );

    await expect.poll(() => ticks().length).toBeGreaterThan(0);
    expect(ticks()).toEqual(["€0", "€1"]);
  });

  it("should_span_one_whole_unit_when_a_flat_minor_chart_uses_the_app_currency", async () => {
    await page.viewport(900, 600);
    await renderWithProviders(
      <div style={{ inlineSize: 640, padding: 16 }}>
        <Chart
          kind="bar"
          label="Revenue"
          data={FLAT}
          x="date"
          series={["revenue"]}
          format="money"
          scale="minor"
        />
      </div>,
    );

    await expect.poll(() => ticks().length).toBeGreaterThan(0);
    expect(ticks()).toEqual(["$0", "$1"]);
  });
});
