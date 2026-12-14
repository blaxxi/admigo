import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { Cell, CellSurfaceScope } from "../../../src/entities/resource";
import { createTestAdmin, product } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import { formatIssue } from "../../../src/shared/i18n";
import "../../../src/app/styles/styles.css";

const UNSIGNED = "^(0|[1-9][0-9]{0,14})$";

function micros(money: Record<string, unknown> = {}, pattern = UNSIGNED) {
  return {
    resources: {
      products: {
        fields: {
          price: {
            type: "money" as const,
            money: { scale: "minor" as const, exponent: 6, encoding: "string" as const, ...money },
            constraints: { pattern },
          },
        },
      },
    },
  };
}

type Submit = (values: Record<string, unknown>) => Promise<unknown>;

function labelOf(field: FieldDef): string {
  return field.label;
}

async function renderPrice(value: unknown, surface: "list" | "record" = "list", money = {}) {
  const admin = createTestAdmin([], micros(money));
  const def = admin.resource("products").def;
  const price = def.fields.find((field) => field.name === "price");
  if (price === undefined) throw new Error("products has no price");
  return renderWithProviders(
    <CellSurfaceScope value={surface}>
      <Cell def={def} field={price} record={product(1, { price: value })} />
    </CellSurfaceScope>,
    { admin },
  );
}

async function renderForm(price: unknown, pattern = UNSIGNED) {
  const admin = createTestAdmin(
    [lumen.list("categories", [])],
    micros({}, pattern),
    {},
    undefined,
    {
      formatIssue,
    },
  );
  const onSubmit = vi.fn<Submit>(async () => undefined);
  const screen = await renderWithProviders(
    <RecordForm
      form={admin.resource("products").form("update")}
      record={product(1, { price })}
      recordId={1}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
  return { screen, onSubmit, input: screen.getByLabelText("Price") };
}

describe("micro-unit money", () => {
  it("should_show_cents_in_a_list_with_the_exact_amount_on_hover", async () => {
    const screen = await renderPrice("125437500");

    const shown = screen.getByText("$125.44");
    await expect.element(shown).toBeVisible();
    await expect.element(shown).toHaveAttribute("title", "$125.4375");
  });

  it("should_show_every_digit_in_a_list_when_the_amount_is_under_a_cent", async () => {
    const screen = await renderPrice("4200");

    await expect.element(screen.getByText("$0.0042")).toBeVisible();
  });

  it("should_show_the_exact_amount_on_a_record", async () => {
    const screen = await renderPrice("125437500", "record");

    await expect.element(screen.getByText("$125.4375")).toBeVisible();
  });

  it.each([
    ["1000000", "+$1.00"],
    ["-2000", "\u2212$0.002"],
  ])("should_sign_ledger_amount_%s_when_the_sign_is_always", async (value, text) => {
    const screen = await renderPrice(value, "list", { sign: "always" });

    await expect.element(screen.getByText(text)).toBeVisible();
  });

  it("should_edit_the_major_amount_and_send_the_exact_integer_string", async () => {
    const { screen, onSubmit, input } = await renderForm("125437500");
    await expect.element(input).toHaveValue("125.4375");

    await input.fill("1234.000001");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ price: "1234000001" });
  });

  it.each([
    ["1.2345678", "Use up to 6 decimal places"],
    ["12abc", "Enter an amount"],
    ["-5", "Enter an amount of 0 or more"],
    ["1000000000", "Enter a smaller amount"],
  ])("should_explain_why_%s_is_not_an_amount", async (typed, message) => {
    const { screen, onSubmit, input } = await renderForm("0");

    await input.fill(typed);
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.element(screen.getByText(message)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_accept_a_signed_amount_when_the_pattern_allows_a_minus", async () => {
    const { screen, onSubmit, input } = await renderForm("0", "^-?\\d+$");

    await input.fill("-25.5");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ price: "-25500000" });
  });
});
