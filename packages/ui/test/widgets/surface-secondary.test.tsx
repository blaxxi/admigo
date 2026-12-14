import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const ORDER_ID = 22;
const LIST_LINE = "List line Paid";
const RECORD_LINE = "Record line visa";

afterEach(() => cleanup());

function admin() {
  return createTestAdmin(
    [lumen.list("orders", [order(ORDER_ID)]), lumen.record("orders", () => order(ORDER_ID))],
    {
      resources: {
        orders: {
          fields: {
            placed_on: {
              secondary: "Shared line",
              surfaces: {
                list: { secondary: "List line {status|label}" },
                record: { secondary: "Record line {payment.brand}" },
              },
            },
          },
        },
      },
    },
  );
}

describe("secondary lines per surface", () => {
  it("should_show_the_list_line_in_lists", async () => {
    await renderShell("/orders", { admin: admin(), viewport: WIDE });

    await expect.element(page.getByText(LIST_LINE)).toBeVisible();
    expect(document.body.textContent).not.toContain("Record line");
  });

  it("should_show_the_record_line_on_the_record_page", async () => {
    await renderShell(`/orders/${String(ORDER_ID)}`, { admin: admin(), viewport: WIDE });

    await expect.element(page.getByText(RECORD_LINE)).toBeVisible();
    expect(document.body.textContent).not.toContain("List line");
  });
});
