import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const OVERRIDES = {
  resources: {
    categories: {
      globalSearch: { title: "name" },
      fields: {
        parent_id: {
          label: "Parent",
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
  },
};
const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: 2, name: "Desk lamps", parent_id: 1 },
  { id: 3, name: "Brass desk lamps", parent_id: 2 },
];
const LEAF = CATEGORIES[2] ?? {};

function admin() {
  return createTestAdmin(
    [lumen.list("categories", CATEGORIES), lumen.record("categories", () => LEAF), ...emptyLists()],
    OVERRIDES,
  );
}

const WIDE = { width: 1440, height: 900 } as const;

function tableAdmin() {
  return createTestAdmin(
    [
      lumen.list("categories", CATEGORIES),
      lumen.record("categories", () => LEAF),
      lumen.list("products", [product(1, { category_id: 3 })]),
      ...emptyLists(),
    ],
    OVERRIDES,
  );
}

function crumbTexts(): string[] {
  return [...document.querySelectorAll('nav[aria-label="Breadcrumb"] ol > li')]
    .map((item) => item.textContent ?? "")
    .filter((text) => text !== "/" && text !== "");
}

describe("ancestor paths", () => {
  it("should_show_the_ancestor_path_of_a_hierarchical_hit_in_the_palette", async () => {
    const { screen } = await renderShell("/orders", { admin: admin() });
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
    await userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}");
    await expect.element(screen.getByRole("combobox")).toHaveFocus();
    await userEvent.keyboard("brass");

    const hit = screen.getByRole("option", { name: /Brass desk lamps/ });
    await expect.element(hit).toBeVisible();
    await expect
      .poll(() => hit.element().querySelector('[data-slot="record-path"]')?.textContent)
      .toBe("LightingDesk lamps");
  });

  it("should_end_every_palette_hit_with_its_resource_icon_at_the_same_edge", async () => {
    const { screen } = await renderShell("/orders", { admin: admin() });
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
    await userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}");
    await expect.element(screen.getByRole("combobox")).toHaveFocus();
    await userEvent.keyboard("lamps");
    await expect.element(screen.getByRole("option", { name: /Brass desk lamps/ })).toBeVisible();

    const edges = [...document.querySelectorAll("[cmdk-group-items] [cmdk-item]")]
      .filter((item) => item.getAttribute("data-value")?.startsWith("categories:") === true)
      .map((item) => {
        const icons = [...item.querySelectorAll("svg")].filter((icon) =>
          icon.checkVisibility({ opacityProperty: true }),
        );
        return Math.round(icons.at(-1)?.getBoundingClientRect().right ?? 0);
      });

    expect(edges.length).toBeGreaterThan(1);
    expect(new Set(edges).size).toBe(1);
  });

  it("should_list_the_ancestors_in_the_breadcrumb_of_a_nested_record", async () => {
    await renderShell("/categories/3", { admin: admin() });

    await expect
      .poll(crumbTexts)
      .toEqual(["Lumen Store", "Categories", "Lighting", "Desk lamps", "Brass desk lamps"]);
  });

  it("should_show_the_ancestor_path_next_to_a_nested_record_title", async () => {
    await renderShell("/categories/3", { admin: admin() });

    await expect
      .poll(
        () =>
          document.querySelector('[data-slot="title-line"] [data-slot="record-path"]')?.textContent,
      )
      .toBe("LightingDesk lamps");
  });

  it("should_show_the_whole_ancestor_path_in_a_table_cell_when_the_column_has_room", async () => {
    const { screen } = await renderShell("/products", { admin: tableAdmin(), viewport: WIDE });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();

    const path = () => document.querySelector('table[role="grid"] [data-slot="record-path"]');
    await expect.poll(() => path()?.textContent).toBe("LightingDesk lamps");
    await expect
      .poll(() =>
        [...(path()?.querySelectorAll(".truncate") ?? [])].every(
          (part) => part.scrollWidth <= part.clientWidth,
        ),
      )
      .toBe(true);
  });
});
