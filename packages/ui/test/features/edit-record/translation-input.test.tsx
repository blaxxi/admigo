import { AdminError } from "@admigo/core";
import type { ConfigOverrides, FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import { axeViolations } from "../../axe";
import { createTestAdmin, product } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import type { Settings } from "../../../src/shared/config";
import "../../../src/app/styles/styles.css";

const SOURCE_NAME = "Halo desk lamp";
const GERMAN_NAME = "Halo Schreibtischlampe";
const RUSSIAN_NAME = "Настольная лампа Halo";
const SERVER_MESSAGE = "The German name is too long.";
const NAME_INPUT = "Name";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;

function labelOf(field: FieldDef): string {
  return field.label;
}

async function productForm(
  onSubmit: Submit,
  name: unknown = { en: SOURCE_NAME },
  overrides: ConfigOverrides = {},
  settings: Partial<Settings> = {},
) {
  const admin = createTestAdmin([lumen.list("categories", [])], overrides);
  const resource = admin.resource("products");
  const screen = await renderWithProviders(
    <RecordForm
      form={resource.form("update")}
      record={product(1, { name })}
      recordId={1}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin, settings },
  );
  return screen;
}

function submitted(onSubmit: ReturnType<typeof vi.fn<Submit>>): unknown {
  return onSubmit.mock.calls[0]?.[0];
}

