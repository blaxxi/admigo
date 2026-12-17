import { beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import type { FieldKind } from "../../src";
import "../../src/app/styles/styles.css";

const DEMO_KIND = "rating";
let rating: FieldKind = { name: "" };

function isKind(value: unknown): value is FieldKind {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "name") === "string"
  );
}

beforeAll(async () => {
  const loaded: unknown = Reflect.get(
    await import(`../../../../examples/lumen-store/admin/src/app/${DEMO_KIND}.tsx`),
    "rating",
  );
  if (!isKind(loaded)) throw new Error("The Lumen demo exports no rating kind.");
  rating = loaded;
});

const RATED = { resources: { products: { fields: { rating: { format: "rating" } } } } };

function catalog(stars: number | null) {
  const lamp = product(1, { name: { en: "Desk lamp" }, rating: stars });
  return createTestAdmin(
    [
      lumen.list("products", [lamp]),
      lumen.record("products", () => lamp),
      lumen.list("categories", []),
      lumen.list("tags", []),
    ],
    RATED,
  );
}

describe("Lumen rating kind", () => {
  it("should_show_a_product_rating_as_named_stars_in_the_table", async () => {
    const { screen } = await renderShell("/products", { admin: catalog(4), kinds: [rating] });

    await expect.element(screen.getByRole("img", { name: "4 stars" })).toBeVisible();
  });

  it("should_label_the_rating_column_without_a_star_icon", async () => {
    const { screen } = await renderShell("/products", { admin: catalog(4), kinds: [rating] });
    const header = screen.getByRole("columnheader", { name: /^Rating/ });
    await expect.element(header).toBeVisible();

    expect(header.element().querySelector('svg path[d^="M8 1.6"]')).toBeNull();
  });

  it("should_pick_clear_and_step_stars_in_the_form", async () => {
    const { screen } = await renderShell("/products/1/edit", {
      admin: catalog(2),
      kinds: [rating],
    });
    const group = screen.getByRole("radiogroup", { name: "Rating" });
    const two = group.getByRole("radio", { name: "2 stars" });
    await expect.element(two).toBeChecked();

    await two.click();
    await expect.element(two).not.toBeChecked();

    await group.getByRole("radio", { name: "1 star" }).click();
    await expect.element(group.getByRole("radio", { name: "1 star" })).toBeChecked();

    await userEvent.keyboard("{ArrowRight}");
    await expect.element(two).toBeChecked();
    await expect.element(two).toHaveFocus();
  });
});
