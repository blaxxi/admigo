import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { http, HttpResponse } from "msw";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { lintRendered } from "../visual-lint";
import "../../src/app/styles/styles.css";

const CATEGORY_TREE = {
  resources: {
    categories: {
      fields: {
        parent_id: {
          label: "Parent",
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
          filterOps: ["eq" as const, "in" as const],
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
const CUSTOMER = customer(2, { name: "Ada Lovelace" });
const PAID_COUNT = 7;

function categoriesAdmin() {
  return createTestAdmin(
    [lumen.list("categories", CATEGORIES), lumen.record("categories", () => CATEGORIES[1] ?? {})],
    CATEGORY_TREE,
  );
}

function ordersAdmin() {
  return createTestAdmin([
    lumen.list("orders", [order(1, { customer: CUSTOMER, customer_id: 2 })]),
    lumen.list("customers", [CUSTOMER]),
    lumen.record("customers", () => CUSTOMER),
  ]);
}

const LONG_CUSTOMER = customer(3, {
  name: "Augusta Ada King, Countess of Lovelace and Baroness of the Nettlestead estates",
});
const NARROW = { width: 1024, height: 800 } as const;

function longAdmin() {
  return createTestAdmin([
    lumen.list("orders", [order(1, { customer: LONG_CUSTOMER, customer_id: 3 })]),
    lumen.list("customers", [LONG_CUSTOMER]),
    lumen.record("customers", () => LONG_CUSTOMER),
  ]);
}

const COUNTESS = customer(4, { name: "Augusta Ada King, Countess of Lovelace" });

function countessAdmin() {
  return createTestAdmin([
    lumen.list("orders", [order(1, { customer: COUNTESS, customer_id: 4 })]),
    lumen.list("customers", [COUNTESS]),
    lumen.record("customers", () => COUNTESS),
  ]);
}

function filterBar(): Element | null {
  return document.querySelector('[data-slot="toolbar"] [data-slot="filter-bar"]');
}

describe("relation filters", () => {
  it("should_fold_toolbar_labels_to_icons_so_a_single_filter_shows_in_full", async () => {
    await renderShell("/orders?f.customer_id.eq=4", {
      admin: countessAdmin(),
      viewport: { width: 1180, height: 800 },
    });
    await expect
      .poll(() => filterBar()?.querySelector('[data-slot="chip"]')?.textContent)
      .toContain(COUNTESS["name"]);

    const parts = () => [
      ...(filterBar()?.querySelectorAll<HTMLElement>('[data-slot="filter-chip"] *') ?? []),
    ];
    await expect
      .poll(() => parts().every((part) => part.scrollWidth <= part.clientWidth + 1))
      .toBe(true);
  });

  it("should_fold_filters_only_when_they_do_not_fit", async () => {
    const { screen } = await renderShell("/orders?f.customer_id.eq=2&f.status.eq=paid", {
      admin: ordersAdmin(),
      viewport: { width: 1440, height: 900 },
    });
    await expect
      .poll(() => filterBar()?.querySelectorAll('[data-slot="filter-chip"]').length)
      .toBe(2);

    const chips = [...(filterBar()?.querySelectorAll('[data-slot="filter-chip"]') ?? [])];
    await expect
      .poll(() => chips.every((chip) => chip.checkVisibility({ visibilityProperty: true })))
      .toBe(true);
    expect(screen.getByRole("button", { name: /more filter/ }).query()).toBeNull();
  });

  it("should_move_a_single_filter_to_its_own_row_when_the_toolbar_cannot_fit_it", async () => {
    await renderShell("/orders?f.customer_id.eq=3", { admin: longAdmin(), viewport: NARROW });
    const anyBar = () => document.querySelector('[data-slot="filter-bar"]');
    await expect
      .poll(() => anyBar()?.querySelector('[data-slot="chip"]')?.textContent)
      .toContain(LONG_CUSTOMER["name"]);

    const parts = () => [
      ...(anyBar()?.querySelectorAll<HTMLElement>('[data-slot="filter-chip"] *') ?? []),
    ];
    await expect
      .poll(() => parts().every((part) => part.scrollWidth <= part.clientWidth + 1))
      .toBe(true);
    expect(
      document.querySelector('[data-slot="filter-row"] [data-slot="filter-bar"]'),
    ).not.toBeNull();
  });

  it("should_show_a_relation_filter_value_as_the_record_chip_when_filtering_by_it", async () => {
    await renderShell("/orders?f.customer_id.eq=2", { admin: ordersAdmin() });

    await expect
      .poll(() => filterBar()?.querySelector('[data-slot="chip"]')?.textContent)
      .toContain("Ada Lovelace");
  });

  it("should_name_a_numeric_record_in_a_many_value_chip", async () => {
    const admin = createTestAdmin([lumen.list("orders", []), lumen.list("customers", [CUSTOMER])], {
      resources: { orders: { fields: { customer_id: { filterOps: ["in"] } } } },
    });
    const { screen } = await renderShell("/orders?f.customer_id.in=2", { admin });

    await expect
      .element(screen.getByRole("button", { name: "Ada Lovelace", exact: true }))
      .toBeInTheDocument();
  });

  it("should_show_the_ancestor_path_in_a_hierarchical_filter_chip", async () => {
    await renderShell("/categories?f.parent_id.eq=2", { admin: categoriesAdmin() });

    await expect
      .poll(() => filterBar()?.querySelector('[data-slot="record-path"]')?.textContent)
      .toBe("Lighting");
    expect(filterBar()?.querySelector('[data-slot="chip"]')?.textContent).toBe("Desk lamps");
  });

  it("should_pick_a_hierarchical_filter_value_from_a_tree", async () => {
    const { screen, router } = await renderShell("/categories?f.parent_id.eq=4", {
      admin: categoriesAdmin(),
    });
    const value = screen.getByRole("button", { name: "Bulbs", exact: true });
    await expect.element(value).toBeVisible();
    await userEvent.click(value);

    const tree = screen.getByRole("tree");
    const lamps = tree.getByRole("treeitem", { name: /Desk lamps/ });
    await expect.element(lamps).toHaveAttribute("aria-level", "2");
    await lamps.click();
    await expect
      .poll(() => new URLSearchParams(router.state.location.searchStr).get("f.parent_id.eq"))
      .toBe("2");
  });

  it("should_show_a_placed_date_filter_as_a_short_date_and_edit_it_in_a_calendar", async () => {
    const { screen } = await renderShell("/orders?f.placed_on.eq=2025-11-12", {
      admin: ordersAdmin(),
    });

    await expect.poll(() => filterBar()?.textContent).toContain("Nov 12, 2025");
    await screen.getByRole("button", { name: /Nov 12, 2025/ }).click();
    await expect.element(screen.getByRole("grid", { name: /November 2025/ })).toBeVisible();
  });

  it("should_mark_filter_fields_with_their_type_icon_and_statuses_with_their_glyph", async () => {
    const { screen } = await renderShell("/orders", {
      admin: ordersAdmin(),
      statuses: { "orders.status": { paid: { glyph: "half", hue: "blue" } } },
    });

    await screen.getByRole("button", { name: "Filter" }).click();
    const status = screen.getByRole("option", { name: /Status/ });
    await expect.element(status).toBeVisible();
    expect(status.element().querySelector("svg")).not.toBeNull();
    await status.click();
    const paid = screen.getByRole("option", { name: /Paid/ });
    await expect.element(paid).toBeVisible();
    expect(paid.element().querySelector("svg[data-hue]")).not.toBeNull();
  });

  it("should_open_the_values_at_once_with_is_preselected_when_a_status_field_is_picked", async () => {
    const { screen } = await renderShell("/orders", {
      admin: ordersAdmin(),
      statuses: { "orders.status": { paid: { glyph: "half", hue: "blue" } } },
    });

    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Status/ }).click();

    await expect.element(screen.getByRole("option", { name: /Paid/ })).toBeVisible();
    expect(filterBar()?.textContent).not.toContain("Select condition");
    expect(filterBar()?.textContent).toContain("is");
  });

  it("should_drop_a_half_built_filter_when_its_value_picker_is_dismissed", async () => {
    const { screen } = await renderShell("/orders", {
      admin: ordersAdmin(),
      statuses: { "orders.status": { paid: { glyph: "half", hue: "blue" } } },
    });
    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Status/ }).click();
    await expect.element(screen.getByRole("option", { name: /Paid/ })).toBeVisible();

    await userEvent.keyboard("{Escape}");

    await expect.poll(() => filterBar()?.textContent ?? "").not.toContain("Status");
  });
});

describe("filter option counts", () => {
  it("should_show_how_many_rows_each_status_holds", async () => {
    const counts = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
      HttpResponse.json({ data: [{ key: "paid", value: PAID_COUNT }] }),
    );
    const admin = createTestAdmin([
      counts,
      lumen.list("orders", [order(1, { customer: CUSTOMER, customer_id: 2 })]),
      lumen.list("customers", [CUSTOMER]),
    ]);
    const { screen } = await renderShell("/orders", { admin });

    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Status/ }).click();

    const paid = screen.getByRole("option", { name: /Paid/ });
    await expect.element(paid).toBeVisible();
    await expect
      .poll(
        () =>
          paid.element().querySelector('[data-slot="filter-menu-count"] [aria-hidden="true"]')
            ?.textContent,
      )
      .toBe(String(PAID_COUNT));
  });
});

