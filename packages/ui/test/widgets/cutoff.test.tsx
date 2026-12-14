import { describe, expect, it } from "vitest";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ROWS = [
  product(1, { status: "active" }),
  product(2, { status: "draft" }),
  product(3, { status: "active" }),
  product(4, { status: "active" }),
];

describe("ranked lists with a cutoff", () => {
  it("should_rank_counted_rows_and_draw_the_line_after_the_nth", async () => {
    const admin = createTestAdmin([lumen.list("products", ROWS), lumen.list("categories", [])]);
    const { screen } = await renderShell("/products", {
      admin,
      cutoffs: {
        products: {
          after: 2,
          label: "Published above this line",
          countWhen: { field: "status", op: "eq", value: "active" },
        },
      },
    });
    await expect.element(screen.getByText("Product 4")).toBeVisible();

    const order = [...document.querySelectorAll("tbody tr")].map((row) =>
      row.getAttribute("data-slot") === "cutoff"
        ? "line"
        : (row.querySelector('[data-slot="row-rank"]')?.textContent ?? "-"),
    );
    expect(order).toEqual(["1", "-", "2", "line", "3"]);
    expect(document.querySelector('[data-slot="cutoff"]')?.textContent).toBe(
      "Published above this line",
    );
  });
});

describe("expandable rows", () => {
  it("should_open_a_row_into_the_rows_of_its_nested_list", async () => {
    const rows = [
      product(1, {
        variants: [product(11, { name: { en: "Brass" } }), product(12, { name: { en: "Steel" } })],
      }),
      product(2),
    ];
    const admin = createTestAdmin([lumen.list("products", rows), lumen.list("categories", [])]);
    const { screen } = await renderShell("/products", {
      admin,
      rows: { products: { children: "variants" } },
    });
    await expect.element(screen.getByText("Product 2")).toBeVisible();

    const toggle = screen.getByRole("button", { name: "Show 2 rows inside" });
    expect(toggle.element().querySelector("svg")?.getAttribute("data-slot")).toBe("chevron");
    await toggle.click();

    await expect.element(screen.getByText("Brass")).toBeVisible();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelectorAll('[data-slot="row-expand"]')).toHaveLength(1);
  });

  it("should_open_a_row_of_a_related_list_into_its_nested_list", async () => {
    const rows = [
      product(1, {
        category_id: 5,
        variants: [product(11, { name: { en: "Brass" } }), product(12, { name: { en: "Steel" } })],
      }),
      product(2, { category_id: 5 }),
    ];
    const admin = createTestAdmin([
      lumen.record("categories", () => ({ id: 5, name: { en: "Lighting" } })),
      lumen.list("products", rows),
      lumen.list("categories", []),
    ]);
    const { screen } = await renderShell("/categories/5", {
      admin,
      rows: { products: { children: "variants" } },
    });
    await expect.element(screen.getByText("Product 2")).toBeVisible();

    const toggle = screen.getByRole("button", { name: "Show 2 rows inside" });
    const header = document.querySelector('[data-slot="related-list"] thead th');
    const glyph = toggle.element().querySelector("svg")?.getBoundingClientRect().left ?? 0;
    const headerStart =
      header?.querySelector("svg, span")?.getBoundingClientRect().left ?? Number.NaN;
    expect(Math.round(glyph)).toBe(Math.round(headerStart));
    await toggle.click();

    await expect.element(screen.getByText("Brass")).toBeVisible();
  });

  it("should_open_a_row_into_its_own_line_fields_when_no_resource_is_named", async () => {
    const part = (name: string, type: "string" | "integer" | "money") => ({
      name,
      type,
      label: name.charAt(0).toUpperCase() + name.slice(1),
      nullable: false,
      readOnly: true,
      required: true,
    });
    const rows = [
      product(1, {
        lines: [
          { id: 1, sku: "CHAIR1OAKZW000001", site: "north" },
          { id: 2, sku: "CHAIR1OAKZW000002", site: "south" },
        ],
      }),
    ];
    const admin = createTestAdmin([lumen.list("products", rows), lumen.list("categories", [])], {
      resources: {
        products: {
          fields: {
            lines: {
              type: "list",
              label: "Lines",
              items: {
                ...part("line", "string"),
                type: "object",
                fields: [part("id", "integer"), part("sku", "string"), part("site", "string")],
              },
            },
          },
        },
      },
    });
    const { screen } = await renderShell("/products", {
      admin,
      rows: { products: { children: "lines" } },
    });

    await screen.getByRole("button", { name: "Show 2 rows inside" }).click();

    await expect.element(screen.getByText("CHAIR1OAKZW000002")).toBeVisible();
    await expect.element(screen.getByRole("columnheader", { name: /SKU/ }).first()).toBeVisible();
    const nested = [...document.querySelectorAll('[data-slot="preview-table"] thead th')].map(
      (th) => th.textContent?.trim(),
    );
    expect(nested).toEqual(["SKU", "Site"]);
  });
});
