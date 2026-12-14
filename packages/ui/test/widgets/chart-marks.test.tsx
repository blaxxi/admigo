import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Chart } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 900, height: 700 } as const;
const BELOW_A_THOUSAND = [
  { day: "2026-10-19", orders: 120 },
  { day: "2026-10-20", orders: 640 },
  { day: "2026-10-21", orders: 900 },
];
const SHARES = [
  { day: "2026-10-19", share: 0.31 },
  { day: "2026-10-20", share: 0.58 },
  { day: "2026-10-21", share: 0.92 },
];
const EDGE_PX = 0.5;

afterEach(() => cleanup());

function clipped(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="chart-y-axis"] span')].flatMap((span) => {
    const clip = span.closest('[data-slot="chart-y-axis"] > div');
    if (clip === null) return [];
    const box = span.getBoundingClientRect();
    const edge = clip.getBoundingClientRect();
    return box.right > edge.right + EDGE_PX || box.left < edge.left - EDGE_PX
      ? [span.textContent]
      : [];
  });
}

function ticks(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="chart-y-axis"] span')].map(
    (span) => span.textContent,
  );
}

describe("Chart value axis", () => {
  it.each(["bar", "line"] as const)(
    "should_fit_every_tick_of_a_%s_chart_when_a_middle_tick_is_wider_than_the_top",
    async (kind) => {
      await page.viewport(WIDE.width, WIDE.height);
      await renderWithProviders(
        <div style={{ inlineSize: 640, padding: 16 }}>
          <Chart kind={kind} label="Orders" data={BELOW_A_THOUSAND} x="day" series={["orders"]} />
        </div>,
      );

      await expect.poll(ticks).toContain("1K");
      await expect.poll(clipped).toEqual([]);
    },
  );

  it("should_fit_percent_ticks", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <div style={{ inlineSize: 640, padding: 16 }}>
        <Chart kind="bar" label="Share" format="percent" data={SHARES} x="day" series={["share"]} />
      </div>,
    );

    await expect.poll(() => ticks().length).toBeGreaterThan(1);
    await expect.poll(clipped).toEqual([]);
  });

  it("should_fit_percent_ticks_in_a_wide_theme_font", async () => {
    const root = document.documentElement;
    root.style.setProperty("--admigo-font-sans", "Verdana, sans-serif");
    try {
      await page.viewport(WIDE.width, WIDE.height);
      await renderWithProviders(
        <div style={{ inlineSize: 640, padding: 16 }}>
          <Chart
            kind="line"
            label="Share"
            format="percent"
            data={SHARES}
            x="day"
            series={["share"]}
          />
        </div>,
      );

      await expect.poll(ticks).toContain("100%");
      await expect.poll(clipped).toEqual([]);
    } finally {
      root.style.removeProperty("--admigo-font-sans");
    }
  });
});

const LONG_DAYS = 20;
const LONE_AT = 10;

function gappy(count: number): readonly { day: string; orders: number | null }[] {
  return Array.from({ length: count }, (_, index) => ({
    day: `2026-10-${String(index + 1).padStart(2, "0")}`,
    orders: index === LONE_AT || index < 3 ? index + 2 : null,
  }));
}

describe("Chart marks", () => {
  it("should_dot_a_lone_point_between_gaps_on_a_long_line", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <div style={{ inlineSize: 640, padding: 16 }}>
        <Chart kind="line" label="Orders" data={gappy(LONG_DAYS)} x="day" series={["orders"]} />
      </div>,
    );

    await expect.poll(() => document.querySelectorAll('[data-slot="chart-dot"]').length).toBe(1);
  });

  it("should_ease_the_color_of_a_legend_toggle_on_hover", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <div style={{ inlineSize: 640, padding: 16 }}>
        <Chart
          kind="bar"
          label="Orders"
          legend="toggle"
          data={BELOW_A_THOUSAND}
          x="day"
          series={["orders"]}
        />
      </div>,
    );

    const toggle = page.getByRole("button", { name: "orders" });
    await expect.element(toggle).toBeVisible();
    expect(getComputedStyle(toggle.element()).transitionProperty).toMatch(/\bcolor\b/);
  });
});
