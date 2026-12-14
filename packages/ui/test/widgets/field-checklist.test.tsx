import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { FieldChecklist } from "../../src";
import type { ChecklistOption } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const OPTIONS: readonly ChecklistOption[] = [
  { value: "title", label: "Title", description: "The listing title." },
  { value: "photos", label: "Photos", description: "Image links." },
  {
    value: "seller.rating",
    label: "Seller rating",
    description: "Stars from buyers.",
    requires: ["seller.name"],
  },
  { value: "seller.name", label: "Seller name", description: "Who sells it." },
];

afterEach(() => cleanup());

function Picker({ start = [] }: { readonly start?: readonly string[] }) {
  const [value, setValue] = useState<readonly string[]>(start);
  return (
    <>
      <FieldChecklist
        label="Response fields"
        options={OPTIONS}
        value={value}
        onChange={setValue}
        included="id, price"
      />
      <output data-testid="value">{value.join(",")}</output>
    </>
  );
}

describe("FieldChecklist", () => {
  it("should_show_each_option_with_its_key_description_and_the_always_included_text", async () => {
    await renderWithProviders(<Picker />);

    const group = page.getByRole("group", { name: "Response fields" });
    await expect.element(group.getByText("Always included: id, price")).toBeVisible();
    await expect.element(group.getByText("seller.rating")).toBeVisible();
    await expect.element(group.getByText("Stars from buyers.")).toBeVisible();
    await expect.element(group.getByText("0 optional fields selected")).toBeVisible();
    await expect
      .element(group.getByText("Only the always included fields will be returned."))
      .toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });

  it("should_select_and_lock_what_a_checked_option_requires", async () => {
    await renderWithProviders(<Picker />);

    const group = page.getByRole("group", { name: "Response fields" });
    await group.getByRole("checkbox", { name: "Seller rating" }).click();

    await expect.element(page.getByTestId("value")).toHaveTextContent("seller.rating,seller.name");
    const locked = group.getByRole("checkbox", { name: "Seller name" });
    await expect.element(locked).toBeChecked();
    await expect.element(locked).toBeDisabled();
    await expect.element(group.getByText(/Required by another selected field/)).toBeVisible();
    await expect.element(group.getByText("2 optional fields selected")).toBeVisible();
  });

  it("should_clear_the_selection", async () => {
    await renderWithProviders(<Picker start={["title", "photos"]} />);

    const group = page.getByRole("group", { name: "Response fields" });
    await group.getByRole("button", { name: "Clear selection" }).click();

    await expect.element(page.getByTestId("value")).toHaveTextContent("");
  });

  it("should_filter_by_name_key_or_description_and_offer_to_clear_a_search_without_matches", async () => {
    await renderWithProviders(<Picker />);

    const group = page.getByRole("group", { name: "Response fields" });
    const search = group.getByRole("searchbox");
    await search.fill("buyers");
    await expect.element(group.getByRole("checkbox", { name: "Seller rating" })).toBeVisible();
    expect(group.getByRole("checkbox", { name: "Title" }).query()).toBeNull();
    await search.fill("nothing like it");
    await expect.element(group.getByText("No matching fields")).toBeVisible();
    await group.getByRole("button", { name: "Clear search" }).click();

    await expect.element(group.getByRole("checkbox", { name: "Title" })).toBeVisible();
  });
});
