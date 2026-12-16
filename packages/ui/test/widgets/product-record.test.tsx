import { http } from "msw";
import { describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PIXEL =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><rect width='8' height='8' fill='%23888'/></svg>";
const LAMP_ID = 7;
const DESK_LAMPS = 4;
const CHIP_LINE_PX = 32;
const PHONE = { width: 390, height: 844 } as const;
const ONE_LINE_PX = 24;
const RATIO_TOLERANCE = 0.02;
const LONG_TITLE = "Brushed brass adjustable desk lamp with a linen shade";
const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: DESK_LAMPS, name: "Desk lamps", parent_id: 1 },
];
const OVERRIDES = {
  resources: {
    products: { fields: { image_url: { type: "image" as const, readOnly: true } } },
    categories: {
      fields: {
        parent_id: {
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
  },
};
const LAMP = product(LAMP_ID, {
  name: { en: "Halo desk lamp", de: "Halo Tischleuchte" },
  description: { en: "A warm pool of light for late reading." },
  category_id: DESK_LAMPS,
  image_url: `${PIXEL}#primary`,
  images: [
    { id: 11, url: `${PIXEL}#a`, width: 8, height: 8, position: 0 },
    { id: 12, url: `${PIXEL}#b`, width: 8, height: 8, position: 1 },
  ],
  tags: [],
});

function lampAdmin(
  category = lumen.record("categories", () => CATEGORIES[1] ?? {}),
  categories = lumen.list("categories", CATEGORIES),
) {
  return createTestAdmin(
    [
      lumen.record("products", () => LAMP),
      lumen.list("products", [LAMP]),
      category,
      categories,
      lumen.list("tags", []),
    ],
    OVERRIDES,
  );
}

function pending() {
  return new Promise<never>(() => undefined);
}

async function openPeek() {
  const { screen } = await renderShell(`/products?peek=${String(LAMP_ID)}`, { admin: lampAdmin() });
  const peek = screen.getByRole("dialog", { name: "Record preview" });
  await expect.element(peek.getByRole("heading", { name: "Images" })).toBeVisible();
  return peek.element();
}

function headings(scope: Element): string[] {
  return [...scope.querySelectorAll("h2")].map((heading) => heading.textContent ?? "");
}

function section(scope: Element, title: string): Element {
  const heading = [...scope.querySelectorAll("h2")].find((node) => node.textContent === title);
  const found = heading?.closest("section");
  if (found === null || found === undefined) throw new Error(`No ${title} section.`);
  return found;
}

describe("product record", () => {
  it("should_show_images_only_as_the_gallery_when_the_record_has_one", async () => {
    const peek = await openPeek();

    expect(peek.querySelectorAll('[data-slot="gallery-tile"]')).toHaveLength(2);
    expect(peek.querySelector('[data-slot="record-image"]')).toBeNull();
  });

  it("should_show_a_hierarchical_relation_as_one_breadcrumb_chip_without_counts", async () => {
    const peek = await openPeek();
    await expect.poll(() => section(peek, "Category").textContent).toContain("Lighting");

    const category = section(peek, "Category");
    const chip = category.querySelector('[data-slot="chip"]');
    expect(chip?.textContent).toBe("Desk lamps");
    const line = category.querySelector('[data-slot="relation-card"]');
    expect(line?.getBoundingClientRect().height).toBeLessThanOrEqual(CHIP_LINE_PX);
    expect(category.querySelectorAll('[data-slot="detail-row"]')).toHaveLength(0);
  });

  it("should_name_the_relation_link_when_the_related_record_is_still_loading", async () => {
    const admin = lampAdmin(
      http.get(`${LUMEN_BASE_URL}/categories/:id`, pending),
      lumen.list("categories", CATEGORIES, pending),
    );
    const { screen } = await renderShell(`/products/${String(LAMP_ID)}`, { admin });
    await expect.element(screen.getByRole("heading", { name: "Images" })).toBeVisible();

    const link = section(document.body, "Category").querySelector("a");

    expect(link?.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    await expect
      .element(screen.getByRole("link", { name: `#${String(DESK_LAMPS)}` }))
      .toBeVisible();
  });

  it("should_put_translated_content_right_after_the_facts", async () => {
    const peek = await openPeek();

    expect(headings(peek).slice(0, 2)).toEqual(["Description", "Images"]);
  });

  it("should_show_tags_in_the_facts_and_offer_to_add_one_when_there_are_none", async () => {
    const peek = await openPeek();

    const facts = peek.querySelector('[data-slot="facts"]');
    const terms = [...(facts?.querySelectorAll("dt") ?? [])].map((term) => term.textContent);
    expect(terms).toContain("Tags");
    expect(facts?.querySelector('[data-slot="linked-records"] button')?.textContent).toContain(
      "Add tag",
    );
    expect(headings(peek)).not.toContain("Tags");
  });

  it("should_put_the_remove_button_inside_its_tag_when_tags_are_editable", async () => {
    const tagged = { ...LAMP, tags: [{ id: 3, name: "New arrival" }] };
    const admin = createTestAdmin(
      [
        lumen.record("products", () => tagged),
        lumen.list("products", [tagged]),
        lumen.record("categories", () => CATEGORIES[1] ?? {}),
        lumen.list("categories", CATEGORIES),
        lumen.list("tags", [{ id: 3, name: "New arrival" }]),
      ],
      OVERRIDES,
    );
    const { screen } = await renderShell(`/products?peek=${String(LAMP_ID)}`, { admin });
    const remove = screen.getByRole("button", { name: "Remove New arrival" });
    await expect.element(remove).toBeVisible();

    const tag = remove.element().closest('[data-slot="tag"]');
    expect(tag?.textContent).toContain("New arrival");
  });

  it("should_order_the_page_like_the_peek", async () => {
    const { screen } = await renderShell(`/products/${String(LAMP_ID)}`, {
      admin: lampAdmin(),
      records: { products: "standard" },
    });
    await expect.element(screen.getByRole("heading", { name: "Images" })).toBeVisible();
    const page = document.querySelector('[data-slot="record-page"]');
    if (page === null) throw new Error("No record page.");

    const main = headings(page).filter((title) => title === "Description" || title === "Images");
    expect(main).toEqual(["Description", "Images"]);
    expect(page.querySelector('[data-slot="record-image"]')).toBeNull();
  });

  it("should_lead_with_the_title_and_actions_before_the_image_when_the_screen_is_a_phone", async () => {
    const { screen } = await renderShell(`/products/${String(LAMP_ID)}`, {
      admin: lampAdmin(),
      viewport: PHONE,
    });
    const title = screen.getByRole("heading", { level: 1, name: "Halo desk lamp" });
    await expect.element(title).toBeVisible();
    await expect.poll(() => document.querySelector('[data-slot="record-hero"]')).not.toBeNull();

    const hero = document.querySelector('[data-slot="record-hero"]')?.getBoundingClientRect();
    expect(title.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(hero?.top ?? 0);
  });

  it("should_wrap_a_long_title_instead_of_cutting_it_when_the_screen_is_a_phone", async () => {
    const long = { ...LAMP, name: { en: LONG_TITLE } };
    const admin = createTestAdmin(
      [
        lumen.record("products", () => long),
        lumen.list("products", [long]),
        lumen.record("categories", () => CATEGORIES[1] ?? {}),
        lumen.list("categories", CATEGORIES),
        lumen.list("tags", []),
      ],
      OVERRIDES,
    );
    const { screen } = await renderShell(`/products/${String(LAMP_ID)}`, {
      admin,
      viewport: PHONE,
    });
    const title = screen.getByRole("heading", { level: 1, name: LONG_TITLE });
    await expect.element(title).toBeVisible();

    const element = title.element();
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
    expect(element.getBoundingClientRect().height).toBeGreaterThan(ONE_LINE_PX);
  });

  it("should_show_the_next_picture_when_the_first_one_does_not_load", async () => {
    const broken = {
      ...LAMP,
      images: [{ id: 11, url: "data:image/gif;base64,AAAA", width: 8, height: 8, position: 0 }],
    };
    const admin = createTestAdmin(
      [
        lumen.record("products", () => broken),
        lumen.list("products", [broken]),
        lumen.record("categories", () => CATEGORIES[1] ?? {}),
        lumen.list("categories", CATEGORIES),
        lumen.list("tags", []),
      ],
      OVERRIDES,
    );
    await renderShell(`/products/${String(LAMP_ID)}`, { admin });

    await expect
      .poll(() => document.querySelector('[data-slot="record-hero"]')?.getAttribute("src"))
      .toBe(`${PIXEL}#primary`);
  });

  it("should_fit_the_hero_frame_to_the_image_so_no_bars_show_beside_it", async () => {
    await renderShell(`/products/${String(LAMP_ID)}`, { admin: lampAdmin() });
    await expect
      .poll(() => document.querySelector<HTMLImageElement>('[data-slot="record-hero"]')?.complete)
      .toBe(true);

    const hero = document.querySelector<HTMLImageElement>('[data-slot="record-hero"]');
    const box = hero?.getBoundingClientRect();
    const frame = (box?.width ?? 0) / (box?.height ?? 1);
    const image = (hero?.naturalWidth ?? 0) / (hero?.naturalHeight ?? 1);
    expect(Math.abs(frame - image)).toBeLessThan(RATIO_TOLERANCE);
  });

  it("should_start_the_hero_at_the_media_column_edge_when_the_image_is_narrower", async () => {
    await renderShell(`/products/${String(LAMP_ID)}`, {
      admin: lampAdmin(),
      viewport: { width: 1440, height: 900 },
    });
    await expect
      .poll(() => document.querySelector<HTMLImageElement>('[data-slot="record-hero"]')?.complete)
      .toBe(true);

    const hero = document.querySelector('[data-slot="record-hero"]');
    const column = hero?.parentElement?.getBoundingClientRect();
    const box = hero?.getBoundingClientRect();
    expect(box?.width).toBeLessThan(column?.width ?? 0);
    expect(box?.left).toBe(column?.left);
  });

  it("should_dim_product_images_slightly_when_the_theme_is_dark", async () => {
    await renderShell(`/products/${String(LAMP_ID)}`, { admin: lampAdmin() });
    await expect.poll(() => document.querySelector('[data-slot="record-hero"]')).not.toBeNull();
    await commands.emulateColorScheme("dark");
    try {
      await expect.poll(() => document.documentElement.classList.contains("dark")).toBe(true);
      const images = [...document.querySelectorAll("main img")];
      expect(images.length).toBeGreaterThan(1);
      expect(images.map((image) => getComputedStyle(image).filter)).toEqual(
        images.map(() => "brightness(0.9)"),
      );
    } finally {
      await commands.emulateColorScheme("light");
    }
  });
});
