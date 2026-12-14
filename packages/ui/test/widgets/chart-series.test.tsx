import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Chart } from "../../src";
import type { ChartProps } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const LABEL = "Archive photo coverage";
const SHORT = [
  { day: "2026-11-01", canopy: 0.4, iris: 0.3 },
  { day: "2026-11-02", canopy: 0.5, iris: null },
  { day: "2026-11-03", canopy: null, iris: 0.35 },
  { day: "2026-11-04", canopy: 0.6, iris: 0.4 },
];
const SERIES = [
  { key: "canopy", label: "Canopy" },
  { key: "iris", label: "Iris", dash: true },
];
const ZERO = [
  { year: "2024", share: 0 },
  { year: "2025", share: 0 },
];
const MOVE_COMMAND = /M/g;

type DataProps = Extract<ChartProps, { readonly series?: unknown }> & { readonly x: string };

afterEach(() => cleanup());

async function show(props: Partial<DataProps> = {}) {
  await page.viewport(900, 700);
  await renderWithProviders(
    <div style={{ inlineSize: "100%", padding: 16 }}>
      <Chart
        kind="line"
        label={LABEL}
        data={SHORT}
        x="day"
        series={SERIES}
        className="h-64"
        {...props}
      />
    </div>,
  );
  return page;
}

function plot(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="chart-plot"]');
  if (element === null) throw new Error("No plot.");
  return element;
}

function strokes(): readonly SVGPathElement[] {
  return [...plot().querySelectorAll<SVGPathElement>('path[fill="transparent"]')].filter(
    (path) => (path.getAttribute("d") ?? "") !== "",
  );
}

function strokeFor(color: string): SVGPathElement | undefined {
  return strokes().find((path) => path.getAttribute("stroke") === color);
}

function axisText(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="chart-y-axis"] span')].map(
    (span) => span.textContent ?? "",
  );
}

async function ready(): Promise<void> {
  await expect.poll(() => document.querySelector('[data-slot="chart-plot"] svg')).not.toBeNull();
  await expect.poll(() => strokes().length).toBeGreaterThan(0);
}

describe("Chart series options", () => {
  it("should_break_a_line_where_a_value_is_missing_instead_of_drawing_zero", async () => {
    await show();
    await ready();

    await expect
      .poll(
        () => (strokeFor("var(--chart-1)")?.getAttribute("d") ?? "").match(MOVE_COMMAND)?.length,
      )
      .toBe(2);
    expect((strokeFor("var(--chart-3)")?.getAttribute("d") ?? "").match(MOVE_COMMAND)?.length).toBe(
      2,
    );
  });

  it("should_dash_a_series_marked_dash", async () => {
    await show();
    await ready();

    await expect
      .poll(() => strokeFor("var(--chart-3)")?.getAttribute("stroke-dasharray"))
      .toBeTruthy();
    expect(strokeFor("var(--chart-1)")?.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("should_mark_each_point_of_a_short_series_with_a_dot", async () => {
    await show();
    await ready();

    await expect.poll(() => plot().querySelectorAll('[data-slot="chart-dot"]').length).toBe(6);
  });

  it("should_hide_and_show_a_series_from_the_legend", async () => {
    const screen = await show({ legend: "toggle" });
    await ready();

    const iris = screen.getByRole("button", { name: "Iris" });
    await expect.element(iris).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(iris);

    await expect.element(iris).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => strokeFor("var(--chart-3)")).toBeUndefined();
    expect(strokeFor("var(--chart-1)")).toBeDefined();
    await userEvent.click(iris);
    await expect.poll(() => strokeFor("var(--chart-3)")).toBeDefined();
  });

  it("should_describe_the_chart_under_its_title", async () => {
    const screen = await show({
      title: LABEL,
      description: "Share of archived parcels with photos, per platform.",
    });
    await ready();

    await expect
      .element(screen.getByText("Share of archived parcels with photos, per platform."))
      .toBeVisible();
    await expect
      .element(screen.getByRole("group", { name: LABEL }))
      .toHaveAccessibleDescription(
        expect.stringContaining("Share of archived parcels with photos, per platform."),
      );
  });

  it("should_keep_a_percent_axis_within_its_domain_when_every_value_is_zero", async () => {
    await show({
      kind: "bar",
      data: ZERO,
      x: "year",
      series: [{ key: "share", label: "Photos" }],
      format: "percent",
      domain: [0, 1],
    });
    await ready().catch(() => undefined);
    await expect.poll(() => axisText().length).toBeGreaterThan(1);

    expect(axisText().at(-1)).toMatch(/^100\s?%$/);
    expect(axisText().some((text) => text.includes("K"))).toBe(false);
  });

  it("should_not_invent_a_scale_for_an_all_zero_count", async () => {
    await show({
      kind: "bar",
      data: ZERO,
      x: "year",
      series: [{ key: "share", label: "Parcels" }],
    });
    await expect.poll(() => axisText().length).toBeGreaterThan(1);

    expect(Number(axisText().at(-1))).toBeLessThanOrEqual(1);
  });
});

describe("Chart heading on a phone", () => {
  it("should_wrap_heading_actions_below_the_title_instead_of_truncating_it", async () => {
    await page.viewport(390, 700);
    await renderWithProviders(
      <div style={{ inlineSize: "100%", padding: 16 }}>
        <Chart
          kind="bar"
          title="New catalog records per day"
          actions={
            <span style={{ display: "inline-block", inlineSize: 220 }} data-testid="switch">
              All Canopy Iris
            </span>
          }
          label="New catalog records per day"
          data={SHORT}
          x="day"
          series={SERIES}
        />
      </div>,
    );
    const title = page.getByRole("heading", { name: "New catalog records per day" });
    await expect.element(title).toBeVisible();

    const heading = title.element();
    expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  });
});

const OUTCOMES = [
  { day: "2026-11-01", completed: 20, failed: 1 },
  { day: "2026-11-02", completed: 22, failed: 1 },
];
const OUTCOME_SERIES = [
  { key: "completed", label: "Completed" },
  { key: "failed", label: "Failed" },
];

describe("Chart summary and legend totals", () => {
  it("should_write_a_summary_line_read_to_screen_readers", async () => {
    await show({
      kind: "stacked-bar",
      data: OUTCOMES,
      series: OUTCOME_SERIES,
      summary: (points) => {
        const total = points.reduce(
          (sum, point) => sum + point.values.reduce((part, item) => part + item.value, 0),
          0,
        );
        return `${String(total)} attempts`;
      },
    });

    const line = page.getByText("44 attempts");
    await expect.element(line).toBeVisible();
    const plot = document.querySelector("[data-slot=chart-plot]");
    expect(plot?.getAttribute("aria-describedby")).toContain(line.element().id);
  });

  it("should_show_each_series_total_in_the_legend", async () => {
    await show({ kind: "stacked-bar", data: OUTCOMES, series: OUTCOME_SERIES, legend: "totals" });

    const legend = document.querySelector("[data-slot=chart-legend]");
    expect(legend?.textContent).toContain("Completed42");
    expect(legend?.textContent).toContain("Failed2");
  });
});
