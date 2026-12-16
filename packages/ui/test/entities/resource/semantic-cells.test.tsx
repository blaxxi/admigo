import type { Admin } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { Cell, EmbeddedCard } from "../../../src/entities/resource";
import { createTestAdmin, lumenSpecWith, product } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const SPEC = lumenSpecWith({
  ProductResource: {
    year: { type: ["integer", "null"] },
    catalog_id: { type: ["integer", "null"] },
    sales_count: { type: "integer" },
    website: { type: ["string", "null"] },
    homepage: { type: ["string", "null"], format: "uri" },
    notes: { type: ["string", "null"] },
    released: { type: ["string", "null"] },
    locale: { type: "string", enum: ["en", "de"] },
  },
  OrderResource: {
    product_summary: {
      type: "object",
      properties: {
        id: { type: "integer" },
        slug: { type: "string" },
        name: { type: "string" },
        image_url: { type: ["string", "null"] },
        price: { type: "number" },
      },
    },
  },
});
const COVER =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='60'><rect width='40' height='60' fill='teal'/></svg>";
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const YEAR = 1995;
const CATALOG_ID = 291457;
const SALES = 12345;
const SITE = "https://www.northwind.example/products/291457/nightstand";

function testAdmin(): Admin {
  return createTestAdmin([], {}, {}, SPEC);
}

function cellFor(admin: Admin, name: string, record: Readonly<Record<string, unknown>>) {
  const def = admin.resource("products").def;
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`products has no ${name} field`);
  return <Cell def={def} field={field} record={record} />;
}

