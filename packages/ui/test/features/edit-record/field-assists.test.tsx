import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { FieldAssist } from "../../../src/features/edit-record/ui/field-assist";
import { createTestAdmin, customer } from "../../factories";
import { lumen } from "../../msw/lumen";
import { controlHeight, heightOf } from "../../control-scale";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const TITLE: FieldDef = {
  name: "title",
  label: "Title",
  type: "string",
  nullable: true,
  readOnly: false,
  required: false,
  suggestFrom: "suggested_title",
  defaultFrom: "default_title",
  overriddenFrom: "title_overridden",
  warningsFrom: "title_warnings",
};
const RECORD = {
  id: 1,
  title: "Custom title",
  suggested_title: "Walnut Shelf 2019",
  default_title: "Walnut Shelf",
  title_overridden: true,
  title_warnings: ["Longer than 60 characters"],
};

function assist(onChange = vi.fn(), onFill = vi.fn()) {
  return renderWithProviders(
    <FieldAssist
      field={TITLE}
      record={RECORD}
      value="Custom title"
      onChange={onChange}
      onFill={onFill}
    />,
  );
}

describe("field assists", () => {
  it("should_use_the_suggestion_when_its_button_is_pressed", async () => {
    const onChange = vi.fn();
    const screen = await assist(onChange);

    await screen.getByRole("button", { name: /Use/u }).click();

    expect(onChange).toHaveBeenLastCalledWith("Walnut Shelf 2019");
  });

  it("should_send_null_when_the_value_is_reset_to_its_default", async () => {
    const onChange = vi.fn();
    const screen = await assist(onChange);

    await expect.element(screen.getByText(/Walnut Shelf$/u)).toBeVisible();
    await screen.getByRole("button", { name: "Reset to default" }).click();

    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("should_draw_the_use_and_reset_links_as_text_not_as_controls", async () => {
    const screen = await assist();

    const line = screen.getByText(/Walnut Shelf$/u);
    await expect.element(line).toBeVisible();
    for (const name of [/Use/u, "Reset to default"]) {
      const link = screen.getByRole("button", { name }).element();
      const style = getComputedStyle(link);
      const borders =
        Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
      expect(heightOf(link) - borders).toBe(heightOf(line.element()));
    }
  });

  it("should_list_the_warnings_for_the_value", async () => {
    const screen = await assist();

    await expect.element(screen.getByText("Longer than 60 characters")).toBeVisible();
  });
});

function copyFrom(
  admin = createTestAdmin([lumen.list("customers", [customer(7, { name: "Ada Lovelace" })])]),
  onFill = vi.fn(),
) {
  return renderWithProviders(
    <FieldAssist
      field={{
        ...TITLE,
        suggestFrom: undefined,
        defaultFrom: undefined,
        warningsFrom: undefined,
        overriddenFrom: undefined,
        fillFrom: {
          resource: "customers",
          fields: { contact_name: "name", contact_email: "email" },
        },
      }}
      record={{}}
      value={null}
      onChange={vi.fn()}
      onFill={onFill}
    />,
    { admin },
  );
}

describe("copy from another record", () => {
  it("should_fill_the_mapped_fields_from_the_picked_record", async () => {
    const onFill = vi.fn();
    const screen = await copyFrom(undefined, onFill);

    await screen.getByRole("button", { name: "Copy from…" }).click();
    await screen.getByRole("option", { name: /Ada Lovelace/u }).click();

    expect(onFill).toHaveBeenLastCalledWith(
      expect.objectContaining({ contact_name: "Ada Lovelace" }),
    );
  });

  it("should_size_the_copy_from_button_to_the_control_height", async () => {
    const screen = await copyFrom();

    const trigger = screen.getByRole("button", { name: "Copy from…" });
    await expect.element(trigger).toBeVisible();
    expect(heightOf(trigger.element())).toBe(controlHeight());
  });
});
