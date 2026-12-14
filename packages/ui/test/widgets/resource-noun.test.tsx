import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, products } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const NOUN = {
  resources: { products: { label: "Catalog", noun: { one: "lamp", other: "lamps" } } },
};

afterEach(() => cleanup());

function footer(): string {
  return document.querySelector('[data-slot="table-footer"]')?.textContent ?? "";
}

describe("resource noun", () => {
  it("should_count_rows_with_the_plural_noun", async () => {
    await renderShell("/products", {
      admin: createTestAdmin([lumen.list("products", products(2))], NOUN),
    });

    await expect.poll(footer).toContain("2 lamps");
  });

  it("should_count_one_row_with_the_singular_noun", async () => {
    await renderShell("/products", {
      admin: createTestAdmin([lumen.list("products", products(1))], NOUN),
    });

    await expect.poll(footer).toContain("1 lamp");
    expect(footer()).not.toContain("1 lamps");
  });

  it("should_word_the_empty_list_with_the_plural_noun", async () => {
    await renderShell("/products", { admin: createTestAdmin([lumen.list("products", [])], NOUN) });

    await expect
      .poll(() => document.querySelector('[data-slot="empty-state"]')?.textContent ?? "")
      .toContain("No lamps yet");
  });
});
