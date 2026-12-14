import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { KeyNumbers } from "../../src";
import { createTestAdmin, customer, hourlyAggregates, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const NARROW_PANE = 300;
const WIDE_PANE = 900;
const TOTAL = 240;

function admin() {
  return createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
        HttpResponse.json({ data: [{ key: "all", value: TOTAL }] }),
      ),
      lumen.list("orders", [
        order(1, { customer_id: 1, placed_on: "2026-11-01" }),
        order(2, { customer_id: 1, placed_on: "2026-11-03" }),
      ]),
      lumen.list("customers", [customer(1)]),
      lumen.record("customers", () => customer(1)),
    ],
    { resources: { orders: { fields: { total: { type: "money" as const } } } } },
  );
}

function paneOf(width: number) {
  return function Pane() {
    return (
      <div data-testid="pane" style={{ width }}>
        <h1>Pane</h1>
        <KeyNumbers resource="customers" id={1} />
      </div>
    );
  };
}

const NarrowPane = paneOf(NARROW_PANE);

async function loadedTiles(): Promise<Element[]> {
  await expect
    .poll(() => document.querySelectorAll('[data-slot="key-number"]').length)
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(() => document.querySelectorAll('[data-slot="key-number"] [aria-busy]').length)
    .toBe(0);
  return [...document.querySelectorAll('[data-slot="key-number"]')];
}

function failingAdmin() {
  const failure = () => HttpResponse.json({ message: "Down" }, { status: 500 });
  return createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/orders/aggregate`, failure),
      http.get(`${LUMEN_BASE_URL}/orders`, failure),
      lumen.list("customers", [customer(1)]),
      lumen.record("customers", () => customer(1)),
    ],
    { resources: { orders: { fields: { total: { type: "money" as const } } } } },
  );
}

describe("key numbers in a narrow pane", () => {
  it("should_wrap_tiles_instead_of_scrolling_sideways", async () => {
    const { screen } = await renderShell("/", { admin: admin(), viewport: WIDE, home: NarrowPane });

    await expect.element(screen.getByRole("heading", { level: 1, name: "Pane" })).toBeVisible();
    const tiles = await loadedTiles();
    const pane = screen.getByTestId("pane").element().getBoundingClientRect();
    const overflow = tiles.map((tile) => tile.getBoundingClientRect().right - pane.right);
    expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
    const band = document.querySelector('[data-slot="key-numbers"]');
    expect(band?.scrollWidth).toBeLessThanOrEqual(band?.clientWidth ?? 0);
  });

  it("should_build_weekly_trends_from_hours_in_the_business_time_zone", async () => {
    const timed = createTestAdmin(
      [
        lumen.list("orders", [order(1, { customer_id: 1, placed_on: "2026-11-01T10:00:00Z" })]),
        lumen.list("customers", [customer(1)]),
        lumen.record("customers", () => customer(1)),
      ],
      {
        resources: {
          orders: {
            fields: {
              placed_on: { type: "datetime" as const },
              created_at: {
                filterOps: ["gte" as const, "lt" as const],
                filterParams: { gte: "filter[created_at][gte]", lt: "filter[created_at][lt]" },
              },
            },
          },
        },
      },
    );
    const { admin, buckets } = hourlyAggregates(timed);
    await renderShell("/", {
      admin,
      viewport: WIDE,
      home: NarrowPane,
      format: { timeZone: "Asia/Tokyo" },
    });

    await expect.poll(buckets).toContain("hour");
    expect(buckets()).not.toContain("day");
  });

  it("should_line_tiles_up_in_one_row_from_the_pane_edge_when_they_fit", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: paneOf(WIDE_PANE),
    });

    await expect.element(screen.getByRole("heading", { level: 1, name: "Pane" })).toBeVisible();
    const tiles = await loadedTiles();
    const pane = screen.getByTestId("pane").element().getBoundingClientRect();
    const tops = new Set(tiles.map((tile) => Math.round(tile.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    expect(tiles[0]?.getBoundingClientRect().left).toBe(pane.left);
    expect(
      Math.max(...tiles.map((tile) => tile.getBoundingClientRect().right)),
    ).toBeLessThanOrEqual(pane.right);
  });

  it("should_leave_out_tiles_whose_numbers_fail_to_load", async () => {
    const { screen } = await renderShell("/", {
      admin: failingAdmin(),
      viewport: WIDE,
      home: NarrowPane,
    });

    await expect.element(screen.getByRole("heading", { level: 1, name: "Pane" })).toBeVisible();
    await expect.poll(() => document.querySelectorAll('[data-slot="key-number"]').length).toBe(0);
  });
});

describe("key numbers with micro-unit money", () => {
  it("should_sum_micro_units_into_the_major_amount", async () => {
    const micros = createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
          HttpResponse.json({ data: [{ key: "all", value: 125437500 }] }),
        ),
        lumen.list("orders", [order(1, { customer_id: 1, placed_on: "2026-11-01" })]),
        lumen.list("customers", [customer(1)]),
        lumen.record("customers", () => customer(1)),
      ],
      {
        resources: {
          orders: {
            fields: { total: { type: "money", money: { scale: "minor", exponent: 6 } } },
          },
        },
      },
    );
    await renderShell("/", { admin: micros, viewport: WIDE, home: paneOf(WIDE_PANE) });

    const tiles = await loadedTiles();
    await expect
      .poll(() => tiles.map((tile) => tile.querySelector("data")?.getAttribute("value")))
      .toContain("125.4375");
  });
});
