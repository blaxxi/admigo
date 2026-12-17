import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { defineKind } from "../src";
import type { KindFormat, KindValueProps } from "../src";
import { createTestAdmin, lumenSpecWith, product } from "./factories";
import { lumen } from "./msw/lumen";
import { renderShell } from "./shell";
import "../src/app/styles/styles.css";

const RATED = 4;
const RATING_FIELD = { type: "integer", nullable: true } as const;
const SPEC = lumenSpecWith({ ProductResource: { rating: RATING_FIELD } });
const RATED_FIELD = {
  resources: {
    products: { fields: { rating: { format: "rating" }, price: { type: "money" as const } } },
  },
};
const PRICE = 12.5;
const SHOWN = /^4 USD en(-[A-Z]{2})? US$/;

function catalog() {
  const lamp = product(1, { name: { en: "Desk lamp" }, rating: RATED, price: PRICE });
  return createTestAdmin(
    [
      lumen.list("products", [lamp]),
      lumen.record("products", () => lamp),
      lumen.list("categories", []),
      lumen.list("tags", []),
    ],
    RATED_FIELD,
    {},
    SPEC,
  );
}

function FormatProbe({ text, format }: KindValueProps<number>): ReactElement {
  return (
    <span data-slot="format-probe" data-zone={format.timeZone}>
      {text}
    </span>
  );
}

function StarIcon({ className }: { readonly className?: string }): ReactElement {
  return <svg data-slot="star-icon" className={className} aria-hidden="true" />;
}

function shownText(format: KindFormat, value: number): string {
  return `${String(value)} ${format.currency} ${format.locale} ${format.country}`;
}

const rating = defineKind<number>({
  name: "rating",
  match: (field) => field.format === "rating",
  parse: (value) => (typeof value === "number" ? value : undefined),
  text: (value, _field, format) => shownText(format, value),
  cell: FormatProbe,
  icon: StarIcon,
});

describe("field kind formatting context", () => {
  it("should_pass_the_locale_currency_and_zone_to_kind_text_and_cells", async () => {
    await renderShell("/products", { admin: catalog(), kinds: [rating] });

    await expect
      .poll(() => document.querySelector('[data-slot="format-probe"]')?.textContent)
      .toMatch(SHOWN);
    expect(
      document.querySelector('[data-slot="format-probe"]')?.getAttribute("data-zone"),
    ).not.toBe("");
  });

  it("should_show_the_kind_icon_in_the_filter_menu_and_not_the_column_header", async () => {
    const { screen } = await renderShell("/products", { admin: catalog(), kinds: [rating] });
    await expect.element(screen.getByRole("columnheader", { name: /^Rating/ })).toBeVisible();

    await screen.getByRole("button", { name: "Filter" }).click();

    await expect
      .poll(() => document.querySelector('[role="option"] [data-slot="star-icon"]'))
      .not.toBeNull();
    expect(document.querySelector('th [data-slot="star-icon"]')).toBeNull();
  });

  it("should_replace_the_built_in_money_cell_when_a_kind_reuses_its_name", async () => {
    const coins = defineKind<number>({
      name: "money",
      parse: (value) => (typeof value === "number" ? value : undefined),
      text: (value, _field, format) => `${String(value)} ${format.currency} in coins`,
      cell: ({ text }) => <span data-slot="coins">{text}</span>,
    });

    await renderShell("/products", { admin: catalog(), kinds: [coins] });

    await expect
      .poll(() => document.querySelector('[data-slot="coins"]')?.textContent)
      .toBe(`${String(PRICE)} USD in coins`);
  });
});
