import { renders, resetRenders } from "../renders";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { act } from "../act";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const ROW_COUNT = 20;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const RECENT_ROWS = 5;

function products(now: number) {
  return Array.from({ length: ROW_COUNT }, (_, index) =>
    product(index + 1, {
      updated_at: new Date(
        now - (index < RECENT_ROWS ? (index + 1) * MINUTE_MS : (index + 1) * DAY_MS),
      ).toISOString(),
      created_at: new Date(now - (index + 2) * DAY_MS).toISOString(),
    }),
  );
}

function productsAdmin(now: number) {
  return createTestAdmin(
    [
      lumen.list("products", products(now)),
      lumen.list("categories", [{ id: 1, name: "Lighting", parent_id: null }]),
    ],
    {
      resources: {
        products: {
          fields: { updated_at: { format: "relative" } },
          views: [
            {
              id: "all",
              resource: "products",
              name: "All",
              scope: "global" as const,
              isDefault: true,
              columns: ["name", "price", "status", "updated_at", "created_at"],
              query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 50 } },
            },
          ],
        },
      },
    },
  );
}

async function shownList(now: number) {
  const shell = await renderShell("/products", {
    admin: productsAdmin(now),
    metrics: { products: false },
  });
  await expect.element(shell.screen.getByText("Product 1", { exact: true })).toBeVisible();
  await expect.poll(() => document.querySelector('[data-slot="skeleton"]')).toBeNull();
  await settled();
  resetRenders();
  return shell;
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];
}

afterEach(async () => {
  try {
    await cleanup();
  } finally {
    vi.useRealTimers();
  }
});

describe("grid render scope", () => {
  it("should_render_no_row_when_a_column_header_is_hovered", async () => {
    await shownList(Date.now());

    await userEvent.hover(
      document.querySelector<HTMLElement>('th[data-col="price"]') ?? document.body,
    );
    await userEvent.hover(
      document.querySelector<HTMLElement>('th[data-col="status"]') ?? document.body,
    );
    await settled();

    expect(renders("GridRow")).toBe(0);
    expect(renders("CellValue")).toBe(0);
  });

  it("should_render_only_the_rows_that_gain_and_lose_focus_when_focus_moves", async () => {
    await shownList(Date.now());
    rows()[0]?.focus();
    await settled();
    resetRenders();

    await userEvent.keyboard("j");
    await expect.poll(() => document.activeElement).toBe(rows()[1]);
    await settled();

    expect(renders("GridRow")).toBe(2);
  });

  it("should_render_only_the_times_whose_text_changes_when_a_minute_passes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
    await shownList(Date.now());

    await act(() => {
      vi.advanceTimersByTime(MINUTE_MS);
    });
    await settled();

    expect(renders("GridRow")).toBe(0);
    expect(renders("CellValue")).toBe(0);
    expect(renders("DateCell")).toBe(RECENT_ROWS);
  });
});
