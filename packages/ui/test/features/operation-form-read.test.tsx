import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { OperationForm } from "../../src";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const RULES = { data: { maxAmount: 40 } };

function rulesHandler(seen: (url: URL, body: string) => void) {
  return http.get(`${LUMEN_BASE_URL}/orders/:order/refund-rules`, async ({ request }) => {
    seen(new URL(request.url), await request.text());
    return HttpResponse.json(RULES);
  });
}

async function onPage(element: ReactNode, seen: (url: URL, body: string) => void = () => {}) {
  return renderShell("/lookup", {
    admin: createTestAdmin([rulesHandler(seen), ...emptyLists()]),
    pages: [{ path: "/lookup", element }],
  });
}

describe("OperationForm on a read operation", () => {
  it("should_ask_for_the_unfilled_path_param_and_run_the_get_without_a_body", async () => {
    const seen = vi.fn<(url: URL, body: string) => void>();
    const done = vi.fn<(answer: unknown) => void>();
    await onPage(
      <OperationForm
        operation="orders.refundRules"
        layout="row"
        submitLabel="Report"
        onDone={done}
      />,
      seen,
    );

    await page.getByRole("textbox", { name: "Order" }).fill(String(ORDER_ID));
    await page.getByRole("button", { name: "Report" }).click();

    await expect.poll(() => done.mock.calls.length).toBe(1);
    const [url, body] = seen.mock.calls.at(-1) ?? [];
    expect(url?.pathname).toBe(`/api/orders/${String(ORDER_ID)}/refund-rules`);
    expect(body).toBe("");
  });

  it("should_leave_out_params_the_page_already_filled", async () => {
    const done = vi.fn<(answer: unknown) => void>();
    await onPage(
      <OperationForm
        operation="orders.refundRules"
        input={{ path: { order: ORDER_ID } }}
        layout="row"
        submitLabel="Report"
        onDone={done}
      />,
    );

    await expect.element(page.getByRole("button", { name: "Report" })).toBeVisible();
    expect(page.getByRole("textbox", { name: "Order" }).query()).toBeNull();
    await page.getByRole("button", { name: "Report" }).click();
    await expect.poll(() => done.mock.calls.length).toBe(1);
  });
});
