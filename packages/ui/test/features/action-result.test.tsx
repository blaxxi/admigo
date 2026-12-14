import { http, HttpResponse } from "msw";
import type { ConfigOverrides } from "@admigo/core";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ActionButton, OperationForm } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const SECRET = "shown-once-demo-secret";
const REFUND = { amount: 12.5, reason: "Damaged in transit" };
const WARNING = { title: "Copy it now", body: "If it is lost, revoke it and issue a new one." };

const issued = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
  HttpResponse.json({ data: { key: SECRET } }),
);
const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
  HttpResponse.json({ data: {} }),
);

function overrides(
  result: Record<string, unknown>,
  own: Record<string, unknown> = {},
): ConfigOverrides {
  return { operations: { "orders.refund": { result: { path: "data.key", ...result }, ...own } } };
}

function onPage(
  element: ReactNode,
  result: Record<string, unknown> = {},
  own: Record<string, unknown> = {},
) {
  return renderShell("/desk", {
    admin: createTestAdmin([issued, rules, ...emptyLists()], overrides(result, own)),
    pages: [{ path: "/desk", element }],
  });
}

function issueButton(): ReactNode {
  return (
    <ActionButton
      operation="orders.refund"
      input={{ path: { order: ORDER_ID }, body: REFUND }}
      label="Issue token"
      confirm={false}
    />
  );
}

function resultDialog() {
  return page.getByRole("dialog");
}

afterEach(clearToasts);

describe("operation results", () => {
  it("should_show_the_result_when_an_action_button_runs_the_operation", async () => {
    const { screen } = await onPage(issueButton());

    await screen.getByRole("button", { name: "Issue token" }).click();

    await expect.element(resultDialog().getByText(SECRET)).toBeVisible();
    await expect.element(resultDialog().getByRole("button", { name: "Copy" })).toBeVisible();
  });

  it("should_show_the_result_of_an_operation_placed_nowhere", async () => {
    const { screen } = await onPage(issueButton(), {}, { placement: [] });

    await screen.getByRole("button", { name: "Issue token" }).click();

    await expect.element(resultDialog().getByText(SECRET)).toBeVisible();
  });

  it("should_send_the_fixed_input_of_an_operation_placed_nowhere", async () => {
    const sent: unknown[] = [];
    const recorded = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: { key: SECRET } });
    });
    await renderShell("/desk", {
      admin: createTestAdmin([recorded, rules, ...emptyLists()], {
        operations: { "orders.refund": { placement: [], input: { reason: "fixed" } } },
      }),
      pages: [
        {
          path: "/desk",
          element: (
            <ActionButton
              operation="orders.refund"
              input={{ path: { order: ORDER_ID } }}
              label="Refund now"
            />
          ),
        },
      ],
    });

    await page.getByRole("button", { name: "Refund now" }).click();
    const dialog = page.getByRole("dialog");
    expect(dialog.getByLabelText(/^Reason/).query()).toBeNull();
    await dialog.getByLabelText(/^Amount/).fill("3");
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => sent).toEqual([{ amount: 3, reason: "fixed" }]);
  });

  it("should_show_the_result_when_an_operation_form_submits", async () => {
    const { screen } = await onPage(
      <OperationForm operation="orders.refund" input={{ path: { order: ORDER_ID } }} />,
    );

    await screen.getByLabelText(/^Amount/).fill(String(REFUND.amount));
    await screen.getByLabelText(/^Reason/).fill(REFUND.reason);
    await screen.getByRole("button", { name: "Refund" }).click();

    await expect.element(resultDialog().getByText(SECRET)).toBeVisible();
  });

  it("should_warn_and_keep_a_shown_once_result_open_until_done", async () => {
    const { screen } = await onPage(issueButton(), { once: true, warning: WARNING });

    await screen.getByRole("button", { name: "Issue token" }).click();
    await expect.element(resultDialog().getByText(WARNING.title)).toBeVisible();
    await expect.element(resultDialog().getByText(WARNING.body)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(document.body, { position: { x: 4, y: 4 } });

    await expect.element(resultDialog().getByText(SECRET)).toBeVisible();
    await resultDialog().getByRole("button", { name: "Done" }).click();
    await expect.element(resultDialog()).not.toBeInTheDocument();
  });

  it("should_keep_a_shown_once_result_open_on_escape_from_the_record_header", async () => {
    const admin = createTestAdmin(
      [
        issued,
        rules,
        lumen.record("orders", () => order(ORDER_ID)),
        lumen.list("orders", [order(ORDER_ID)]),
      ],
      {
        operations: {
          "orders.refund": {
            input: { amount: "1", reason: "x" },
            result: { path: "data.key", once: true },
          },
        },
      },
    );
    const { screen } = await renderShell(`/orders/${String(ORDER_ID)}`, { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();
    await expect.element(resultDialog().getByText(SECRET)).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect.element(resultDialog().getByText(SECRET)).toBeVisible();
    await expect.element(resultDialog().getByText(/won’t be shown again/)).toBeVisible();
  });
});
