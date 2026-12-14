import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Facts, ItemList } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

const PAYLOAD = {
  product: "starter",
  old: { price: "100", tags: ["a", "b"] },
  new: { price: "120", tags: [] },
  lines: [{ sku: "x1" }, { sku: "x2" }],
  note: null,
};

async function show(node: React.ReactNode) {
  await page.viewport(1440, 900);
  await renderWithProviders(<div style={{ padding: 16, inlineSize: 520 }}>{node}</div>);
}

function pairs(): string[][] {
  return [...document.querySelectorAll('[data-slot="facts"] [role="listitem"]')].map((row) => [
    row.querySelector("dt")?.textContent ?? "",
    row.querySelector("dd")?.textContent ?? "",
  ]);
}

describe("an object shown as facts", () => {
  it("should_flatten_nested_objects_and_arrays_into_path_rows", async () => {
    await show(
      <Facts label="Details" value={PAYLOAD} items={[{ label: "ip", value: "10.0.0.1" }]} />,
    );

    await expect.poll(pairs).toEqual([
      ["product", "starter"],
      ["old.price", "100"],
      ["old.tags", "a, b"],
      ["new.price", "120"],
      ["new.tags", "—"],
      ["lines[0].sku", "x1"],
      ["lines[1].sku", "x2"],
      ["note", "—"],
      ["ip", "10.0.0.1"],
    ]);
  });

  it("should_show_details_of_a_list_row_behind_a_toggle", async () => {
    await show(
      <ItemList
        label="Entries"
        items={[
          {
            id: 1,
            title: "Set price",
            details: <Facts label="Payload" value={{ price: "120" }} />,
          },
        ]}
      />,
    );
    const toggle = page.getByRole("button", { name: "Details" });
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    expect(page.getByText("price").query()).toBeNull();

    await userEvent.click(toggle);

    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByText("price")).toBeVisible();
  });
});
