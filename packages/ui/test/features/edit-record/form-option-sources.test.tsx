import { describe, expect, it, vi } from "vitest";
import { catalog, PRODUCTS, renderForm, LAMP } from "../../fixtures/form-catalog";
import "../../../src/app/styles/styles.css";

describe("form options from records", () => {
  it("should_offer_the_nested_list_of_the_record_the_form_works_on", async () => {
    const { screen } = await renderForm(catalog(), { subject: PRODUCTS[0] });

    await screen.getByRole("combobox", { name: "Version ID" }).click();

    await expect.element(screen.getByRole("option", { name: "Second edition" })).toBeVisible();
  });

  it("should_ask_options_with_a_path_of_the_picked_record_and_read_the_picked_option", async () => {
    const { screen } = await renderForm(catalog(), { record: { product_slug: "lamp" } });

    await screen.getByRole("combobox", { name: "Price list ID" }).click();
    await expect.element(screen.getByRole("option", { name: "Wholesale prices" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Retail prices" }).query()).toBeNull();
    await screen.getByRole("option", { name: "Base prices" }).click();
    await screen.getByRole("combobox", { name: "Edition ID" }).click();

    await expect.element(screen.getByRole("option", { name: "First edition" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Second edition" }).query()).toBeNull();
  });

  it("should_preselect_the_option_its_rule_matches_while_the_field_is_empty", async () => {
    const onSubmit = vi.fn<(values: Readonly<Record<string, unknown>>) => Promise<undefined>>(
      async () => undefined,
    );
    const { screen } = await renderForm(catalog(), { subject: LAMP, onSubmit });

    await expect
      .element(screen.getByRole("combobox", { name: "Default price list ID" }))
      .toHaveTextContent("Wholesale prices");
    await screen.getByRole("button", { name: "Create" }).click();

    await expect
      .poll(() => onSubmit.mock.calls[0]?.[0])
      .toMatchObject({ default_price_list_id: 11 });
  });
});
