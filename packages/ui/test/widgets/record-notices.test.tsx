import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { RecordSettings } from "../../src/shared/config";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const NOTICES: RecordSettings = {
  notices: [
    {
      when: { field: "refunded", op: "gt", value: 0 },
      tone: "warning",
      title: "Refunded {refunded} of {total}",
      body: "Check the refund before shipping.",
      action: "orders.refund",
    },
    {
      when: { field: "status", op: "eq", value: "cancelled" },
      tone: "error",
      title: "This order was canceled",
    },
  ],
};

function orderPage(refunded: number) {
  const admin = createTestAdmin([
    http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
    lumen.record("orders", () => order(ORDER_ID, { refunded })),
    lumen.list("orders", [order(ORDER_ID, { refunded })]),
  ]);
  return renderShell(`/orders/${ORDER_ID}`, { admin, records: { orders: NOTICES } });
}

describe("record notices", () => {
  it("should_show_a_notice_while_its_rule_holds_with_its_filled_copy_and_action", async () => {
    const { screen } = await orderPage(40);

    const notice = screen.getByRole("status").filter({ hasText: "Refunded $40.00 of $184.50" });
    await expect.element(notice).toBeVisible();
    await expect.element(notice.getByText("Check the refund before shipping.")).toBeVisible();
    expect(notice.element().getAttribute("data-tone")).toBe("warning");
    await expect.element(notice.getByRole("button", { name: "Refund" })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="record-notice"]').length).toBe(1);
  });

  it("should_show_no_notice_when_no_rule_holds", async () => {
    const { screen } = await orderPage(0);

    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelector('[data-slot="record-notice"]')).toBeNull();
  });
});
