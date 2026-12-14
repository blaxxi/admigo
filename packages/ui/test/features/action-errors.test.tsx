import { AdminError } from "@admigo/core";
import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ActionButton, OperationForm } from "../../src";
import type { ActionFinished } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { clearToasts, expectToast, toastTitle } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const CONFLICT = 409;
const SERVER_ERROR = 500;
const REASON = "Damaged in transit";
const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
  HttpResponse.json({ data: {} }),
);

function failingRefund(status: number, body: Record<string, unknown>, sent: unknown[] = []) {
  return http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
    sent.push(await request.json());
    return HttpResponse.json(body, { status });
  });
}

function orderPage(handlers: readonly RequestHandler[], overrides: ConfigOverrides = {}) {
  const admin = createTestAdmin(
    [
      ...handlers,
      rules,
      lumen.record("orders", () => order(ORDER_ID, { total: 12, notes: "Late delivery" })),
      lumen.list("orders", [order(ORDER_ID)]),
    ],
    overrides,
  );
  return renderShell(`/orders/${ORDER_ID}`, { admin });
}

function onPage(
  element: ReactNode,
  handlers: readonly RequestHandler[],
  overrides: ConfigOverrides = {},
) {
  return renderShell("/desk", {
    admin: createTestAdmin([...handlers, rules, ...emptyLists()], overrides),
    pages: [{ path: "/desk", element }],
  });
}

afterEach(clearToasts);

describe("action failures in an open form", () => {
  it("should_keep_the_dialog_open_with_the_copy_of_the_status_and_code", async () => {
    const { screen } = await orderPage(
      [failingRefund(CONFLICT, { error: "already_refunded", message: "Refunded" })],
      {
        operations: {
          "orders.refund": {
            errors: {
              "409": "Someone changed this order.",
              "409:already_refunded": "Order {id} was already refunded.",
            },
          },
        },
      },
    );

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill(REASON);
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect
      .element(dialog.getByRole("alert").getByText("Order 22 was already refunded."))
      .toBeVisible();
    await expect.element(dialog.getByLabelText(/^Reason/)).toHaveValue(REASON);
  });

  it("should_show_the_server_message_when_no_copy_matches", async () => {
    const { screen } = await orderPage([
      failingRefund(CONFLICT, { message: "The order is locked by an export" }),
    ]);

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill(REASON);
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect
      .element(dialog.getByRole("alert").getByText("The order is locked by an export"))
      .toBeVisible();
  });

  it("should_reload_the_record_and_keep_the_typed_input", async () => {
    const sent: unknown[] = [];
    let version = 1;
    const admin = createTestAdmin(
      [
        http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
          sent.push(await request.json());
          return sent.length === 1
            ? HttpResponse.json({ error: "stale" }, { status: CONFLICT })
            : HttpResponse.json({ data: order(ORDER_ID) });
        }),
        rules,
        lumen.record("orders", () => order(ORDER_ID, { total: version })),
        lumen.list("orders", [order(ORDER_ID)]),
      ],
      {
        operations: {
          "orders.refund": {
            input: { amount: "$record.total" },
            errors: { "409:stale": { message: "The order changed meanwhile.", reload: true } },
          },
        },
      },
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Reason/).fill(REASON);
    await dialog.getByRole("button", { name: "Refund" }).click();
    await expect.element(dialog.getByText("The order changed meanwhile.")).toBeVisible();
    version = 2;
    await dialog.getByRole("button", { name: "Load current version" }).click();
    await expect.element(dialog.getByText("The order changed meanwhile.")).not.toBeInTheDocument();
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect
      .poll(() => sent)
      .toEqual([
        { amount: 1, reason: REASON },
        { amount: 2, reason: REASON },
      ]);
  });

  it("should_use_the_operation_copy_in_an_operation_form", async () => {
    const { screen } = await onPage(
      <OperationForm operation="orders.refund" input={{ path: { order: ORDER_ID } }} />,
      [failingRefund(SERVER_ERROR, { message: "Boom" })],
      { operations: { "orders.refund": { placement: [], errors: { "500": "Not saved." } } } },
    );

    await screen.getByLabelText("Amount").fill("5");
    await screen.getByLabelText("Reason").fill(REASON);
    await screen.getByRole("button", { name: "Refund" }).click();

    await expect.element(screen.getByRole("alert").getByText("Not saved.")).toBeVisible();
    await expect.element(screen.getByLabelText("Reason")).toHaveValue(REASON);
  });

  it("should_keep_the_action_button_dialog_open_on_failure", async () => {
    const finished: ActionFinished[] = [];
    const { screen } = await onPage(
      <ActionButton
        operation="orders.refund"
        input={{ path: { order: ORDER_ID } }}
        onFinished={(end) => finished.push(end)}
      />,
      [failingRefund(CONFLICT, { error: "already_refunded" })],
      {
        operations: {
          "orders.refund": { errors: { "409:already_refunded": "Already refunded." } },
        },
      },
    );

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill(REASON);
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.element(dialog.getByRole("alert").getByText("Already refunded.")).toBeVisible();
    expect(finished).toEqual([
      expect.objectContaining({ ok: false, message: "Already refunded." }),
    ]);
    expect(finished[0]?.error).toBeInstanceOf(AdminError);
    expect(finished[0]?.error?.code).toBe("already_refunded");
  });
});

describe("action failures in a confirm dialog", () => {
  it("should_keep_the_confirm_open_with_the_copy", async () => {
    const { screen } = await orderPage([failingRefund(CONFLICT, { error: "already_refunded" })], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          errors: { "409:already_refunded": "Order {id} was already refunded." },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const confirm = screen.getByRole("alertdialog");
    await confirm.getByRole("button", { name: "Refund" }).click();

    await expect
      .element(confirm.getByRole("alert").getByText("Order 22 was already refunded."))
      .toBeVisible();
  });
});

describe("action failures without a dialog", () => {
  it("should_toast_the_server_message_beside_the_failure", async () => {
    const finished: ActionFinished[] = [];
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={false}
        onFinished={(end) => finished.push(end)}
      />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ message: "A reindex is already running" }, { status: CONFLICT }),
        ),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expectToast("Couldn’t run Reindex");
    await expect.element(page.getByText("A reindex is already running")).toBeVisible();
    expect(finished).toEqual([
      expect.objectContaining({ ok: false, message: "A reindex is already running" }),
    ]);
  });

  it("should_show_the_failure_next_to_the_button_when_feedback_is_inline", async () => {
    const { screen } = await onPage(
      <ActionButton operation="products.reindex" confirm={false} feedback="inline" />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
          HttpResponse.json({ message: "A reindex is already running" }, { status: CONFLICT }),
        ),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect
      .element(screen.getByRole("alert").getByText("A reindex is already running"))
      .toBeVisible();
    expect(toastTitle()).toBeNull();
  });
});