describe("translation input", () => {
  it("should_edit_another_locale_and_submit_every_filled_translation", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await productForm(onSubmit);

    await screen
      .getByRole("button", { name: /German, missing/ })
      .first()
      .click();
    await screen.getByLabelText(NAME_INPUT).fill(GERMAN_NAME);
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submitted(onSubmit)).toMatchObject({ name: { en: SOURCE_NAME, de: GERMAN_NAME } });
    expect(submitted(onSubmit)).not.toHaveProperty("name.ru");
  });

  it("should_switch_locales_with_alt_and_the_arrow_keys", async () => {
    const screen = await productForm(
      vi.fn<Submit>(async () => undefined),
      {
        en: SOURCE_NAME,
        de: GERMAN_NAME,
        ru: RUSSIAN_NAME,
      },
    );
    const input = screen.getByLabelText(NAME_INPUT);
    await expect.element(input).toHaveValue(SOURCE_NAME);

    await input.click();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");

    await expect.element(screen.getByLabelText(NAME_INPUT)).toHaveValue(GERMAN_NAME);
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await expect.element(screen.getByLabelText(NAME_INPUT)).toHaveValue(SOURCE_NAME);
  });

  it("should_show_the_source_text_beside_the_target_in_side_by_side_mode", async () => {
    const screen = await productForm(vi.fn<Submit>(async () => undefined));

    await screen.getByRole("button", { name: "Side by side" }).first().click();

    const source = screen.getByRole("textbox", { name: /Name, English/ }).first();
    await expect.element(source).toHaveValue(SOURCE_NAME);
    await expect.element(source).toHaveAttribute("readonly");
    await expect.element(screen.getByLabelText(NAME_INPUT)).toHaveValue("");
  });

  it("should_copy_the_source_text_into_an_empty_locale", async () => {
    const screen = await productForm(vi.fn<Submit>(async () => undefined));

    await screen
      .getByRole("button", { name: /German, missing/ })
      .first()
      .click();
    await screen.getByRole("button", { name: "Copy from English" }).first().click();

    await expect.element(screen.getByLabelText(NAME_INPUT)).toHaveValue(SOURCE_NAME);
  });

  it("should_mark_the_locale_a_server_error_points_to", async () => {
    const onSubmit = vi.fn<Submit>(async () => {
      throw new AdminError("validation", "Invalid", {
        fieldErrors: { "name.de": [SERVER_MESSAGE] },
      });
    });
    const screen = await productForm(onSubmit);

    await screen
      .getByRole("button", { name: /German, missing/ })
      .first()
      .click();
    await screen.getByLabelText(NAME_INPUT).fill(GERMAN_NAME);
    await screen
      .getByRole("button", { name: /English, translated/ })
      .first()
      .click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    const german = screen.getByRole("button", { name: /German, translated/ }).first();
    await expect.element(german).toHaveAttribute("data-invalid", "true");
    await german.click();
    await expect.element(screen.getByText(SERVER_MESSAGE)).toBeVisible();
  });

  it("should_block_saving_when_a_locale_the_spec_requires_is_cleared", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await productForm(onSubmit, { en: SOURCE_NAME, de: GERMAN_NAME });

    await screen.getByLabelText(NAME_INPUT).clear();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    const english = screen.getByRole("button", { name: /English, missing/ }).first();
    await expect.element(english).toHaveAttribute("data-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_require_the_locales_the_field_lists_instead_of_the_source", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await productForm(
      onSubmit,
      { en: SOURCE_NAME },
      {
        resources: { products: { fields: { name: { requiredLocales: ["de"] } } } },
      },
    );

    await screen.getByLabelText(NAME_INPUT).fill(RUSSIAN_NAME);
    await screen.getByRole("button", { name: /Save changes/ }).click();

    const german = screen.getByRole("button", { name: /German, missing/ }).first();
    await expect.element(german).toHaveAttribute("data-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_save_without_the_source_when_the_field_requires_other_locales", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await productForm(
      onSubmit,
      { en: SOURCE_NAME, de: GERMAN_NAME },
      { resources: { products: { fields: { name: { requiredLocales: ["de"] } } } } },
    );

    await screen.getByLabelText(NAME_INPUT).clear();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submitted(onSubmit)).toMatchObject({ name: { de: GERMAN_NAME } });
  });

  it("should_mark_translations_outdated_when_the_source_changes", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await productForm(onSubmit, { en: SOURCE_NAME, de: GERMAN_NAME });

    await screen.getByLabelText(NAME_INPUT).fill(`${SOURCE_NAME}, brass`);

    const german = screen.getByRole("button", { name: /German, outdated/ }).first();
    await expect.element(german).toBeVisible();
    await german.click();
    await expect.element(screen.getByText(/English text changed/)).toBeVisible();
  });

  it("should_block_saving_when_a_translation_loses_a_placeholder", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await productForm(onSubmit, {
      en: "{brand} desk lamp",
      de: "{brand} Tischleuchte",
    });

    await screen
      .getByRole("button", { name: /German, translated/ })
      .first()
      .click();
    await screen.getByLabelText(NAME_INPUT).fill("Tischleuchte");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.element(screen.getByText(/\{brand\}/)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_size_the_toolbar_buttons_like_the_side_by_side_toggle", async () => {
    const screen = await productForm(vi.fn<Submit>(async () => undefined));

    await screen
      .getByRole("button", { name: /German, missing/ })
      .first()
      .click();

    const height = (name: RegExp | string) =>
      screen.getByRole("button", { name }).first().element().getBoundingClientRect().height;
    await expect.element(screen.getByRole("button", { name: /Translate/ })).toBeVisible();
    const toggle = height("Side by side");
    expect(height(/Translate/)).toBe(toggle);
    expect(height("Copy from English")).toBe(toggle);
  });

  it("should_leave_machine_translation_off_until_it_is_configured", async () => {
    const screen = await productForm(vi.fn<Submit>(async () => undefined));

    await screen
      .getByRole("button", { name: /German, missing/ })
      .first()
      .click();

    await expect.element(screen.getByRole("button", { name: /Translate/ })).toBeDisabled();
  });

  it("should_fill_a_locale_from_the_configured_translator_and_ask_for_review", async () => {
    const machine = vi.fn(async () => GERMAN_NAME);
    const screen = await productForm(
      vi.fn<Submit>(async () => undefined),
      { en: SOURCE_NAME },
      {},
      { translate: machine },
    );

    await screen
      .getByRole("button", { name: /German, missing/ })
      .first()
      .click();
    await screen.getByRole("button", { name: /Translate/ }).click();

    await expect.element(screen.getByLabelText(NAME_INPUT)).toHaveValue(GERMAN_NAME);
    expect(machine).toHaveBeenCalledWith(
      expect.objectContaining({ text: SOURCE_NAME, from: "en", to: "de", field: "name" }),
    );
    await expect
      .element(screen.getByRole("button", { name: /German, needs review/ }).first())
      .toBeVisible();
  });

  it("should_have_no_accessibility_violations_in_side_by_side_mode", async () => {
    const screen = await productForm(vi.fn<Submit>(async () => undefined));

    await screen.getByRole("button", { name: "Side by side" }).first().click();

    await expect
      .element(screen.getByRole("textbox", { name: /Name, English/ }).first())
      .toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });
});
