import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { Locator } from "vitest/browser";
import { act } from "../act";
import { FormProvider, useForm } from "react-hook-form";
import { ActionButton, Dialog, FormField, OperationForm } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { gate } from "../settled";
import { tokenColor } from "../tokens";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const server = gate();
const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
  HttpResponse.json({ data: {} }),
);

function refunds(sent: unknown[]) {
  return http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
    sent.push(await request.json());
    return HttpResponse.json({ data: order(ORDER_ID) });
  });
}

function orderPage(handlers: readonly RequestHandler[], overrides: ConfigOverrides = {}) {
  const admin = createTestAdmin(
    [
      ...handlers,
      rules,
      lumen.record("orders", () => order(ORDER_ID, { status: "shipped" })),
      lumen.list("orders", []),
    ],
    overrides,
  );
  return renderShell(`/orders/${ORDER_ID}`, { admin });
}

function onPage(
  element: ReactNode,
  handlers: readonly RequestHandler[] = [],
  overrides: ConfigOverrides = {},
) {
  return renderShell("/desk", {
    admin: createTestAdmin([...handlers, rules, ...emptyLists()], overrides),
    pages: [{ path: "/desk", element }],
  });
}

async function hoverReason(button: Locator): Promise<void> {
  const trigger = button.element().closest<HTMLElement>('[data-slot="denied"]');
  if (trigger === null) throw new Error("The disabled button has no reason.");
  await act(() => userEvent.hover(trigger));
}

afterEach(async () => {
  server.open();
  await clearToasts();
});

describe("placed action availability", () => {
  it("should_show_a_disabled_action_with_its_reason", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          disabledWhen: { field: "status", op: "eq", value: "shipped" },
          disabledReason: "Order {id} has shipped",
        },
      },
    });

    const refund = screen.getByRole("button", { name: "Refund" });
    await expect.element(refund).toBeDisabled();
    await hoverReason(refund);

    await expect.element(screen.getByText("Order 22 has shipped")).toBeVisible();
  });

  it("should_ask_first_only_for_the_destructive_variant", async () => {
    const sent: unknown[] = [];
    const { screen } = await orderPage([refunds(sent)], {
      operations: {
        "orders.refund": {
          destructive: false,
          input: { amount: "1" },
          variants: [
            { label: "Refund as late", input: { reason: "late" } },
            { label: "Refund as broken", input: { reason: "broken" }, destructive: true },
          ],
        },
      },
    });

    await screen.getByRole("button", { name: "Refund as late" }).click();
    await expect.poll(() => sent).toEqual([{ amount: "1", reason: "late" }]);
    await screen.getByRole("button", { name: "More actions" }).click();
    await screen.getByRole("menuitem", { name: "Refund as broken" }).click();

    const confirm = screen
      .getByRole("alertdialog")
      .getByRole("button", { name: "Refund as broken" });
    await expect.element(confirm).toBeVisible();
    expect(getComputedStyle(confirm.element()).color).toBe(tokenColor("--destructive-foreground"));
  });

  it("should_disable_a_variant_by_its_own_rule_and_say_why_in_the_menu", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          input: { amount: "1" },
          variants: [
            { label: "Refund as late", input: { reason: "late" } },
            {
              label: "Refund as broken",
              input: { reason: "broken" },
              disabledWhen: { field: "status", op: "eq", value: "shipped" },
              disabledReason: "Shipped orders are not broken",
            },
          ],
        },
      },
    });

    await screen.getByRole("button", { name: "More actions" }).click();
    const item = screen.getByRole("menuitem", { name: /Refund as broken/ });

    await expect.element(item).toHaveAttribute("aria-disabled", "true");
    await expect.element(item.getByText("Shipped orders are not broken")).toBeVisible();
  });

  it("should_keep_a_menu_placed_action_in_more_actions_styled_destructive", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          placement: ["menu"],
          input: { amount: "1" },
          variants: [{ label: "Refund in full", input: { reason: "full" }, destructive: true }],
        },
      },
    });

    await screen.getByRole("button", { name: "More actions" }).click();
    const item = screen.getByRole("menuitem", { name: "Refund in full" });

    await expect.element(item).toHaveAttribute("data-variant", "destructive");
    expect(document.querySelector('[data-slot="record-actions"]')?.textContent).not.toContain(
      "Refund in full",
    );
  });

  it("should_head_a_variant_menu_and_show_each_hint_beside_its_name", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          menu: "Refund as",
          menuHeading: "Reason",
          input: { amount: "1" },
          variants: [
            { label: "Late", hint: "LT", input: { reason: "late" } },
            { label: "Broken", hint: "BR", input: { reason: "broken" }, destructive: true },
          ],
        },
      },
    });

    await screen.getByRole("button", { name: "Refund as" }).click();

    const menu = screen.getByRole("menu");
    await expect.element(menu.getByText("Reason")).toBeVisible();
    await expect.element(menu.getByRole("menuitem", { name: "Late LT" })).toBeVisible();
    await expect
      .element(menu.getByRole("group", { name: "Reason" }).getByRole("menuitem"))
      .toHaveLength(2);
    await expect
      .element(menu.getByRole("menuitem", { name: "Broken BR" }))
      .toHaveAttribute("data-variant", "destructive");
  });
});

