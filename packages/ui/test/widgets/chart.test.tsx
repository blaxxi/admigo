import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Chart, Sparkline } from "../../src";
import type { ChartProps } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 900, height: 700 } as const;
const PHONE = { width: 390, height: 700 } as const;
const LABEL = "Questions per day";
const ISO_DAY = /\d{4}-\d{2}-\d{2}/;
const QUESTIONS = [
  { date: "2026-10-19", questions: 2, previous: 1 },
  { date: "2026-10-20", questions: 5, previous: 4 },
  { date: "2026-10-21", questions: 3, previous: 3 },
  { date: "2026-10-22", questions: 0, previous: 2 },
];
const SERIES = [{ key: "questions", label: "Questions", compare: "previous" }];

type DataProps = Extract<ChartProps, { readonly series?: unknown }> & { readonly x: string };

afterEach(() => cleanup());

async function show(
  props: Partial<DataProps> = {},
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  await page.viewport(viewport.width, viewport.height);
  await renderWithProviders(
    <div style={{ inlineSize: "100%", padding: 16 }}>
      <Chart
        kind="bar"
        label={LABEL}
        data={QUESTIONS}
        x="date"
        series={SERIES}
        className="h-64"
        {...props}
      />
    </div>,
  );
  return { screen: page };
}

function plot(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-slot="chart-plot"]');
  if (element === null) throw new Error("No plot.");
  return element;
}

function tooltip(): string {
  return document.querySelector('[data-slot="chart-tooltip"]')?.textContent ?? "";
}

function announced(): string {
  return document.querySelector('[data-slot="chart-announcer"]')?.textContent ?? "";
}

function axisText(slot: string): readonly string[] {
  return [...document.querySelectorAll(`[data-slot="${slot}"] span`)].map(
    (span) => span.textContent ?? "",
  );
}

async function ready(): Promise<void> {
  await expect.poll(() => document.querySelector('[data-slot="chart-plot"] svg')).not.toBeNull();
  await expect.poll(() => axisText("chart-x-axis").length).toBeGreaterThan(0);
}

