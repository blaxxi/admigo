import { describe, expect, it } from "vitest";
import { Dashboard, DashboardRow, Metric, RecordList } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 1600 } as const;
const PHONE = { width: 390, height: 1600 } as const;
const NARROW_DESKTOP = { width: 1190, height: 1600 } as const;
const ORDER_COUNT = 20;
const TABLE_ROWS = 8;
const FEED_ROWS = 20;
const EDGE_PX = 1;

function admin() {
  const orders = Array.from({ length: ORDER_COUNT }, (_, index) =>
    order(index + 1, { placed_on: `2026-11-${String(index + 1).padStart(2, "0")}` }),
  );
  return createTestAdmin([lumen.list("orders", orders), lumen.list("customers", [customer(1)])], {
    resources: { orders: { fields: { total: { type: "money" as const } } } },
  });
}

function Balanced() {
  return (
    <Dashboard title="Balanced">
      <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
        <RecordList resource="orders" label="Short list" limit={TABLE_ROWS} />
        <RecordList resource="orders" variant="feed" label="Long feed" limit={FEED_ROWS} />
      </DashboardRow>
    </Dashboard>
  );
}

function box(slot: string): DOMRect {
  const element = document.querySelector(`[data-slot="${slot}"]`);
  if (element === null) throw new Error(`No ${slot}.`);
  return element.getBoundingClientRect();
}

function feedItems(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>('[data-slot="record-list-feed"] [role="listitem"]'),
  ];
}

async function shown(viewport: { readonly width: number; readonly height: number }) {
  const { screen } = await renderShell("/", { admin: admin(), viewport, home: Balanced });
  await expect.element(screen.getByRole("heading", { level: 1, name: "Balanced" })).toBeVisible();
  await expect.poll(() => feedItems().length).toBe(FEED_ROWS);
  await expect
    .poll(() => document.querySelectorAll('[data-slot="widget-table"] tbody tr').length)
    .toBe(TABLE_ROWS);
}

describe("dashboard rows with a feed beside a shorter list", () => {
  it("should_end_the_feed_with_the_row_and_hide_items_that_do_not_fit", async () => {
    await shown(WIDE);

    await expect
      .poll(() => Math.abs(box("record-list-feed").bottom - box("widget-table").bottom))
      .toBeLessThanOrEqual(EDGE_PX);
    const bottom = box("record-list-feed").bottom;
    const visible = feedItems().filter((item) => getComputedStyle(item).visibility !== "hidden");
    const hidden = feedItems().filter((item) => item.inert);
    expect(visible.length).toBeGreaterThan(0);
    expect(hidden.length).toBeGreaterThan(0);
    expect(
      Math.max(...visible.map((item) => item.getBoundingClientRect().bottom)),
    ).toBeLessThanOrEqual(bottom + EDGE_PX);
  });

  it("should_show_every_feed_item_when_the_row_stacks_on_a_phone", async () => {
    await shown(PHONE);

    expect(feedItems().filter((item) => item.inert)).toEqual([]);
  });

  it("should_keep_each_shown_feed_item_at_its_full_height", async () => {
    await shown(NARROW_DESKTOP);

    await expect.poll(() => feedItems().some((item) => item.inert)).toBe(true);
    const squeezed = feedItems()
      .filter((item) => !item.inert)
      .filter((item) => item.scrollHeight > item.clientHeight + EDGE_PX);
    expect(squeezed).toEqual([]);
  });
});

function MetricBesideList() {
  return (
    <Dashboard title="Metric row">
      <DashboardRow columns="minmax(0, 1fr) minmax(0, 1.5fr)">
        <Metric resource="orders" time="placed_on" source="rows" label="Orders placed" />
        <RecordList resource="orders" label="Latest orders" limit={TABLE_ROWS} />
      </DashboardRow>
    </Dashboard>
  );
}

describe("dashboard rows with a metric beside a longer list", () => {
  it("should_grow_the_metric_chart_to_the_end_of_the_row", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: MetricBesideList,
    });
    await expect
      .element(screen.getByRole("heading", { level: 1, name: "Metric row" }))
      .toBeVisible();
    await expect
      .poll(() => document.querySelectorAll('[data-slot="widget-table"] tbody tr').length)
      .toBe(TABLE_ROWS);
    await expect.poll(() => document.querySelector('[data-slot="chart"]')).not.toBeNull();

    await expect
      .poll(() => Math.abs(box("chart").bottom - box("widget-table").bottom))
      .toBeLessThanOrEqual(EDGE_PX);
  });
});
