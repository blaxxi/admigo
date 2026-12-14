import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { SelectList } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const PAGES = [
  { value: "1", label: "Page 1", sublabel: "Cover" },
  { value: "2", label: "Page 2", marker: { tone: "attention" as const, label: "Needs a look" } },
  { value: "3", label: "Page 3" },
];

afterEach(() => cleanup());

function Rail({ selectOnFocus = false }: { readonly selectOnFocus?: boolean }) {
  const [value, setValue] = useState<string | undefined>("1");
  return (
    <>
      <SelectList
        label="Pages"
        items={PAGES}
        value={value}
        onValueChange={setValue}
        selectOnFocus={selectOnFocus}
      />
      <output data-testid="picked">{value}</output>
    </>
  );
}

describe("SelectList", () => {
  it("should_pick_one_item_and_move_between_items_with_the_arrow_keys", async () => {
    await renderWithProviders(<Rail />);

    const list = page.getByRole("group", { name: "Pages" });
    const first = list.getByRole("button", { name: /Page 1/ });
    await expect.element(first).toHaveAttribute("aria-pressed", "true");
    await expect.element(list.getByText("Needs a look")).toBeInTheDocument();
    await first.click();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(list.getByRole("button", { name: /Page 2/ })).toHaveFocus();
    await userEvent.keyboard("{End}");
    await expect.element(list.getByRole("button", { name: /Page 3/ })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByTestId("picked")).toHaveTextContent("3");
    await expect.element(first).toHaveAttribute("aria-pressed", "false");
    expect(await axeViolations()).toEqual([]);
  });

  it("should_pick_the_item_the_arrow_home_and_end_keys_move_to_when_asked", async () => {
    await renderWithProviders(<Rail selectOnFocus />);

    const list = page.getByRole("group", { name: "Pages" });
    await list.getByRole("button", { name: /Page 1/ }).click();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(page.getByTestId("picked")).toHaveTextContent("2");
    await userEvent.keyboard("{End}");
    await expect.element(page.getByTestId("picked")).toHaveTextContent("3");
    await userEvent.keyboard("{Home}");
    await expect.element(page.getByTestId("picked")).toHaveTextContent("1");
  });
});
