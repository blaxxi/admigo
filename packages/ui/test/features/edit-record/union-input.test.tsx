import type { FieldDef } from "@admigo/core";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { createTestAdmin } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BONUS: FieldDef = {
  name: "bonus",
  label: "Bonus",
  type: "json",
  nullable: true,
  readOnly: false,
  required: false,
  union: {
    discriminator: "type",
    variants: [],
    variantsFrom: { operationId: "categories.index" },
  },
};
const TYPES = [
  { name: "percent", label: "Percent off", fields: [{ name: "percent", type: "integer" }] },
  { name: "report", label: "Free report", fields: [{ name: "provider", type: "string" }] },
];

function Bonus({ onChange }: { readonly onChange: (value: unknown) => void }) {
  const [value, setValue] = useState<unknown>(null);
  return (
    <FieldInput
      id="bonus"
      field={BONUS}
      label="Bonus"
      value={value}
      invalid={false}
      describedBy={undefined}
      compact={false}
      enumLabel={String}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      onBlur={vi.fn()}
    />
  );
}

describe("union input", () => {
  it("should_load_the_variants_and_edit_the_fields_of_the_picked_one", async () => {
    const onChange = vi.fn();
    const admin = createTestAdmin([lumen.list("categories", TYPES)]);
    const screen = await renderWithProviders(<Bonus onChange={onChange} />, { admin });

    await screen.getByRole("button", { name: "Free report" }).click();
    await screen.getByRole("textbox", { name: "Provider" }).fill("cedar");

    expect(onChange).toHaveBeenLastCalledWith({ type: "report", provider: "cedar" });
  });
});
