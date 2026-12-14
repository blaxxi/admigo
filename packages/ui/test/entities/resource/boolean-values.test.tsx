import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const FLAG: FieldDef = {
  name: "is_accessory",
  label: "Accessory",
  type: "boolean",
  nullable: true,
  readOnly: false,
  required: false,
};
const LABELLED: FieldDef = { ...FLAG, enumLabels: { true: "Accessory", false: "Base product" } };

async function shown(field: FieldDef, ...values: readonly unknown[]): Promise<string[]> {
  const admin = createTestAdmin();
  const screen = await renderWithProviders(
    <>
      {values.map((value, index) => (
        <span key={index} data-testid={`cell-${String(index)}`}>
          <Cell
            def={admin.resource("orders").def}
            field={field}
            record={{ ...order(1), [field.name]: value }}
          />
        </span>
      ))}
    </>,
    { admin },
  );
  await expect.element(screen.getByTestId("cell-0")).toBeInTheDocument();
  return values.map(
    (_, index) => screen.getByTestId(`cell-${String(index)}`).element().textContent,
  );
}

describe("boolean values", () => {
  it("should_say_no_when_the_value_is_false", async () => {
    expect(await shown(FLAG, false)).toEqual(["No"]);
  });

  it("should_tell_false_from_a_missing_value", async () => {
    const [missing, no] = await shown(FLAG, null, false);

    expect(missing).not.toBe(no);
  });

  it("should_use_the_declared_labels_when_the_field_has_enum_labels", async () => {
    expect(await shown(LABELLED, false, true)).toEqual(["Base product", "Accessory"]);
  });

  it("should_offer_any_yes_and_no_when_a_nullable_boolean_is_edited", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(
      <FieldInput
        id="flag"
        field={FLAG}
        value={null}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={onChange}
        onBlur={vi.fn()}
      />,
    );

    await expect
      .element(screen.getByRole("button", { name: "Any" }))
      .toHaveAttribute("aria-pressed", "true");
    await screen.getByRole("button", { name: "No" }).click();

    expect(onChange).toHaveBeenLastCalledWith(false);
  });
});
