import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { Breakdown, Dashboard } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const MANY = 20_000;
const FEW = 33;
const VISIBLE_PX = 3;

function Shares() {
  return (
    <Dashboard title="Shares">
      <Breakdown resource="orders" field="status" label="Orders by status" />
    </Dashboard>
  );
}

afterEach(() => cleanup());

describe("status share", () => {
  it("should_keep_a_small_share_visible_next_to_a_large_one", async () => {
    const counts = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
      HttpResponse.json({
        data: [
          { key: "paid", value: MANY },
          { key: "pending", value: FEW },
        ],
      }),
    );
    await renderShell("/", {
      admin: createTestAdmin([counts, lumen.list("orders", [order(1)])]),
      home: Shares,
      viewport: { width: 1440, height: 900 },
    });
    const segments = () => [
      ...document.querySelectorAll<HTMLElement>('[data-slot="stacked-bar"] > span'),
    ];
    await expect.poll(() => segments().length).toBe(2);

    expect(segments().every((segment) => segment.getBoundingClientRect().width >= VISIBLE_PX)).toBe(
      true,
    );
  });

  it("should_mark_the_stacked_bar_as_a_chart", async () => {
    const counts = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
      HttpResponse.json({ data: [{ key: "paid", value: FEW }] }),
    );
    await renderShell("/", {
      admin: createTestAdmin([counts, lumen.list("orders", [order(1)])]),
      home: Shares,
      viewport: { width: 1440, height: 900 },
    });
    const bar = () => document.querySelector('[data-slot="stacked-bar"]');
    await expect.poll(bar).not.toBeNull();

    expect(bar()?.hasAttribute("data-chart")).toBe(true);
  });

  it("should_list_every_status_that_has_records", async () => {
    const statuses = ["pending", "paid", "packed", "shipped", "refunded", "cancelled"];
    const counts = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
      HttpResponse.json({ data: statuses.map((key, index) => ({ key, value: index + 1 })) }),
    );
    await renderShell("/", {
      admin: createTestAdmin([counts, lumen.list("orders", [order(1)])], {
        resources: { orders: { fields: { status: { type: "enum", enumValues: statuses } } } },
      }),
      home: Shares,
      viewport: { width: 1440, height: 900 },
    });
    await expect
      .poll(() => document.querySelectorAll('[data-slot="stacked-bar"] > span').length)
      .toBe(statuses.length);

    expect(document.querySelectorAll('[data-slot="stacked-bar"] ~ ul li')).toHaveLength(
      statuses.length,
    );
  });
});
