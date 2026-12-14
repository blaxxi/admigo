import { describe, expect, it } from "vitest";
import { createTestAdmin, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const STATUS_PX = 260;

function statusWidth(): number {
  const cell = document.querySelector<HTMLElement>('thead th[data-col="status"]');
  return cell?.getBoundingClientRect().width ?? 0;
}

describe("configured column widths", () => {
  it("should_give_a_column_at_least_its_configured_width", async () => {
    const admin = createTestAdmin([
      lumen.list("orders", [order(1), order(2)]),
      lumen.list("customers", []),
    ]);

    await renderShell("/orders", {
      admin,
      viewport: WIDE,
      fields: { orders: { status: { width: STATUS_PX } } },
    });

    await expect.poll(statusWidth).toBeGreaterThanOrEqual(STATUS_PX);
  });
});
