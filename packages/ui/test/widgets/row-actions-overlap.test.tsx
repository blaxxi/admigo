import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

const NAMED_VIEW = {
  id: "named",
  resource: "products",
  name: "Named",
  scope: "global" as const,
  isDefault: true,
  query: { filters: [], sort: [], page: { kind: "offset" as const, page: 1, perPage: 25 } },
  columns: ["name", "status"],
};

const ARCHIVE = {
  resources: { products: { views: [NAMED_VIEW] } },
  operations: {
    "products.update": {
      placement: ["row" as const],
      variants: [{ label: "Archive", input: { status: "archived" } }],
    },
  },
};

async function cellOf(row: string, column: string): Promise<HTMLElement> {
  const selector = `tr[data-row-id="${row}"] td[data-col="${column}"]`;
  await expect.poll(() => document.querySelector(selector)).not.toBeNull();
  const cell = document.querySelector<HTMLElement>(selector);
  if (cell === null) throw new Error(`No ${column} cell in row ${row}.`);
  return cell;
}

describe("row actions beside a trailing cell action", () => {
  it("should_keep_the_row_menu_clear_of_an_action_in_the_last_column", async () => {
    const admin = createTestAdmin(
      [
        lumen.list("products", [product(1, { name: { en: "Lamp ".repeat(60) } })]),
        lumen.list("categories", []),
      ],
      ARCHIVE,
    );
    await renderShell("/products", {
      admin,
      fields: { products: { status: { actions: ["products.update"] } } },
    });
    const status = await cellOf("1", "status");
    const button = page.elementLocator(status).getByRole("button", { name: "Archive" });
    await expect.element(button).toBeVisible();
    const overlay = () => status.querySelector('[data-slot="row-actions-overlay"]');

    await userEvent.hover(await cellOf("1", "name"));
    await expect.poll(() => getComputedStyle(overlay() ?? document.body).opacity).toBe("1");

    const box = button.element().getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect(button.element().contains(hit)).toBe(true);
  });
});
