import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, product } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const MINOR_EUR = {
  resources: {
    products: {
      fields: {
        price: { type: "money" as const, money: { scale: "minor" as const, currency: "EUR" } },
      },
    },
  },
};
const CENTS = 1999;

type Submit = (values: Record<string, unknown>) => Promise<unknown>;

function labelOf(field: FieldDef): string {
  return field.label;
}

describe("minor unit money", () => {
  it("should_show_minor_units_as_the_major_amount_in_the_field_currency", async () => {
    const admin = createTestAdmin([], MINOR_EUR);
    const def = admin.resource("products").def;
    const price = def.fields.find((field) => field.name === "price");
    if (price === undefined) throw new Error("products has no price");

    const screen = await renderWithProviders(
      <Cell def={def} field={price} record={product(1, { price: CENTS })} />,
      { admin },
    );

    await expect.element(screen.getByText("€19.99")).toBeVisible();
  });

  it("should_edit_the_major_amount_and_send_minor_units", async () => {
    const admin = createTestAdmin([lumen.list("categories", [])], MINOR_EUR);
    const resource = admin.resource("products");
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("update")}
        record={product(1, { price: CENTS })}
        recordId={1}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={onSubmit}
      />,
      { admin },
    );
    const input = screen.getByLabelText("Price");
    await expect.element(input).toHaveValue("19.99");
    await expect.element(screen.getByText("€", { exact: true })).toBeVisible();

    await input.fill("25.5");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ price: 2550 });
  });
});