describe("ActionButton availability", () => {
  it("should_stay_disabled_with_its_reason", async () => {
    const { screen } = await onPage(
      <ActionButton operation="products.reindex" disabled disabledReason="Pick a catalog first" />,
    );

    const button = screen.getByRole("button", { name: "Reindex" });
    await expect.element(button).toBeDisabled();
    await hoverReason(button);

    await expect.element(screen.getByText("Pick a catalog first")).toBeVisible();
  });

  it("should_name_itself_with_the_pending_label_while_running", async () => {
    const { screen } = await onPage(
      <ActionButton operation="products.reindex" confirm={false} pendingLabel="Reindexing…" />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, async () => {
          await server.passed();
          return HttpResponse.json({ data: {} });
        }),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.element(screen.getByRole("button", { name: /Reindexing…/ })).toBeDisabled();
  });
});

describe("ActionButton gates and status", () => {
  it("should_say_what_is_running_in_its_own_status_line", async () => {
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={false}
        pendingText="Reindexing the catalog…"
      />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, async () => {
          await server.passed();
          return HttpResponse.json({ data: {} });
        }),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect
      .element(screen.getByRole("status").filter({ hasText: "Reindexing the catalog…" }))
      .toBeVisible();
    server.open();
    await expect.element(screen.getByRole("button", { name: "Reindex" })).toBeEnabled();
    await expect.element(screen.getByText("Reindexing the catalog…")).not.toBeInTheDocument();
  });

  it("should_show_the_page_check_and_skip_the_run_when_it_fails", async () => {
    const sent: unknown[] = [];
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={false}
        validate={() => "Choose at least one page."}
      />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () => {
          sent.push(true);
          return HttpResponse.json({ data: {} });
        }),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect
      .element(screen.getByRole("alert").filter({ hasText: "Choose at least one page." }))
      .toBeVisible();
    expect(sent).toEqual([]);
  });

  it("should_show_the_page_check_as_a_danger_callout_when_asked", async () => {
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={false}
        validate={() => "Choose at least one page."}
        validateAs="callout"
      />,
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    const note = screen.getByRole("alert").filter({ hasText: "Choose at least one page." });
    await expect.element(note).toBeVisible();
    expect(note.element().closest("[data-tone]")?.getAttribute("data-tone")).toBe("danger");
  });

  it("should_run_once_the_page_check_passes", async () => {
    const sent: unknown[] = [];
    const { screen } = await onPage(
      <ActionButton operation="products.reindex" confirm={false} validate={() => undefined} />,
      [
        http.post(`${LUMEN_BASE_URL}/products/reindex`, () => {
          sent.push(true);
          return HttpResponse.json({ data: {} });
        }),
      ],
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.poll(() => sent).toEqual([true]);
  });
});

function ChecksumForm({ sent }: { readonly sent: unknown[] }) {
  const form = useForm({ defaultValues: { checksum: "" } });
  return (
    <FormProvider {...form}>
      <FormField name="checksum" field={{ type: "string", label: "Checksum", required: true }} />
      <ActionButton
        operation="products.reindex"
        confirm={false}
        validateForm
        onFinished={() => sent.push(true)}
      />
    </FormProvider>
  );
}

