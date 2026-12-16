import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Chart, Sparkline } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const SPIKY = [
  { date: "2026-10-19", done: 0 },
  { date: "2026-10-20", done: 9 },
  { date: "2026-10-21", done: 0 },
  { date: "2026-10-22", done: 0 },
  { date: "2026-10-23", done: 4 },
  { date: "2026-10-24", done: 0 },
  { date: "2026-10-25", done: 1 },
];
const EPSILON = 0.5;
const NUMBER = /-?\d*\.?\d+(?:e-?\d+)?/g;

afterEach(() => cleanup());

interface Segment {
  readonly from: number;
  readonly to: number;
  readonly controls: readonly number[];
}

function segmentsOf(d: string): readonly Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const command of d.match(/[MLCZHV][^MLCZHV]*/gi) ?? []) {
    const numbers = (command.slice(1).match(NUMBER) ?? []).map(Number);
    const ys = numbers.filter((_, index) => index % 2 === 1);
    const type = command[0]?.toUpperCase();
    if (type === "C") {
      for (let index = 0; index + 2 < ys.length; index += 3) {
        const to = ys[index + 2] ?? last;
        segments.push({ from: last, to, controls: [ys[index] ?? last, ys[index + 1] ?? last] });
        last = to;
      }
    } else if (type === "M" || type === "L") {
      last = ys.at(-1) ?? last;
    }
  }
  return segments;
}

function overshoots(root: Element): readonly string[] {
  return [...root.querySelectorAll("path")].flatMap((path) =>
    segmentsOf(path.getAttribute("d") ?? "").flatMap((segment) => {
      const low = Math.min(segment.from, segment.to) - EPSILON;
      const high = Math.max(segment.from, segment.to) + EPSILON;
      return segment.controls
        .filter((y) => y < low || y > high)
        .map((y) => `${String(y)} outside ${String(segment.from)}..${String(segment.to)}`);
    }),
  );
}

function curved(root: Element): number {
  return [...root.querySelectorAll("path")].filter((path) =>
    (path.getAttribute("d") ?? "").includes("C"),
  ).length;
}

function zeroGap(): number {
  const zero = [...document.querySelectorAll('[data-slot="chart-y-axis"] span')].find(
    (span) => span.textContent === "0",
  );
  const lines = [...document.querySelectorAll('[data-slot="chart-plot"] svg line')];
  if (zero === undefined || lines.length === 0) return Number.POSITIVE_INFINITY;
  const baseline = Math.max(...lines.map((line) => line.getBoundingClientRect().bottom));
  const box = zero.getBoundingClientRect();
  return Math.abs((box.top + box.bottom) / 2 - baseline);
}

describe("Chart line shapes", () => {
  it.each(["line", "area", "bar"] as const)(
    "should_set_the_zero_tick_on_the_baseline_of_a_%s_chart",
    async (kind) => {
      await page.viewport(900, 600);
      await renderWithProviders(
        <div style={{ inlineSize: 640, padding: 16 }}>
          <Chart kind={kind} label="Done" data={SPIKY} x="date" series={["done"]} />
        </div>,
      );

      await expect.poll(zeroGap).toBeLessThanOrEqual(1);
    },
  );

  it.each(["line", "area"] as const)(
    "should_never_draw_a_%s_beyond_the_values_it_joins",
    async (kind) => {
      await page.viewport(900, 600);
      await renderWithProviders(
        <div style={{ inlineSize: 640, padding: 16 }}>
          <Chart kind={kind} label="Done" data={SPIKY} x="date" series={["done"]} />
        </div>,
      );
      const root = (): Element =>
        document.querySelector('[data-slot="chart-plot"] svg') ?? document.body;
      await expect.poll(() => curved(root())).toBeGreaterThan(0);

      expect(overshoots(root())).toEqual([]);
    },
  );

  it.each(["line", "area"] as const)(
    "should_never_draw_a_%s_sparkline_beyond_its_values",
    async (kind) => {
      await page.viewport(900, 600);
      await renderWithProviders(
        <div style={{ inlineSize: 240, padding: 16 }}>
          <Sparkline kind={kind} label="Done" data={SPIKY.map((row) => row.done)} />
        </div>,
      );
      const root = (): Element =>
        document.querySelector('[data-slot="sparkline"]') ?? document.body;
      await expect.poll(() => curved(root())).toBeGreaterThan(0);

      expect(overshoots(root())).toEqual([]);
    },
  );
});

const SALES = [
  { date: "2026-10-19", sales: 4200 },
  { date: "2026-10-20", sales: 27_400 },
  { date: "2026-10-21", sales: 9100 },
  { date: "2026-10-22", sales: 12_800 },
];
const SMALL_TILE_PX = 96;
const MIN_LABELS = 3;

describe("Chart y-axis on a small tile", () => {
  it.each(["line", "area", "bar"] as const)(
    "should_label_at_least_three_gridlines_on_a_small_%s_chart",
    async (kind) => {
      await page.viewport(900, 600);
      await renderWithProviders(
        <div style={{ inlineSize: 320, blockSize: SMALL_TILE_PX, display: "flex" }}>
          <Chart
            kind={kind}
            label="Sales"
            data={SALES}
            x="date"
            series={["sales"]}
            className="h-auto flex-1"
          />
        </div>,
      );
      const labels = () =>
        [...document.querySelectorAll('[data-slot="chart-y-axis"] span')].filter(
          (span) => (span.textContent ?? "") !== "",
        ).length;

      await expect.poll(labels).toBeGreaterThanOrEqual(MIN_LABELS);
    },
  );
});
