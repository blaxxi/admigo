import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { FieldChip } from "../../../src/entities/resource";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const STOCK = 8;
const FIELD: FieldDef = {
  name: "stock",
  label: "Stock",
  type: "integer",
  nullable: false,
  readOnly: false,
  required: false,
};
const DEF: ResourceDef = {
  name: "lamps",
  label: "Lamps",
  path: "/lamps",
  idField: "id",
  fields: [FIELD],
  operations: { list: true, get: true, create: true, update: true, delete: true },
};

const PRICE: FieldDef = {
  ...FIELD,
  name: "price",
  label: "Price",
  type: "money",
  money: { scale: "decimal", currency: "USD" },
};
const SHIPS: FieldDef = { ...FIELD, name: "ships_on", label: "Ships on", type: "date" };
const EMAIL: FieldDef = { ...FIELD, name: "email", label: "Email", type: "email" };
const TYPED: ResourceDef = { ...DEF, fields: [PRICE, SHIPS, EMAIL] };

describe("field chip", () => {
  it.each([
    { name: "price", field: PRICE, values: { price: 177.9 } },
    { name: "date", field: SHIPS, values: { ships_on: "2026-11-20" } },
  ])("should_name_the_value_instead_of_its_type_glyph_for_a_$name", async ({ field, values }) => {
    const screen = await renderWithProviders(
      <FieldChip
        def={TYPED}
        field={field}
        record={{ id: 1, ...values }}
        label={field.label ?? ""}
      />,
    );

    await expect.element(screen.getByText(field.label ?? "", { exact: true })).toBeVisible();
    expect(document.querySelector('[data-slot="field-chip"] svg')).toBeNull();
  });

  it("should_mark_an_email_with_its_icon_since_the_address_names_itself", async () => {
    await renderWithProviders(
      <FieldChip
        def={TYPED}
        field={EMAIL}
        record={{ id: 1, email: "ada@example.com" }}
        label="Email"
      />,
    );

    await expect.poll(() => document.querySelector('[data-slot="field-chip"] svg')).not.toBeNull();
  });

  it("should_name_a_plain_number_instead_of_showing_a_type_glyph", async () => {
    const screen = await renderWithProviders(
      <FieldChip def={DEF} field={FIELD} record={{ id: 1, stock: STOCK }} label="Stock" />,
    );

    await expect.element(screen.getByText("Stock", { exact: true })).toBeVisible();
    expect(document.querySelector('[data-slot="field-chip"] svg')).toBeNull();
  });
});
