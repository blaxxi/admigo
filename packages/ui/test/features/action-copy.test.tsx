import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ActionButton, OperationForm } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { gate } from "../settled";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const server = gate();
const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
  HttpResponse.json({ data: {} }),
);
const slowRefund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async () => {
  await server.passed();
  return HttpResponse.json({ data: order(ORDER_ID) });
});
const REFUND_COPY = {
  title: "Refund order {id}?",
  body: "The money goes back to the card.",
  submit: "Send refund",
  pending: "Sending refund…",
};

function orderPage(handlers: readonly RequestHandler[], overrides: ConfigOverrides = {}) {
  const admin = createTestAdmin(
    [...handlers, rules, lumen.record("orders", () => order(ORDER_ID)), lumen.list("orders", [])],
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

function labels(container: HTMLElement): string[] {
  return [...container.querySelectorAll("label")].map((label) => label.textContent.trim());
}

afterEach(async () => {
  server.open();
  await clearToasts();
});

describe("form dialog copy", () => {
  it("should_title_describe_and_name_the_form_dialog_from_the_confirm_copy", async () => {
    const { screen } = await orderPage([slowRefund], {
      operations: { "orders.refund": { confirm: REFUND_COPY } },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog", { name: "Refund order 22?" });
    await expect.element(dialog.getByText("The money goes back to the card.")).toBeVisible();
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill("Damaged");
    await dialog.getByRole("button", { name: "Send refund" }).click();

    await expect.element(dialog.getByRole("button", { name: /Sending refund…/ })).toBeVisible();
  });

  it("should_list_the_form_fields_in_the_declared_order", async () => {
    const { screen } = await orderPage([], {
      operations: { "orders.refund": { form: { order: ["reason", "amount"] } } },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeVisible();

    expect(labels(dialog.element() as HTMLElement).slice(0, 2)).toEqual(["Reason", "Amount"]);
  });

  it("should_show_the_placeholder_in_a_long_text_input", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          fields: {
            reason: {
              type: "text",
              constraints: { maxLength: 2000 },
              placeholder: "What you checked and why",
            },
          },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();

    await expect
      .element(screen.getByRole("dialog").getByPlaceholder("What you checked and why"))
      .toBeVisible();
  });

  it("should_use_the_operation_confirm_copy_in_the_action_button_dialog", async () => {
    const { screen } = await onPage(
      <ActionButton operation="orders.refund" input={{ path: { order: ORDER_ID } }} />,
      [slowRefund],
      {
        operations: {
          "orders.refund": { confirm: { ...REFUND_COPY, title: "Refund the order?" } },
        },
      },
    );

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog", { name: "Refund the order?" });
    await expect.element(dialog.getByText("The money goes back to the card.")).toBeVisible();
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill("Damaged");
    await dialog.getByRole("button", { name: "Send refund" }).click();

    await expect.element(dialog.getByRole("button", { name: /Sending refund…/ })).toBeVisible();
  });

  it("should_use_the_confirm_copy_of_an_unplaced_operation", async () => {
    const { screen } = await onPage(
      <ActionButton operation="orders.refund" input={{ path: { order: ORDER_ID } }} />,
      [slowRefund],
      {
        operations: {
          "orders.refund": {
            placement: [],
            confirm: { ...REFUND_COPY, title: "Refund the order?" },
          },
        },
      },
    );

    await screen.getByRole("button", { name: "Refund" }).click();

    const dialog = screen.getByRole("dialog", { name: "Refund the order?" });
    await expect.element(dialog.getByText("The money goes back to the card.")).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: "Send refund" })).toBeVisible();
  });

  it("should_sum_up_the_record_inside_the_dialog", async () => {
    const { screen } = await orderPage([slowRefund], {
      operations: {
        "orders.refund": {
          confirm: {
            ...REFUND_COPY,
            facts: [
              { label: "Order", value: "#{id}" },
              { label: "Status", value: "{status}" },
              { label: "Code", value: "{status|upper}" },
            ],
          },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const facts = screen.getByRole("dialog").getByRole("list", { name: "Refund order 22?" });

    await expect.element(facts.getByText("#22")).toBeVisible();
    await expect.element(facts.getByText("Paid", { exact: true })).toBeVisible();
    await expect.element(facts.getByText("PAID", { exact: true })).toBeVisible();
  });

  it("should_stack_the_dialog_facts_when_the_confirm_says_so", async () => {
    const { screen } = await orderPage([slowRefund], {
      operations: {
        "orders.refund": {
          confirm: {
            ...REFUND_COPY,
            facts: [{ label: "Order", value: "#{id}" }],
            factsLayout: "stacked",
          },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const facts = screen.getByRole("dialog").getByRole("list", { name: "Refund order 22?" });

    await expect.element(facts).toHaveAttribute("data-layout", "stacked");
  });

  it("should_show_a_fact_aside_at_the_end_of_its_value", async () => {
    const { screen } = await orderPage([slowRefund], {
      operations: {
        "orders.refund": {
          confirm: {
            ...REFUND_COPY,
            facts: [{ label: "Order", value: "#{id}", aside: "{status|upper}" }],
            factsLayout: "stacked",
          },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const fact = screen.getByRole("dialog").getByRole("listitem");

    await expect.element(fact.getByText("#22")).toBeVisible();
    await expect.element(fact.getByText("PAID")).toBeVisible();
    expect(fact.element().querySelector('[data-slot="fact-aside"]')?.textContent).toBe("PAID");
  });

  it("should_link_help_for_an_input_from_the_record", async () => {
    const { screen } = await orderPage([slowRefund], {
      operations: {
        "orders.refund": {
          fields: {
            reason: {
              helpLink: { label: "Refund policy", href: "https://help.example.test/orders/{id}" },
            },
          },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const link = screen.getByRole("dialog").getByRole("link", { name: /Refund policy/ });

    await expect.element(link).toHaveAttribute("href", "https://help.example.test/orders/22");
    await expect.element(link).toHaveAttribute("target", "_blank");
  });

  it("should_place_the_help_link_where_the_description_names_it", async () => {
    const { screen } = await orderPage([slowRefund], {
      operations: {
        "orders.refund": {
          fields: {
            reason: {
              description: "{helpLink} and paste its number.",
              helpLink: { label: "Find the order", href: "https://help.example.test/orders/{id}" },
            },
          },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const link = screen.getByRole("dialog").getByRole("link", { name: /Find the order/ });

    await expect.element(link).toBeVisible();
    expect(link.element().parentElement?.textContent).toBe("Find the order and paste its number.");
  });

  it("should_name_the_confirm_button_while_it_runs", async () => {
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={{ title: "Reindex now?", confirmLabel: "Start", pendingLabel: "Starting…" }}
      />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, async () => {
          await server.passed();
          return HttpResponse.json({ data: {} });
        }),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Start" }).click();

    await expect
      .element(screen.getByRole("alertdialog").getByRole("button", { name: /Starting…/ }))
      .toBeVisible();
  });

  it("should_name_the_operation_form_submit_while_it_runs", async () => {
    const { screen } = await onPage(
      <OperationForm
        operation="orders.refund"
        input={{ path: { order: ORDER_ID } }}
        submitLabel="Save refund"
        pendingLabel="Saving refund…"
      />,
      [slowRefund],
    );

    await screen.getByLabelText("Amount").fill("5");
    await screen.getByLabelText("Reason").fill("Damaged");
    await screen.getByRole("button", { name: "Save refund" }).click();

    await expect.element(screen.getByRole("button", { name: /Saving refund…/ })).toBeVisible();
  });
});
