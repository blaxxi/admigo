import type { ConfigOverrides, FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import { axeViolations } from "../../axe";
import { createTestAdmin, customer, product } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;

const NICKNAMES = "Nicknames";
const MAX_NICKNAME = 12;
const NICKNAME_LIST: ConfigOverrides = {
  resources: {
    customers: {
      fields: {
        phone: {
          type: "list",
          label: NICKNAMES,
          nullable: false,
          constraints: {},
          items: {
            name: "nickname",
            type: "string",
            label: "Nickname",
            nullable: false,
            readOnly: false,
            required: true,
            constraints: { maxLength: MAX_NICKNAME },
          },
        },
      },
    },
  },
};
const PRICED_IN_STATUS: ConfigOverrides = {
  resources: {
    products: {
      fields: {
        price: { type: "money", money: { scale: "decimal", currencyField: "status" } },
        status: { enumValues: ["EUR", "JPY"] },
      },
    },
  },
};

function labelOf(field: FieldDef): string {
  return field.label;
}

async function nicknameForm(onSubmit: Submit, nicknames: readonly string[] = ["Ami"]) {
  const admin = createTestAdmin([], NICKNAME_LIST);
  return renderWithProviders(
    <RecordForm
      form={admin.resource("customers").form("update")}
      record={customer(1, { phone: nicknames })}
      recordId={1}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
}

function submittedOf(onSubmit: ReturnType<typeof vi.fn<Submit>>): Record<string, unknown> {
  return onSubmit.mock.calls[0]?.[0] ?? {};
}

describe("list of plain values", () => {
  it("should_add_a_typed_value_as_a_chip_when_enter_is_pressed", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await nicknameForm(onSubmit);

    await screen.getByLabelText(NICKNAMES).fill("Mara");
    await userEvent.keyboard("{Enter}");
    await screen.getByLabelText(NICKNAMES).fill("Ami");
    await userEvent.keyboard("{Enter}");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedOf(onSubmit)["phone"]).toEqual(["Ami", "Mara"]);
  });

  it("should_remove_a_chip_with_its_button_and_the_last_one_with_backspace", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await nicknameForm(onSubmit, ["Ami", "Mara", "Lu"]);

    await screen.getByRole("button", { name: "Remove Ami" }).click();
    await screen.getByLabelText(NICKNAMES).click();
    await userEvent.keyboard("{Backspace}");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedOf(onSubmit)["phone"]).toEqual(["Mara"]);
  });

  it("should_show_the_item_rule_a_value_breaks", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await nicknameForm(onSubmit, []);

    await screen.getByLabelText(NICKNAMES).fill("A nickname far too long");
    await userEvent.keyboard("{Enter}");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.element(screen.getByText(/<=12 characters/)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_have_no_accessibility_violations", async () => {
    await nicknameForm(
      vi.fn<Submit>(async () => undefined),
      ["Ami", "Mara"],
    );

    expect(await axeViolations()).toEqual([]);
  });
});

describe("money in a currency another field holds", () => {
  function pricedForm(price: number) {
    const admin = createTestAdmin([lumen.list("categories", [])], PRICED_IN_STATUS);
    return renderWithProviders(
      <RecordForm
        form={admin.resource("products").form("update")}
        record={product(1, { status: "EUR", price })}
        recordId={1}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn<Submit>(async () => undefined)}
      />,
      { admin },
    );
  }

  it("should_follow_the_currency_field_while_editing", async () => {
    const screen = await pricedForm(12);

    const price = screen.getByLabelText("Price");
    await expect.element(price).toHaveValue("12.00");
    expect(price.element().closest('[data-slot="field-shell"]')?.textContent).toContain("€");

    await screen.getByRole("button", { name: "JPY" }).click();

    await expect.element(price).toHaveValue("12");
    expect(price.element().closest('[data-slot="field-shell"]')?.textContent).toContain("¥");
  });

  it("should_keep_an_exact_amount_finer_than_the_new_currency", async () => {
    const screen = await pricedForm(12.5);

    await screen.getByRole("button", { name: "JPY" }).click();

    await expect.element(screen.getByLabelText("Price")).toHaveValue("12.5");
  });
});
