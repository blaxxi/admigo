import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: false, required: false, type: "string" } as const;
const CARD_COUNTRY: FieldDef = { ...BASE, name: "card_country", label: "Card country" };
const ORIGIN: FieldDef = { ...BASE, name: "origin", label: "Origin", format: "country" };

async function shown(field: FieldDef, value: string) {
  const admin = createTestAdmin();
  return renderWithProviders(
    <span data-testid="value">
      <Cell
        def={admin.resource("orders").def}
        field={field}
        record={{ ...order(1), [field.name]: value }}
      />
    </span>,
    { admin },
  );
}

describe("country kind", () => {
  it("should_show_the_flag_and_name_when_a_field_is_named_like_a_country", async () => {
    const screen = await shown(CARD_COUNTRY, "DE");

    await expect.element(screen.getByTestId("value")).toHaveTextContent("Germany");
    expect(document.querySelector('[data-slot="country-flag"]')).not.toBeNull();
  });

  it("should_name_the_country_when_the_format_is_country", async () => {
    const screen = await shown(ORIGIN, "pl");

    await expect.element(screen.getByTestId("value")).toHaveTextContent("Poland");
  });

  it("should_pick_a_country_by_its_name_when_edited", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(
      <FieldInput
        id="origin"
        field={ORIGIN}
        label="Origin"
        value={null}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={onChange}
        onBlur={vi.fn()}
      />,
    );

    await screen.getByRole("combobox").click();
    await userEvent.keyboard("france");
    await screen.getByRole("option", { name: /France/u }).click();

    expect(onChange).toHaveBeenLastCalledWith("FR");
  });
});