describe("huge filter option counts", () => {
  const HUGE = 541_232_286_615_744;
  const EXACT = HUGE.toLocaleString("en-US");
  const COMPACT = "541.2T";

  async function openStatus() {
    const counts = http.get(`${LUMEN_BASE_URL}/orders/aggregate`, () =>
      HttpResponse.json({ data: [{ key: "paid", value: HUGE }] }),
    );
    const admin = createTestAdmin([
      counts,
      lumen.list("orders", [order(1, { customer: CUSTOMER, customer_id: 2 })]),
      lumen.list("customers", [CUSTOMER]),
    ]);
    const { screen } = await renderShell("/orders", { admin });
    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Status/ }).click();
    const paid = screen.getByRole("option", { name: /Paid/ });
    await expect
      .poll(() => paid.element().querySelector('[data-slot="filter-menu-count"]'))
      .not.toBeNull();
    return { screen, paid };
  }

  function part(option: Element, slot: string): HTMLElement {
    const found = option.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    if (found === null) throw new Error(`No ${slot}`);
    return found;
  }

  function apart(left: DOMRect, right: DOMRect): boolean {
    return left.right <= right.left || right.right <= left.left;
  }

  it("should_show_a_huge_count_compact_with_the_exact_value_in_its_tooltip_and_name", async () => {
    const { paid } = await openStatus();

    const count = part(paid.element(), "filter-menu-count");
    expect(count.querySelector('[aria-hidden="true"]')?.textContent).toBe(COMPACT);
    expect(count.title).toBe(EXACT);
    await expect.element(paid).toHaveAccessibleName(new RegExp(EXACT));
  });

  it("should_keep_the_label_whole_and_the_check_in_its_own_slot_beside_a_huge_count", async () => {
    const { screen, paid } = await openStatus();

    await userEvent.click(paid);
    await screen.getByRole("button", { name: "Paid", exact: true }).click();
    const option = screen.getByRole("option", { name: /Paid/ });
    await expect
      .poll(() => option.element().querySelector('[data-slot="filter-menu-check"] svg'))
      .not.toBeNull();

    const label = part(option.element(), "filter-menu-label");
    expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    const count = part(option.element(), "filter-menu-count").getBoundingClientRect();
    const check = part(option.element(), "filter-menu-check").getBoundingClientRect();
    expect(apart(count, check)).toBe(true);
    expect(apart(label.getBoundingClientRect(), count)).toBe(true);
    expect(await lintRendered("list", ["popup.option-count"])).toEqual([]);
  });
});
