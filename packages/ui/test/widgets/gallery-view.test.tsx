import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { axeInBothSchemes } from "../axe";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const STATUSES = {
  "products.status": {
    draft: { glyph: "dashed" as const, hue: "neutral" as const },
    active: { glyph: "check" as const, hue: "green" as const },
    archived: { glyph: "slashed" as const, hue: "neutral" as const },
  },
};
const IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const REJECTED = 422;

function rows() {
  return [
    product(1, {
      name: { en: "Desk lamp" },
      images: [{ id: 1, url: IMAGE, width: 1, height: 1, position: 1 }],
    }),
    product(2, { name: { en: "Floor lamp" }, status: "draft" }),
  ];
}

function card(title: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[data-slot="gallery-card"]')].find(
    (element) => element.textContent?.includes(title) === true,
  );
  if (found === undefined) throw new Error(`No card ${title}.`);
  return found;
}

afterEach(() => clearToasts());

describe("gallery view", () => {
  it("should_open_products_with_images_as_a_gallery_by_default", async () => {
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, rows()), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: {},
    });

    await expect.element(screen.getByRole("region", { name: "Products gallery" })).toBeVisible();
    await expect
      .element(
        screen.getByRole("group", { name: "Layout" }).getByRole("button", { name: "Gallery" }),
      )
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() => document.querySelector('[data-slot="gallery-card"] img')?.getAttribute("src"))
      .toBe(IMAGE);
    expect(card("Floor lamp").textContent).toContain("No image");
  });

  it.each([
    { width: 1440, labeled: true },
    { width: 820, labeled: false },
  ])("should_label_every_view_only_when_the_toolbar_has_room_at_$width", async (sizes) => {
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, rows()), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: {},
      viewport: { width: sizes.width, height: 900 },
    });
    const layout = screen.getByRole("group", { name: "Layout" });
    await expect.element(layout.getByRole("button", { name: "Table" })).toBeVisible();
    const shown = () =>
      [...layout.element().querySelectorAll("button")].map((button) => {
        const text = [...button.querySelectorAll("span")].find((span) => span.textContent !== "");
        return (text?.getBoundingClientRect().width ?? 0) > 1;
      });

    await expect.poll(shown).toEqual(shown().map(() => sizes.labeled));
  });

  it("should_put_two_cards_side_by_side_on_a_phone", async () => {
    await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, rows()), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: {},
      viewport: { width: 390, height: 844 },
    });
    await expect.poll(() => document.querySelectorAll('[data-slot="gallery-card"]').length).toBe(2);

    const tops = [...document.querySelectorAll('[data-slot="gallery-card"]')].map((element) =>
      Math.round(element.getBoundingClientRect().top),
    );
    expect(new Set(tops).size).toBe(1);
  });

  it("should_give_each_card_fact_its_own_line_on_a_phone", async () => {
    await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, rows()), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: {},
      viewport: { width: 390, height: 844 },
    });
    await expect.poll(() => document.querySelectorAll('[data-slot="gallery-card"]').length).toBe(2);

    for (const card of document.querySelectorAll('[data-slot="gallery-card"]')) {
      const facts = card.querySelector('[data-slot="card-facts"]');
      const starts = [...(facts?.children ?? [])].map((fact) =>
        Math.round(fact.getBoundingClientRect().left),
      );
      expect(starts.length).toBeGreaterThan(1);
      expect(new Set(starts).size).toBe(1);
    }
  });

  it("should_change_the_status_on_the_card_through_the_same_save_as_the_table", async () => {
    const sent: unknown[] = [];
    const data = rows();
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([
        http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, () =>
          HttpResponse.json({ data, meta: { total: data.length } }),
        ),
        lumen.list("categories", []),
        lumen.update(PRODUCTS, async () => {
          sent.push("saved");
          data[0] = { ...data[0], status: "archived" };
          return data[0];
        }),
      ]),
      statuses: STATUSES,
      views: {},
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    const lamp = screen.getByRole("listitem").filter({ hasText: "Desk lamp" });
    await lamp.getByRole("button", { name: /Change Status/ }).click();
    await screen.getByRole("option", { name: "Archived" }).click();

    await expect.poll(() => sent.length).toBe(1);
    await expect.poll(() => card("Desk lamp").textContent).toContain("Archived");
  });

  it("should_put_the_old_status_back_when_the_save_is_rejected", async () => {
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([
        lumen.list(PRODUCTS, rows()),
        lumen.list("categories", []),
        lumen.rejectUpdate(PRODUCTS, REJECTED, {
          message: "Invalid",
          errors: { status: ["A product with open orders can’t be archived."] },
        }),
      ]),
      statuses: STATUSES,
      views: {},
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    const lamp = screen.getByRole("listitem").filter({ hasText: "Desk lamp" });
    await lamp.getByRole("button", { name: /Change Status/ }).click();
    await screen.getByRole("option", { name: "Archived" }).click();

    await expect.element(screen.getByText(/can’t be archived/).first()).toBeVisible();
    expect(card("Desk lamp").textContent).toContain("Active");
  });

  it("should_select_cards_and_offer_bulk_actions", async () => {
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, rows()), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: {},
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    await screen.getByRole("checkbox", { name: "Select Desk lamp" }).click();
    await screen.getByRole("checkbox", { name: "Select Floor lamp" }).click();

    await expect.element(screen.getByText("2 selected")).toBeVisible();
    await screen.getByRole("button", { name: "Clear selection" }).click();
    await expect.element(screen.getByText("2 selected")).not.toBeInTheDocument();
  });

  it("should_open_the_peek_from_the_image_and_keep_the_table_reachable", async () => {
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([
        lumen.list(PRODUCTS, rows()),
        lumen.list("categories", []),
        lumen.record(PRODUCTS, () => rows()[0] ?? {}),
      ]),
      statuses: STATUSES,
      views: {},
    });
    await expect.element(screen.getByText("Desk lamp")).toBeVisible();

    await screen.getByRole("button", { name: "Open Desk lamp" }).click();
    await expect.poll(() => router.state.location.searchStr).toContain("peek=1");

    await userEvent.keyboard("{Escape}");
    await screen
      .getByRole("group", { name: "Layout" })
      .getByRole("button", { name: "Table" })
      .click();
    await expect.poll(() => router.state.location.searchStr).toContain("view=table");
    await expect.element(screen.getByRole("grid")).toBeVisible();
  });

  it("should_have_no_axe_violations_in_light_and_dark", async () => {
    await renderShell(`/${PRODUCTS}`, {
      admin: createTestAdmin([lumen.list(PRODUCTS, rows()), lumen.list("categories", [])]),
      statuses: STATUSES,
      views: {},
    });
    await expect.poll(() => document.querySelectorAll('[data-slot="gallery-card"]').length).toBe(2);

    expect(await axeInBothSchemes()).toEqual({ light: [], dark: [] });
  });
});