describe("semantic cells", () => {
  it("should_write_years_and_identifiers_without_grouping_and_counts_with_it", async () => {
    const admin = testAdmin();
    const record = product(1, { year: YEAR, catalog_id: CATALOG_ID, sales_count: SALES });

    const screen = await renderWithProviders(
      <>
        {cellFor(admin, "year", record)}
        {cellFor(admin, "catalog_id", record)}
        {cellFor(admin, "sales_count", record)}
      </>,
      { admin },
    );

    await expect.element(screen.getByText("1995", { exact: true })).toBeVisible();
    const id = screen.getByText("291457", { exact: true });
    await expect.element(id).toBeVisible();
    expect(getComputedStyle(id.element()).fontFamily).toMatch(/mono/i);
    await expect.element(screen.getByText("12,345", { exact: true })).toBeVisible();
  });

  it("should_link_a_web_address_in_a_new_tab_by_its_host_and_tail", async () => {
    const admin = testAdmin();

    const screen = await renderWithProviders(
      cellFor(admin, "website", product(1, { website: SITE })),
      { admin },
    );

    const link = screen.getByRole("link", { name: /northwind\.example\/…\/nightstand/ });
    await expect.element(link).toHaveAttribute("href", SITE);
    await expect.element(link).toHaveAttribute("target", "_blank");
    await expect.element(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect.element(link).toHaveAttribute("title", SITE);
  });

  it("should_keep_unsafe_schemes_as_plain_text_when_a_value_is_not_a_web_address", async () => {
    const admin = testAdmin();
    const attack = "javascript:alert(document.cookie)";

    const screen = await renderWithProviders(
      cellFor(admin, "notes", product(1, { notes: attack })),
      { admin },
    );

    await expect.element(screen.getByText(attack)).toBeVisible();
    expect(document.querySelector("a")).toBeNull();
  });

  it("should_show_an_iso_timestamp_in_a_text_column_as_a_date", async () => {
    const admin = testAdmin();

    const screen = await renderWithProviders(
      cellFor(admin, "released", product(1, { released: "2025-03-04T10:00:00.000000Z" })),
      { admin },
    );

    await expect.element(screen.getByText(/Mar 4, 2025/)).toBeVisible();
  });

  it("should_name_a_language_when_a_locale_enum_holds_a_code", async () => {
    const admin = testAdmin();

    const screen = await renderWithProviders(
      cellFor(admin, "locale", product(1, { locale: "de" })),
      { admin },
    );

    await expect.element(screen.getByText("German", { exact: true })).toBeVisible();
  });

  it("should_show_the_raw_code_in_monospace_when_a_locale_has_the_code_format", async () => {
    const admin = testAdmin();
    const def = admin.resource("products").def;
    const locale = def.fields.find((candidate) => candidate.name === "locale");
    if (locale === undefined) throw new Error("products has no locale field");
    const field = { ...locale, format: "code", transform: "uppercase" as const };

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={product(1, { locale: "de" })} />,
      { admin },
    );

    const code = screen.getByText("DE", { exact: true });
    await expect.element(code).toBeVisible();
    expect(getComputedStyle(code.element()).fontFamily).toMatch(/mono/iu);
    expect(code.element().getAttribute("title")).toBe("German");
  });

  it("should_keep_the_full_value_in_the_title_when_a_string_has_the_code_format", async () => {
    const admin = testAdmin();
    const def = admin.resource("products").def;
    const notes = def.fields.find((candidate) => candidate.name === "notes");
    if (notes === undefined) throw new Error("products has no notes field");
    const model = "model-large-2025-09-29";

    const screen = await renderWithProviders(
      <Cell def={def} field={{ ...notes, format: "code" }} record={product(1, { notes: model })} />,
      { admin },
    );

    const code = screen.getByText(model, { exact: true });
    await expect.element(code).toBeVisible();
    expect(code.element().className).toMatch(/font-mono/u);
    expect(code.element().getAttribute("title")).toBe(model);
  });

  it("should_write_a_string_identifier_in_monospace", async () => {
    const admin = testAdmin();
    const def = admin.resource("products").def;
    const notes = def.fields.find((candidate) => candidate.name === "notes");
    if (notes === undefined) throw new Error("products has no notes field");

    const screen = await renderWithProviders(
      <Cell
        def={def}
        field={{ ...notes, format: "identifier" }}
        record={product(1, { notes: "nightstand" })}
      />,
      { admin },
    );

    const code = screen.getByText("nightstand", { exact: true });
    await expect.element(code).toBeVisible();
    expect(code.element().className).toMatch(/font-mono/u);
  });

  it("should_show_an_image_field_as_a_contained_thumbnail_that_opens_a_lightbox", async () => {
    const admin = testAdmin();
    const src = COVER;

    const screen = await renderWithProviders(
      cellFor(admin, "image_url", product(1, { image_url: src })),
      { admin },
    );

    const image = document.querySelector<HTMLImageElement>('[data-slot="image-cell"] img');
    expect(image?.getAttribute("src")).toBe(src);
    expect(image?.getAttribute("loading")).toBe("lazy");
    expect(image === null ? "" : getComputedStyle(image).objectFit).toBe("contain");
    expect(document.body.textContent).not.toContain(src);
    await userEvent.click(screen.getByRole("button", { name: /open/i }));
    await expect.element(screen.getByRole("dialog")).toBeVisible();
  });

  it("should_fill_an_empty_picture_column_with_the_record's_first_photo", async () => {
    const admin = testAdmin();
    const photo = { id: 1, url: COVER, width: 40, height: 60, position: 0 };

    await renderWithProviders(
      cellFor(admin, "image", product(1, { image: null, image_url: null, images: [photo] })),
      { admin },
    );

    const image = document.querySelector('[data-slot="image-cell"] img');
    expect(image?.getAttribute("src")).toBe(COVER);
  });

  it("should_load_a_root_relative_picture_from_the_api_host", async () => {
    const pixel = Uint8Array.from(atob(PNG), (char) => char.charCodeAt(0));
    const admin = createTestAdmin(
      [
        http.get(
          "http://lumen.test/storage/:file",
          () => new HttpResponse(pixel, { headers: { "content-type": "image/png" } }),
        ),
      ],
      {},
      {},
      SPEC,
    );

    const screen = await renderWithProviders(
      <>
        {cellFor(admin, "image_url", product(1, { image_url: "/storage/lamp.png" }))}
        {cellFor(admin, "homepage", product(1, { homepage: "http://lumen.test/storage/lamp.jpg" }))}
      </>,
      { admin },
    );
    await expect.poll(() => document.querySelectorAll("img").length).toBe(2);

    const sources = [...document.querySelectorAll("img")].map((image) => image.getAttribute("src"));
    expect(sources).toEqual([
      "http://lumen.test/storage/lamp.png",
      "http://lumen.test/storage/lamp.jpg",
    ]);
    expect(screen.container.textContent).not.toContain("/storage/");
  });

  it("should_show_a_stored_path_as_text_when_an_image_field_holds_no_address", async () => {
    const admin = testAdmin();
    const stored = "products/seed/halo-lamp.svg";

    const screen = await renderWithProviders(
      cellFor(admin, "image_url", product(1, { image_url: stored })),
      { admin },
    );

    await expect.element(screen.getByText(stored)).toBeVisible();
    expect(document.querySelector("img")).toBeNull();
  });

  it("should_show_the_picture_when_a_link_points_at_an_image_file_on_the_admin_host", async () => {
    const admin = testAdmin();
    const picture = `${location.origin}/products/291457/nightstand.JPG?w=640`;

    await renderWithProviders(
      <>
        {cellFor(admin, "homepage", product(1, { homepage: picture }))}
        {cellFor(admin, "homepage", product(1, { homepage: SITE }))}
      </>,
      { admin },
    );

    const pictures = document.querySelectorAll('[data-slot="image-cell"] img');
    expect([...pictures].map((image) => image.getAttribute("src"))).toEqual([picture]);
  });

  it("should_keep_a_link_when_a_picture_lives_on_another_host_or_in_free_text", async () => {
    const admin = testAdmin();
    const picture = "https://cdn.northwind.example/products/291457/nightstand.jpg";

    const screen = await renderWithProviders(
      <>
        {cellFor(admin, "homepage", product(1, { homepage: picture }))}
        {cellFor(admin, "notes", product(1, { notes: picture }))}
      </>,
      { admin },
    );

    await expect.element(screen.getByRole("link").first()).toHaveAttribute("href", picture);
    expect(document.querySelector("img")).toBeNull();
  });

  it("should_show_an_embedded_record_as_a_card_with_its_picture_title_and_link", async () => {
    const admin = testAdmin();
    const field = admin.resource("orders").def.fields.find((f) => f.name === "product_summary");
    if (field === undefined) throw new Error("orders has no product summary");
    const value = { id: 7, slug: "halo-lamp", name: "Halo desk lamp", image_url: COVER, price: 49 };

    const screen = await renderWithProviders(<EmbeddedCard field={field} value={value} />, {
      admin,
    });

    const link = screen.getByRole("link", { name: /Halo desk lamp/ });
    await expect.element(link).toHaveAttribute("href", "/products/7");
    expect(document.body.textContent).not.toContain("halo-lamp");
    expect(document.body.textContent).not.toContain(COVER);
    await expect
      .poll(() => document.querySelector('[data-slot="avatar-image"]')?.getAttribute("src"))
      .toBe(COVER);
  });
});
