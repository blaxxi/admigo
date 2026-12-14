import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { AdmigoApp } from "../../src";
import type { GalleryCardSlot } from "../../src";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { DESKTOP, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const OTHER = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
const STATUSES = {
  "products.status": {
    draft: { glyph: "dashed" as const, hue: "neutral" as const },
    active: { glyph: "check" as const, hue: "green" as const },
  },
};

function rows() {
  return [
    product(1, { name: { en: "Desk lamp" }, image_url: IMAGE, price: 4200 }),
    product(2, { name: { en: "Floor lamp" }, status: "draft" }),
  ];
}

function handlers() {
  return [lumen.list(PRODUCTS, rows()), lumen.list("categories", [])];
}

function card(title: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[data-slot="gallery-card"]')].find(
    (element) => element.textContent?.includes(title) === true,
  );
  if (found === undefined) throw new Error(`No card ${title}.`);
  return found;
}

function BespokeCard({ card }: { readonly card: GalleryCardSlot }) {
  return (
    <article data-slot="bespoke-card">
      <button type="button" onClick={card.open}>
        {card.title}
      </button>
      <span data-testid="cover">{card.image ?? "none"}</span>
      <span data-testid="facts">{card.facts.join(",")}</span>
      <span data-testid="status">{card.value("status")}</span>
      <span data-testid="index">{card.index}</span>
    </article>
  );
}

afterEach(() => cleanup());

describe("gallery cards from the app config", () => {
  it("should_render_the_configured_card_inside_the_built_in_list", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const screen = await render(
      <AdmigoApp
        admin={createTestAdmin(handlers())}
        history={{ memory: `/${PRODUCTS}` }}
        display={{
          statuses: { products: STATUSES["products.status"] },
          views: { products: "gallery" },
          cards: { products: (slot) => <BespokeCard card={slot} /> },
        }}
      />,
    );

    await expect.poll(() => document.querySelectorAll('[data-slot="bespoke-card"]').length).toBe(2);
    await expect.element(screen.getByRole("button", { name: "Desk lamp" })).toBeVisible();
    await expect
      .element(
        screen.getByRole("group", { name: "Layout" }).getByRole("button", { name: "Gallery" }),
      )
      .toHaveAttribute("aria-pressed", "true");
    const lamp = screen.getByRole("listitem").filter({ hasText: "Desk lamp" });
    await expect.element(lamp.getByTestId("cover")).toHaveTextContent(IMAGE);
    await expect.element(lamp.getByTestId("status")).toHaveTextContent("Active");
    expect(lamp.getByTestId("facts").element().textContent).toBe("price,units_sold");
    await expect.element(lamp.getByTestId("index")).toHaveTextContent("0");
    await expect
      .element(screen.getByRole("listitem").filter({ hasText: "Floor lamp" }).getByTestId("index"))
      .toHaveTextContent("1");
  });

  it("should_open_the_peek_from_a_configured_card", async () => {
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([...handlers(), lumen.record(PRODUCTS, () => rows()[0] ?? {})]),
      statuses: STATUSES,
      views: {},
      cards: { products: (slot) => <BespokeCard card={slot} /> },
    });

    await screen.getByRole("button", { name: "Desk lamp" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("peek=1");
  });

  it("should_peek_a_card_of_a_list_without_a_record_route", async () => {
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin(handlers(), {
        resources: {
          products: {
            operations: { list: true, get: false, create: false, update: false, delete: false },
          },
        },
      }),
      statuses: STATUSES,
      views: {},
      cards: { products: (slot) => <BespokeCard card={slot} /> },
    });

    await screen.getByRole("button", { name: "Desk lamp" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("peek=1");
  });

  it("should_show_configured_badges_and_facts_on_the_default_card", async () => {
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin(handlers()),
      statuses: STATUSES,
      views: {},
      cards: { products: { badges: ["status"], facts: ["price"] } },
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    const badges = card("Floor lamp").querySelector('[data-slot="card-badges"]');
    expect(badges?.textContent).toContain("Draft");
    const facts = card("Floor lamp").querySelector('[data-slot="card-facts"]');
    expect(facts?.textContent).toContain("Price");
    expect(facts?.textContent).not.toContain("Draft");
  });

  it("should_take_the_cover_from_the_configured_image_field", async () => {
    const pictured = product(1, {
      name: { en: "Desk lamp" },
      image_url: IMAGE,
      images: [{ id: 1, url: OTHER, width: 1, height: 1, position: 1 }],
    });
    await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, [pictured]), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: { products: "gallery" },
      cards: { products: { image: "images" } },
    });

    await expect
      .poll(() => card("Desk lamp").querySelector("img")?.getAttribute("src"))
      .toBe(OTHER);
  });
});
