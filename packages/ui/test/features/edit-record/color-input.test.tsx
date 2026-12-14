import type { FieldDef } from "@admigo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import { HUE_PALETTE } from "../../../src/shared/config";
import { axeViolations } from "../../axe";
import { createTestAdmin, lumenSpecWith, product } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const SCHEMES = ["light", "dark"] as const;
const ACCENT = { type: ["string", "null"] };
const SPEC = lumenSpecWith({
  ProductResource: { accent_color: ACCENT },
  UpdateProductRequest: { accent_color: ACCENT },
});

function labelOf(field: FieldDef): string {
  return field.label;
}

async function tagForm() {
  const onSubmit = vi.fn<(values: Record<string, unknown>) => Promise<undefined>>(
    async () => undefined,
  );
  const admin = createTestAdmin();
  const screen = await renderWithProviders(
    <RecordForm
      form={admin.resource("tags").form("update")}
      record={{ id: 1, name: "Sale", color: "red" }}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) =>
        `${String(value).charAt(0).toUpperCase()}${String(value).slice(1)}`
      }
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
  return { screen, onSubmit };
}

async function accentForm(color: string | null = "#336699") {
  const onSubmit = vi.fn<(values: Record<string, unknown>) => Promise<undefined>>(
    async () => undefined,
  );
  const admin = createTestAdmin([], {}, {}, SPEC);
  const screen = await renderWithProviders(
    <RecordForm
      form={admin.resource("products").form("update")}
      record={product(1, { accent_color: color })}
      only={["name", "accent_color"]}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
  return { screen, onSubmit };
}

afterEach(() => {
  document.documentElement.classList.remove("dark");
  localStorage.clear();
});

describe("color input", () => {
  it("should_offer_only_the_palette_for_an_enum_of_color_names", async () => {
    const { screen, onSubmit } = await tagForm();
    const trigger = screen.getByLabelText(/^color$/i);
    await expect.element(trigger).toHaveTextContent("Red");
    expect(trigger.element().querySelector('[data-slot="color-swatch"]')).not.toBeNull();

    await trigger.click();
    await expect.element(screen.getByRole("radio", { name: "Red" })).toBeChecked();
    expect(document.querySelector('[data-slot="color-picker-area"]')).toBeNull();
    await screen.getByRole("radio", { name: "Blue" }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ color: "blue" });
  });

  it("should_pick_a_free_color_from_our_hue_palette_and_remember_it", async () => {
    const { screen, onSubmit } = await accentForm();
    const trigger = screen.getByRole("button", { name: /accent color/i });
    await expect.element(trigger).toBeVisible();
    await expect.poll(() => trigger.element().textContent?.toLowerCase()).toContain("#336699");

    await trigger.click();
    await screen.getByRole("option", { name: "Blue" }).click();
    await userEvent.keyboard("{Escape}");
    await expect
      .element(screen.getByRole("dialog", { name: "Choose a color" }))
      .not.toBeInTheDocument();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    const blue = HUE_PALETTE.find((swatch) => swatch.hue === "blue")?.hex;
    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(String(onSubmit.mock.calls[0]?.[0]?.["accent_color"]).toLowerCase()).toBe(blue);
    expect(localStorage.getItem("admigo:recent-colors")?.toLowerCase()).toContain(String(blue));
  });

  it("should_leave_the_hex_field_empty_until_a_color_is_chosen", async () => {
    const { screen } = await accentForm(null);

    await screen.getByRole("button", { name: /accent color/i }).click();
    const hex = screen.getByRole("textbox", { name: "Hex" });
    await expect.element(hex).toBeVisible();

    expect(hex.element().getAttribute("value") ?? "").toBe("");
  });

  it.each(SCHEMES)("should_pass_axe_with_the_picker_open_in_%s", async (scheme) => {
    document.documentElement.classList.toggle("dark", scheme === "dark");
    const { screen } = await accentForm();

    await screen.getByRole("button", { name: /accent color/i }).click();
    await expect.element(screen.getByRole("option", { name: "Blue" })).toBeVisible();

    expect(await axeViolations()).toEqual([]);
  });
});
