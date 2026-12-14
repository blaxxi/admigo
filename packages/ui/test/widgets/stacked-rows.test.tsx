import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PHONE = { width: 390, height: 800 } as const;
const ORG = "00000000-0000-4000-8000-000000000001";
const MONEY = {
  resources: {
    orders: { fields: { total: { type: "money" as const }, refunded: { type: "money" as const } } },
  },
};
const STATUSES = { "orders.status": { paid: { glyph: "half" as const, hue: "blue" as const } } };

function ordersAdmin() {
  const ada = customer(2, { name: "Ada Lovelace" });
  return createTestAdmin(
    [
      lumen.list("orders", [
        order(589, { customer: ada, customer_id: 2, total: 519.5, refunded: 12 }),
      ]),
      lumen.list("customers", [ada]),
    ],
    MONEY,
  );
}

function stacked(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="stacked-rows"]');
}

describe("phone list rows", () => {
  it("should_stack_each_row_into_a_title_amount_and_key_facts_when_the_screen_is_a_phone", async () => {
    await renderShell("/orders", { admin: ordersAdmin(), statuses: STATUSES, viewport: PHONE });

    await expect.poll(() => stacked()?.textContent ?? "").toContain("589");
    const text = stacked()?.textContent ?? "";
    expect(text).toContain("$519.50");
    expect(text).toContain("Paid");
    expect(text).toContain("Ada Lovelace");
    expect(document.querySelector('table[role="grid"]')).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });

  it("should_keep_links_in_a_stacked_row_beside_the_row_link_not_inside_it", async () => {
    const ada = customer(2, { name: "Ada Lovelace" });
    await renderShell("/customers", {
      admin: createTestAdmin([lumen.list("customers", [ada]), lumen.list("orders", [])], {
        resources: { customers: { fields: { email: { type: "email" } } } },
      }),
      viewport: PHONE,
    });

    await expect.poll(() => stacked()?.querySelector('a[href^="mailto:"]')).not.toBeNull();
    expect(stacked()?.querySelector("a a, a button, button a, button button")).toBeNull();
    const row = stacked()?.querySelector<HTMLAnchorElement>('[data-slot="stacked-row-link"]');
    expect(row?.getAttribute("aria-label")).toBe("Ada Lovelace");
  });

  it("should_name_each_number_and_date_fact_when_a_row_is_stacked", async () => {
    await renderShell("/orders", { admin: ordersAdmin(), statuses: STATUSES, viewport: PHONE });

    await expect.poll(() => stacked()?.textContent ?? "").toContain("589");
    const labels = [...document.querySelectorAll('[data-slot="stacked-fact-label"]')].map(
      (node) => node.textContent,
    );
    expect(labels).toEqual(["Refunded"]);
    expect(stacked()?.textContent).toContain("Refunded$12.00");
  });

  it("should_start_labeled_facts_on_their_own_line_so_rows_wrap_alike", async () => {
    await renderShell("/orders", { admin: ordersAdmin(), statuses: STATUSES, viewport: PHONE });

    await expect.poll(() => stacked()?.textContent ?? "").toContain("589");
    const chip = stacked()?.querySelector('[data-slot="status-text"]')?.getBoundingClientRect();
    const fact = stacked()
      ?.querySelector('[data-slot="stacked-fact-label"]')
      ?.getBoundingClientRect();
    expect(fact?.top ?? 0).toBeGreaterThanOrEqual(chip?.bottom ?? Number.POSITIVE_INFINITY);
  });

  it("should_skip_a_labeled_fact_when_the_row_has_no_value_for_it", async () => {
    const ada = customer(2, { name: "Ada Lovelace" });
    const admin = createTestAdmin(
      [
        lumen.list("orders", [order(590, { customer: ada, customer_id: 2, refunded: null })]),
        lumen.list("customers", [ada]),
      ],
      MONEY,
    );
    await renderShell("/orders", { admin, statuses: STATUSES, viewport: PHONE });

    await expect.poll(() => stacked()?.textContent ?? "").toContain("590");
    const labels = [...document.querySelectorAll('[data-slot="stacked-fact-label"]')].map(
      (node) => node.textContent,
    );
    expect(labels).not.toContain("Refunded");
  });

  it("should_indent_children_and_keep_the_expander_when_a_tree_is_stacked", async () => {
    const admin = createTestAdmin(
      [
        lumen.list("categories", [
          { id: 1, name: "Lighting", parent_id: null },
          { id: 2, name: "Desk lamps", parent_id: 1 },
        ]),
      ],
      {
        resources: {
          categories: {
            fields: {
              parent_id: {
                type: "relation",
                relation: { resource: "categories", kind: "belongsTo" },
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/categories", { admin, viewport: PHONE });
    const toggle = screen.getByRole("button", { name: "Collapse Lighting" });
    await expect.element(toggle).toBeVisible();

    const parent = screen.getByText("Lighting", { exact: true }).element();
    const child = screen.getByText("Desk lamps", { exact: true }).element();
    const indent = child.getBoundingClientRect().left - parent.getBoundingClientRect().left;
    expect(indent).toBeGreaterThanOrEqual(16);
    expect(toggle.element().parentElement?.closest("a, button")).toBeNull();
    const link = toggle
      .element()
      .closest('[data-slot="stacked-row"]')
      ?.querySelector('[data-slot="stacked-row-link"]')
      ?.getBoundingClientRect();
    expect(link?.left ?? 0).toBeGreaterThanOrEqual(toggle.element().getBoundingClientRect().right);
    await toggle.click();

    await expect.element(screen.getByText("Desk lamps", { exact: true })).not.toBeInTheDocument();
  });

  it("should_keep_the_table_when_the_screen_is_wide", async () => {
    await renderShell("/orders", { admin: ordersAdmin(), statuses: STATUSES });

    await expect.poll(() => document.querySelector('table[role="grid"]')).not.toBeNull();
    expect(stacked()).toBeNull();
  });

  it("should_give_a_number_fact_the_same_decimals_in_every_stacked_row", async () => {
    const admin = teamflowAdmin(
      {
        monthly_usage: [
          { organization_id: ORG, month: "2026-10-01", tasks_created: 57.2, comments_created: 1 },
          { organization_id: ORG, month: "2026-11-01", tasks_created: 92, comments_created: 1 },
        ],
      },
      [],
      { monthly_usage: { tasks_created: { type: "number" } } },
    );
    await renderShell("/monthly_usage", { admin, viewport: PHONE, views: {} });

    await expect.poll(() => stacked()?.textContent ?? "").toContain("Tasks created92.0Comments");
    expect(stacked()?.textContent).toContain("Tasks created57.2Comments");
  });
});
