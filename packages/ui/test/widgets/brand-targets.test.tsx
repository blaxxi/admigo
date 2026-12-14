import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { BRAND, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

function admin() {
  return createTestAdmin([lumen.list("products", [product(1)]), lumen.list("categories", [])]);
}

describe("configurable brand and not-found targets", () => {
  it("should_send_the_brand_link_to_the_configured_page", async () => {
    const { screen } = await renderShell("/categories", {
      admin: admin(),
      brand: { name: BRAND, href: "/products" },
    });

    await expect.element(screen.getByRole("link", { name: BRAND }).first()).toBeVisible();
    const links = screen.getByRole("link", { name: BRAND }).elements();
    expect(links.map((link) => link.getAttribute("href"))).toEqual(links.map(() => "/products"));
  });

  it("should_word_and_aim_the_not_found_action_as_configured", async () => {
    const { screen } = await renderShell("/nothing-here", {
      admin: admin(),
      notFound: { action: { label: "Open products", href: "/products" } },
    });

    await expect
      .element(screen.getByRole("link", { name: "Open products" }))
      .toHaveAttribute("href", "/products");
  });
});
