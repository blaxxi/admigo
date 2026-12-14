import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { ListInput } from "../../../src/features/edit-record/ui/list-input";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: false, readOnly: false, required: false };

function listField(items: string): FieldDef {
  return {
    ...BASE,
    name: "licenseClasses",
    label: "License Classes",
    type: "list",
    items: { ...BASE, name: "licenseClasses", label: items, type: "string" },
  };
}

async function placeholder(field: FieldDef, label: string): Promise<string | null> {
  const screen = await renderWithProviders(
    <ListInput
      id="classes"
      field={field}
      label={label}
      value={[]}
      invalid={false}
      describedBy={undefined}
      compact={false}
      enumLabel={String}
      onChange={() => undefined}
      onBlur={() => undefined}
    />,
  );
  return screen.container.querySelector("input")?.getAttribute("placeholder") ?? null;
}

describe("list input placeholder", () => {
  it("should_name_the_value_by_the_field_label_when_the_items_repeat_the_schema_name", async () => {
    expect(await placeholder(listField("License Classes"), "License classes")).toBe(
      "Add license classes…",
    );
  });

  it("should_name_the_value_by_the_field_label_when_the_items_have_a_generic_name", async () => {
    expect(await placeholder(listField("Item"), "Phones")).toBe("Add phones…");
  });

  it("should_name_the_value_by_its_own_item_label", async () => {
    expect(await placeholder(listField("Certificate"), "Certificates")).toBe("Add certificate…");
  });
});

describe("phone list input", () => {
  const phones: FieldDef = {
    ...BASE,
    name: "phones",
    label: "Phones",
    type: "list",
    items: { ...BASE, name: "phone", label: "Phone", type: "string" },
  };

  it("should_show_listed_phones_as_formatted_numbers_and_store_typed_ones_in_full", async () => {
    const changes: unknown[] = [];
    const screen = await renderWithProviders(
      <ListInput
        id="phones"
        field={phones}
        label="Phones"
        value={["+16466976209"]}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={(next) => changes.push(next)}
        onBlur={() => undefined}
      />,
    );

    await expect.element(screen.getByText("(646) 697-6209")).toBeVisible();
    await screen.getByRole("combobox").fill("(312) 631-7564");
    await userEvent.keyboard("{Enter}");

    expect(changes.at(-1)).toEqual(["+16466976209", "+13126317564"]);
  });
});
