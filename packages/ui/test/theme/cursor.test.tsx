import { describe, expect, it } from "vitest";
import { createTestAdmin, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const RECORDS = 3;

function cursor(element: Element | null): string {
  return element === null ? "" : getComputedStyle(element).cursor;
}

describe("pointer cursor", () => {
  it("should_show_a_pointer_on_buttons_links_rows_and_checkboxes_and_not_allowed_when_disabled", async () => {
    const admin = createTestAdmin([lumen.list("products", products(RECORDS))]);
    const { screen } = await renderShell("/products", { admin });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    expect(cursor(screen.getByRole("button", { name: "Display" }).element())).toBe("pointer");
    expect(cursor(screen.getByRole("link", { name: "Products" }).first().element())).toBe(
      "pointer",
    );
    expect(cursor(document.querySelector('tr[data-slot="row"]'))).toBe("pointer");
    expect(cursor(document.querySelector('tbody [data-slot="checkbox"]'))).toBe("pointer");
    expect(cursor(screen.getByRole("button", { name: "Previous page" }).element())).toBe(
      "not-allowed",
    );
  });
});
