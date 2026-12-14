import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, products } from "../factories";
import { axeViolations } from "../axe";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const CATEGORY_TREE = {
  resources: {
    categories: {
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
  { id: 3, name: "Floor lamps", parent_id: 1 },
  { id: 4, name: "Bulbs", parent_id: null },
];
const COUNTS = http.get(`${LUMEN_BASE_URL}/products/aggregate`, () =>
  HttpResponse.json({
    data: [
      { key: "2", value: 5 },
      { key: "3", value: 2 },
      { key: "4", value: 1 },
    ],
  }),
);

function admin(extra: Parameters<typeof createTestAdmin>[0] = [COUNTS]) {
  return createTestAdmin(
    [...extra, lumen.list("products", products(3)), lumen.list("categories", CATEGORIES)],
    CATEGORY_TREE,
  );
}

function tree() {
  return document.querySelector<HTMLElement>('[data-slot="tree-facet"] [role="tree"]');
}

describe("tree facet panel", () => {
  it("should_show_the_same_summed_counts_in_the_parent_rows_of_the_tree_table", async () => {
    await renderShell("/categories", { admin: admin() });

    const cell = (name: string) => {
      const row = [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')].find((item) =>
        item.textContent?.includes(name),
      );
      return row?.querySelector('td[data-col="products:count"]')?.textContent;
    };
    await expect.poll(() => cell("Lighting"), { timeout: 5_000 }).toBe("7");
    await expect.poll(() => cell("Desk lamps"), { timeout: 5_000 }).toBe("5");
  });

  it("should_show_the_category_tree_with_summed_counts_next_to_products", async () => {
    const { screen } = await renderShell("/products", { admin: admin() });

    const panel = screen.getByRole("tree", { name: "Categories" });
    await expect.element(panel.getByRole("treeitem", { name: /^Desk lamps/ })).toBeVisible();
    await expect
      .poll(() => panel.getByRole("treeitem", { name: /^Lighting/ }).element().textContent)
      .toBe("Lighting7");
  });

  it("should_filter_by_the_node_and_its_descendants_when_a_node_is_chosen", async () => {
    const { screen, router } = await renderShell("/products", { admin: admin() });

    await screen.getByRole("treeitem", { name: /^Lighting/ }).click();

    await expect
      .poll(() => new URLSearchParams(router.state.location.searchStr).getAll("f.category_id.in"))
      .toEqual(["1", "2", "3"]);
    await expect
      .element(screen.getByRole("treeitem", { name: /^Lighting/ }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(screen.getByText("Lighting", { exact: true }).last()).toBeVisible();
  });

  it("should_move_through_the_tree_with_arrow_keys", async () => {
    const { screen } = await renderShell("/products", { admin: admin() });
    const all = screen.getByRole("treeitem", { name: /^All/ });
    await expect.element(all).toBeVisible();
    all.element().focus();

    await userEvent.keyboard("{ArrowDown}");

    expect(document.activeElement?.textContent).toContain("Lighting");
    await userEvent.keyboard("{ArrowLeft}");
    expect(tree()?.querySelector('[aria-expanded="false"]')?.textContent).toContain("Lighting");
  });

  it("should_show_the_chosen_node_as_its_record_chip_with_the_path", async () => {
    await renderShell("/products?f.category_id.in=2", { admin: admin() });

    const chip = () => document.querySelector('[data-slot="facet-chip"]');
    await expect
      .poll(() => chip()?.querySelector('[data-slot="record-path"]')?.textContent)
      .toBe("Lighting");
    expect(chip()?.querySelector('[data-slot="chip"]')?.textContent).toBe("Desk lamps");
  });

  it("should_keep_a_filter_that_is_no_subtree_in_the_filter_bar", async () => {
    await renderShell("/products?f.category_id.in=2&f.category_id.in=4", { admin: admin() });

    await expect
      .poll(
        () => document.querySelector('[data-slot="filter-bar"] [data-slot="chip"]')?.textContent,
      )
      .toBe("Desk lamps");
    expect(document.querySelector('[data-slot="facet-chip"]')).toBeNull();
  });

  it("should_keep_every_list_action_inside_a_narrow_view_bar", async () => {
    const searchable = createTestAdmin(
      [COUNTS, lumen.list("products", products(3)), lumen.list("categories", CATEGORIES)],
      {
        resources: {
          ...CATEGORY_TREE.resources,
          products: { globalSearch: { title: "name" } },
        },
      },
    );
    await renderShell("/products", { admin: searchable, viewport: { width: 1040, height: 800 } });
    await expect.poll(() => tree()).not.toBeNull();

    const bar = document.querySelector('[data-slot="toolbar"]')?.getBoundingClientRect();
    const last = document
      .querySelector('[data-slot="new-record"] > :last-child')
      ?.getBoundingClientRect();
    expect(bar).toBeDefined();
    expect(last?.right).toBeLessThanOrEqual((bar?.right ?? 0) - 16);
  });

  it("should_show_the_whole_filter_chip_when_the_open_panel_tightens_the_bar", async () => {
    await renderShell("/products?f.status.eq=active&view=table", {
      admin: admin(),
      viewport: { width: 1280, height: 900 },
    });
    await expect.poll(() => tree()).not.toBeNull();
    await expect
      .poll(() => document.querySelector('[data-slot="filter-chips"] [data-slot="filter-chip"]'))
      .not.toBeNull();

    const clipped = () =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-slot="filter-chips"] [data-slot="filter-chip"], [data-slot="filter-chips"] [data-slot="filter-chip"] *',
        ),
      ].filter((part) => part.scrollWidth > part.clientWidth + 1).length;
    await expect.poll(clipped).toBe(0);
  });

  it("should_hide_counts_when_the_backend_cannot_count", async () => {
    const failing = http.get(`${LUMEN_BASE_URL}/products/aggregate`, () =>
      HttpResponse.json({ message: "Nope" }, { status: 500 }),
    );
    const { screen } = await renderShell("/products", { admin: admin([failing]) });

    const lighting = screen.getByRole("treeitem", { name: /^Lighting/ });
    await expect.element(lighting).toBeVisible();
    expect(lighting.element().textContent).toBe("Lighting");
  });

  it("should_have_no_axe_violations_with_the_panel_open", async () => {
    await renderShell("/products", { admin: admin() });
    await expect.poll(() => tree()).not.toBeNull();

    expect(await axeViolations()).toEqual([]);
  });
});