function hoverAt(fraction: number): void {
  const surface = plot().querySelector("svg g rect");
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

describe("Chart from plain data", () => {
  it.each(["bar", "line", "area", "stacked-bar"] as const)(
    "should_show_the_date_series_value_and_comparison_on_hover_in_a_%s_chart",
    async (kind) => {
      await show({ kind });
      await ready();

      hoverAt(0.37);

      await expect.poll(tooltip).toContain("Tue, Oct 20, 2026");
      expect(tooltip()).toContain("Questions");
      expect(tooltip()).toContain("5");
      expect(tooltip()).toContain("vs 4");
    },
  );

  it("should_draw_the_comparison_of_a_bar_chart_as_a_dashed_line_through_the_bars", async () => {
    await show({ kind: "bar" });
    await ready();

    await expect
      .poll(() =>
        plot().querySelector('[data-slot="chart-compare-line"]')?.getAttribute("stroke-dasharray"),
      )
      .toBeTruthy();
    const line = plot().querySelector<SVGPathElement>('[data-slot="chart-compare-line"]');
    const bars = [...plot().querySelectorAll<SVGElement>("svg path, svg rect")].filter(
      (shape) => shape !== line,
    );
    expect(line?.getTotalLength() ?? 0).toBeGreaterThan(0);
    expect(bars.length).toBeGreaterThan(0);
  });

  it("should_move_through_the_points_with_the_arrow_keys_and_announce_each_one", async () => {
    const { screen } = await show();
    await ready();
    await expect.element(screen.getByRole("group", { name: LABEL })).toBeVisible();

    plot().focus();
    await userEvent.keyboard("{ArrowRight}");

    await expect.poll(announced).toBe("Mon, Oct 19, 2026: Questions 2, Previous period 1");
    await expect.poll(tooltip).toContain("Mon, Oct 19, 2026");

    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(announced).toContain("Tue, Oct 20, 2026: Questions 5");

    await userEvent.keyboard("{End}");
    await expect.poll(announced).toContain("Thu, Oct 22, 2026: Questions 0");

    await userEvent.keyboard("{Home}");
    await expect.poll(announced).toContain("Mon, Oct 19, 2026");

    await userEvent.keyboard("{Escape}");
    await expect.poll(tooltip).toBe("");
  });

  it("should_describe_the_whole_series_for_screen_readers", async () => {
    const { screen } = await show();
    await ready();

    await expect
      .element(screen.getByRole("group", { name: LABEL }))
      .toHaveAccessibleDescription(
        "4 points from Mon, Oct 19, 2026 to Thu, Oct 22, 2026, highest 5 on Tue, Oct 20, 2026. Use the arrow keys to read each point.",
      );
  });

  it("should_label_the_axes_with_localized_dates_and_whole_value_ticks", async () => {
    await show({ kind: "line" });
    await ready();

    const dates = axisText("chart-x-axis");
    expect(dates).toContain("Oct 19");
    expect(dates.join(" ")).not.toMatch(ISO_DAY);
    await expect.poll(() => axisText("chart-y-axis").length).toBeGreaterThanOrEqual(2);
    for (const tick of axisText("chart-y-axis")) expect(tick).toMatch(/^\d+$/);
    expect(document.body.textContent).not.toMatch(/max \d+ \/ day/);
  });

  it("should_label_weeks_and_months_by_their_bucket", async () => {
    await show({
      kind: "bar",
      data: [
        { month: "2026-08-01", questions: 40 },
        { month: "2026-09-01", questions: 52 },
        { month: "2026-10-01", questions: 61 },
      ],
      x: "month",
      series: ["questions"],
    });
    await ready();

    expect(axisText("chart-x-axis")).toEqual(["Aug", "Sep", "Oct"]);
    hoverAt(0.5);
    await expect.poll(tooltip).toContain("September 2026");

    cleanup();
    await show({
      kind: "bar",
      data: [
        { week: "2026-10-05", questions: 4 },
        { week: "2026-10-12", questions: 9 },
      ],
      x: "week",
      series: ["questions"],
    });
    await ready();
    hoverAt(0.2);
    await expect.poll(tooltip).toContain("Week of Oct 5, 2026");
  });

  it("should_chart_categories_that_are_not_dates", async () => {
    await show({
      kind: "bar",
      data: [
        { product: "Cedar", questions: 12 },
        { product: "Dune", questions: 7 },
      ],
      x: "product",
      series: [{ key: "questions", label: "Questions" }],
    });
    await ready();

    expect(axisText("chart-x-axis")).toEqual(["Cedar", "Dune"]);
    hoverAt(0.8);
    await expect.poll(tooltip).toContain("Dune");
  });

  it("should_show_loading_error_and_empty_states", async () => {
    const { screen } = await show({ data: undefined });
    await expect.element(screen.getByText("Loading…")).toBeInTheDocument();
    expect(plot().getAttribute("aria-busy")).toBe("true");
    cleanup();

    let retried = 0;
    const failed = await show({ status: "error", onRetry: () => (retried += 1) });
    await expect.element(failed.screen.getByRole("alert")).toBeVisible();
    expect(failed.screen.getByRole("alert").element().textContent).toBe(
      "Couldn’t load the chartTry again",
    );
    await failed.screen.getByRole("button", { name: "Try again" }).click();
    expect(retried).toBe(1);
    cleanup();

    const empty = await show({ data: [] });
    await expect.element(empty.screen.getByText("Nothing to chart yet")).toBeVisible();
    cleanup();

    const custom = await show({ data: [], empty: <p>No questions this month</p> });
    await expect.element(custom.screen.getByText("No questions this month")).toBeVisible();
  });

  it("should_list_series_and_their_comparison_in_the_legend", async () => {
    const { screen } = await show({
      series: [
        { key: "questions", label: "Questions", compare: "previous" },
        { key: "previous", label: "Answers" },
      ],
    });
    await ready();

    const legend = screen.getByRole("list", { name: "Legend" });
    await expect.element(legend).toBeVisible();
    expect(legend.element().textContent).toBe("QuestionsAnswersPrevious period");
  });

  it("should_paint_series_with_the_theme_chart_palette", async () => {
    await show({ kind: "line", series: ["questions", "previous"], legend: true });
    await ready();

    const swatches = [...document.querySelectorAll<HTMLElement>('[data-slot="chart-swatch"]')];
    expect(swatches.map((swatch) => swatch.style.getPropertyValue("--swatch"))).toEqual([
      "var(--chart-1)",
      "var(--chart-3)",
    ]);
  });

  it("should_take_slots_for_the_tooltip_legend_and_axes", async () => {
    const { screen } = await show({
      tooltip: (point) => <strong>{`${point.label} → ${point.values[0]?.text ?? ""}`}</strong>,
      legend: (items) => <p>{items.map((item) => item.label).join(" and ")}</p>,
      axis: {
        x: (value) => (value instanceof Date ? `D${String(value.getDate())}` : value),
        y: (value) => `${String(value)} q`,
      },
    });
    await ready();

    await expect.element(screen.getByText("Questions and Previous period")).toBeVisible();
    expect(axisText("chart-x-axis")).toContain("D19");
    await expect.poll(() => axisText("chart-y-axis").at(-1)).toMatch(/ q$/);
    hoverAt(0.37);
    await expect.poll(tooltip).toBe("Tue, Oct 20, 2026 → 5");
  });

  it.each(["bar", "area"] as const)(
    "should_draw_a_reference_line_and_extend_the_%s_axis_to_it",
    async (kind) => {
      const { screen } = await show({
        kind,
        references: [{ value: 20, label: "Daily limit", tone: "warning" }],
      });
      await ready();

      const line = document.querySelector('[data-slot="chart-reference"]');
      expect(line?.textContent).toBe("Daily limit");
      await expect.poll(() => Number(axisText("chart-y-axis").at(-1))).toBeGreaterThanOrEqual(20);
      await expect
        .element(screen.getByRole("group", { name: LABEL }))
        .toHaveAccessibleDescription(expect.stringContaining("Daily limit 20."));
    },
  );

  it("should_keep_a_minimum_value_domain", async () => {
    await show({ kind: "line", domain: [0, 50] });
    await ready();

    await expect.poll(() => Number(axisText("chart-y-axis").at(-1))).toBeGreaterThanOrEqual(50);
  });

  it("should_keep_the_tooltip_inside_a_narrow_chart", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <div style={{ inlineSize: 220, padding: 16 }}>
        <Chart
          kind="area"
          label={LABEL}
          data={QUESTIONS}
          x="date"
          series={[
            { key: "questions", label: "Questions answered by people", compare: "previous" },
          ]}
        />
      </div>,
    );
    await ready();

    hoverAt(0.4);

    await expect.poll(tooltip).toContain("Questions answered");
    const root = document.querySelector('[data-slot="chart-plot"]')?.getBoundingClientRect();
    const box = document
      .querySelector('[data-slot="chart-tooltip"]')
      ?.parentElement?.getBoundingClientRect();
    if (root === undefined || box === undefined) throw new Error("No tooltip.");
    expect(box.left).toBeGreaterThanOrEqual(root.left - 1);
    expect(box.right).toBeLessThanOrEqual(root.right + 1);
  });

  it("should_fit_a_phone_without_overflowing", async () => {
    await show({ kind: "area" }, PHONE);
    await ready();

    const root = document.querySelector<HTMLElement>('[data-slot="chart"]');
    if (root === null) throw new Error("No chart.");
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    const box = root.getBoundingClientRect();
    for (const label of document.querySelectorAll('[data-slot="chart-x-axis"] span')) {
      const tick = label.getBoundingClientRect();
      expect(tick.left).toBeGreaterThanOrEqual(box.left - 1);
      expect(tick.right).toBeLessThanOrEqual(box.right + 1);
    }
  });

  it("should_pass_axe_in_light_and_dark_while_a_point_is_read", async () => {
    await show({ kind: "area" });
    await ready();
    plot().focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(tooltip).not.toBe("");

    const light = await axeViolations();
    document.documentElement.classList.add("dark");
    try {
      expect({ light, dark: await axeViolations() }).toEqual({ light: [], dark: [] });
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});

describe("Sparkline", () => {
  it("should_summarize_the_series_and_show_the_hovered_point", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    await renderWithProviders(
      <div style={{ inlineSize: 240, padding: 32 }}>
        <Sparkline kind="bar" label="Questions" data={QUESTIONS} x="date" y="questions" />
      </div>,
    );

    const spark = page.getByRole("img", {
      name: "Questions: 4 points, latest 0, highest 5",
    });
    await expect.element(spark).toBeVisible();
    const box = spark.element().getBoundingClientRect();
    spark.element().dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        clientX: box.left + box.width * 0.37,
        clientY: box.top + box.height / 2,
      }),
    );

    await expect
      .poll(() => document.querySelector('[data-slot="sparkline-tooltip"]')?.textContent)
      .toBe("Tue, Oct 20, 2026 5");
  });

  it("should_take_plain_numbers", async () => {
    await renderWithProviders(<Sparkline kind="line" label="Load" data={[1, 4, 2]} />);

    await expect
      .element(page.getByRole("img", { name: "Load: 3 points, latest 2, highest 4" }))
      .toBeVisible();
  });
});
