import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;

function orderPage(confirm: { readonly title: string }, successMessage: string) {
  const admin = createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
      http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
        HttpResponse.json({ data: order(ORDER_ID) }),
      ),
      lumen.record("orders", () => order(ORDER_ID)),
      lumen.list("orders", [order(ORDER_ID)]),
    ],
    {
      operations: {
        "orders.refund": { input: { amount: "1", reason: "x" }, confirm, successMessage },
      },
    },
  );
  return renderShell(`/orders/${String(ORDER_ID)}`, { admin });
}

afterEach(clearToasts);

describe("action template filters", () => {
  it("should_print_the_label_of_an_enum_and_a_relation_with_the_label_filter", async () => {
    const { screen } = await orderPage(
      { title: "Refund the {status|label} order of {customer|label}?" },
      "Refunded the {status|label} order",
    );

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("alertdialog");
    await expect
      .element(dialog.getByRole("heading", { name: "Refund the Paid order of Customer 1?" }))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expectToast("Refunded the Paid order");
  });

  it("should_keep_the_raw_value_without_a_filter", async () => {
    const { screen } = await orderPage({ title: "Refund {status}?" }, "Done");

    await screen.getByRole("button", { name: "Refund" }).click();

    await expect
      .element(screen.getByRole("alertdialog").getByRole("heading", { name: "Refund paid?" }))
      .toBeVisible();
  });
});