describe("ActionButton in a custom form", () => {
  it("should_check_the_required_fields_of_its_form_before_it_runs", async () => {
    const sent: unknown[] = [];
    const { screen } = await onPage(<ChecksumForm sent={sent} />, [
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () => HttpResponse.json({ data: {} })),
    ]);

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.element(screen.getByLabelText("Checksum")).toHaveAttribute("aria-invalid", "true");
    expect(sent).toEqual([]);
    await screen.getByLabelText("Checksum").fill("abc123");
    await screen.getByRole("button", { name: "Reindex" }).click();
    await expect.poll(() => sent).toEqual([true]);
  });
});

describe("Dialog trigger availability", () => {
  it("should_keep_a_disabled_trigger_visible_with_its_reason", async () => {
    const { screen } = await onPage(
      <Dialog title="Review" trigger="Review as source" disabled disabledReason="Unsafe link">
        <p>Body</p>
      </Dialog>,
    );

    const trigger = screen.getByRole("button", { name: "Review as source" });
    await expect.element(trigger).toBeDisabled();
    await hoverReason(trigger);

    await expect.element(screen.getByText("Unsafe link")).toBeVisible();
  });
});

describe("submit gates", () => {
  it("should_word_the_change_hint_from_the_operation", async () => {
    const { screen } = await onPage(
      <OperationForm
        operation="orders.refund"
        input={{ path: { order: ORDER_ID } }}
        values={{ amount: 5, reason: "Late" }}
      />,
      [],
      {
        operations: {
          "orders.refund": { form: { submitWhen: "changed", dirtyHint: "Unsaved changes" } },
        },
      },
    );
    await screen.getByLabelText("Reason").fill("Broken");

    await expect.element(screen.getByText("Unsaved changes")).toBeVisible();
  });

  it("should_keep_save_disabled_until_a_prefilled_value_changes", async () => {
    const { screen } = await onPage(
      <OperationForm
        operation="orders.refund"
        input={{ path: { order: ORDER_ID } }}
        values={{ amount: 5, reason: "Late" }}
        submitWhen="changed"
      />,
    );

    const save = screen.getByRole("button", { name: "Refund" });
    await expect.element(save).toBeDisabled();
    await screen.getByLabelText("Reason").fill("Broken");

    await expect.element(save).toBeEnabled();
    await expect.element(screen.getByText("Changed: Reason")).toBeVisible();
  });

  it("should_keep_the_dialog_submit_disabled_until_the_form_is_valid", async () => {
    const { screen } = await orderPage([], {
      operations: { "orders.refund": { form: { submitWhen: "valid" } } },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    const submit = dialog.getByRole("button", { name: "Refund" });
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeVisible();
    await expect.element(submit).toBeDisabled();
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill("Damaged");

    await expect.element(submit).toBeEnabled();
  });

  it("should_enable_the_dialog_submit_once_the_operation_submit_rule_holds", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": { form: { submitWhen: { when: { field: "amount", op: "notEmpty" } } } },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    const submit = dialog.getByRole("button", { name: "Refund" });
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeVisible();
    await expect.element(submit).toBeDisabled();
    await dialog.getByLabelText(/^Amount/).fill("5");

    await expect.element(submit).toBeEnabled();
  });

  it("should_word_the_summary_and_a_field_error_with_the_operation_copy", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          errors: { "422": "Review the highlighted fields." },
          fields: { amount: { messages: { required: "Enter an amount to refund." } } },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.element(dialog.getByText("Review the highlighted fields.")).toBeVisible();
    await expect.element(dialog.getByText("Enter an amount to refund.")).toBeVisible();
  });

  it("should_show_the_summary_only_after_the_server_refuses_when_it_is_server_only", async () => {
    const refused = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json(
        { message: "Invalid.", errors: { amount: ["Refund at most the order total."] } },
        { status: 422 },
      ),
    );
    const { screen } = await orderPage([refused], {
      operations: {
        "orders.refund": {
          errors: { "422": "Review the highlighted fields." },
          form: { errorSummary: "server" },
          fields: { amount: { messages: { required: "Enter an amount to refund." } } },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.element(dialog.getByText("Enter an amount to refund.")).toBeVisible();
    await expect
      .element(dialog.getByText("Review the highlighted fields."))
      .not.toBeInTheDocument();
    await dialog.getByLabelText(/^Amount/).fill("500");
    await dialog.getByLabelText(/^Reason/).fill("Damaged");
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.element(dialog.getByText("Refund at most the order total.")).toBeVisible();
    await expect.element(dialog.getByText("Review the highlighted fields.")).toBeVisible();
  });
});
