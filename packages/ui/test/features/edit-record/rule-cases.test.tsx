import { describe, expect, it, vi } from "vitest";
import { catalog, renderForm } from "../../fixtures/form-catalog";
import "../../../src/app/styles/styles.css";

describe("field rule cases in forms", () => {
  it("should_describe_the_field_by_the_case_whose_rule_holds", async () => {
    const { screen } = await renderForm(catalog(), {}, "entries");

    await expect.element(screen.getByText("Credit you bought on the date.")).toBeVisible();
    await screen.getByRole("button", { name: "opening" }).click();

    await expect.element(screen.getByText("Credit left at the start of the date.")).toBeVisible();
    expect(screen.getByText("Credit you bought on the date.").query()).toBeNull();
  });

  it("should_hold_the_value_to_the_constraints_of_the_case_whose_rule_holds", async () => {
    const onSubmit = vi.fn(async () => undefined);
    const { screen } = await renderForm(catalog(), { onSubmit }, "entries");

    await screen.getByRole("textbox", { name: "Amount" }).fill("0");
    await screen.getByRole("button", { name: "Create" }).click();

    await expect
      .element(screen.getByRole("textbox", { name: "Amount" }))
      .toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
