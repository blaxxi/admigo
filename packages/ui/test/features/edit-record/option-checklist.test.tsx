import { describe, expect, it, vi } from "vitest";
import { catalog, PRODUCTS, renderForm } from "../../fixtures/form-catalog";
import "../../../src/app/styles/styles.css";

describe("checklists for list fields with options", () => {
  it("should_check_options_of_a_list_field_into_its_value", async () => {
    const onSubmit = vi.fn<(values: Readonly<Record<string, unknown>>) => Promise<undefined>>(
      async () => undefined,
    );
    const { screen } = await renderForm(catalog(), { subject: PRODUCTS[0], onSubmit });

    const editions = screen.getByRole("group", { name: "Version IDs" });
    await editions.getByRole("checkbox", { name: "Second edition" }).click();
    const pages = screen.getByRole("group", { name: "Pages" });
    await pages.getByRole("checkbox", { name: "Page 3" }).click();
    await pages.getByRole("checkbox", { name: "Page 1", exact: true }).click();
    await screen.getByRole("button", { name: "Create" }).click();

    await expect
      .poll(() => onSubmit.mock.calls[0]?.[0])
      .toMatchObject({ version_ids: [101], pages: [3, 1] });
  });

  it("should_narrow_a_long_checklist_by_its_filter", async () => {
    const { screen } = await renderForm(catalog());

    const pages = screen.getByRole("group", { name: "Pages" });
    await pages.getByRole("searchbox").fill("11");

    await expect.element(pages.getByRole("checkbox", { name: "Page 11" })).toBeVisible();
    expect(pages.getByRole("checkbox", { name: "Page 2", exact: true }).query()).toBeNull();
  });
});
