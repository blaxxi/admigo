import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, customer, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const STATUSES = {
  "products.status": { active: { glyph: "check", hue: "green" } },
} as const;
const ARCHIVED = { field: "status", op: "eq", value: "archived" } as const;

function products() {
  return createTestAdmin([
    lumen.record("products", () => product(4, { price: 12 })),
    lumen.list("products", [product(4)]),
  ]);
}

function terms(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="facts"] dt')].map(
    (term) => term.textContent ?? "",
  );
}

afterEach(() => cleanup());

describe("configured record header", () => {
  it("should_show_the_chosen_facts_in_the_given_order", async () => {
    await renderShell("/products/4", {
      admin: products(),
      records: { products: { facts: ["price", "status"] } },
    });

    await expect.poll(terms).toEqual(["Price", "Status"]);
  });

  it("should_write_the_record_id_fact_after_the_field_prefix", async () => {
    await renderShell("/products/4", {
      admin: createTestAdmin(
        [lumen.record("products", () => product(4)), lumen.list("products", [product(4)])],
        { resources: { products: { fields: { id: { prefix: "No. " } } } } },
      ),
      records: { products: { facts: ["id"] } },
    });

    const facts = () => document.querySelector('[data-slot="facts"] dd')?.textContent;
    await expect.poll(facts).toBe("No. 4");
  });

  it("should_show_the_empty_text_of_a_chosen_fact_without_a_value", async () => {
    await renderShell("/orders/22", {
      admin: createTestAdmin(
        [lumen.record("orders", () => order(22, { refunded: null })), lumen.list("orders", [])],
        { resources: { orders: { fields: { refunded: { emptyText: "Any" } } } } },
      ),
      records: { orders: { facts: ["refunded", "status"] } },
    });

    await expect.poll(terms).toEqual(["Refunded", "Status"]);
    const facts = () => document.querySelector('[data-slot="facts"]')?.textContent;
    expect(facts()).toContain("Any");
  });

  it("should_write_only_the_day_of_a_date_time_read_with_the_date_filter", async () => {
    await renderShell("/orders/22", {
      admin: createTestAdmin([lumen.record("orders", () => order(22)), lumen.list("orders", [])], {
        resources: {
          orders: {
            fields: {
              opened: {
                type: "string",
                label: "Opened",
                derive: { template: "Opened {created_at|date}" },
              },
            },
          },
        },
      }),
      records: { orders: { facts: ["opened"] } },
    });

    const facts = () => document.querySelector('[data-slot="facts"]')?.textContent ?? "";
    await expect.poll(facts).toContain("Opened Nov 3, 2026");
    expect(facts()).not.toMatch(/\d:\d\d/);
  });

  it("should_put_chosen_values_and_badges_in_the_title_line_when_their_rule_holds", async () => {
    await renderShell("/products/4", {
      admin: products(),
      statuses: STATUSES,
      records: {
        products: { header: ["status", { field: "price", when: ARCHIVED }] },
      },
    });

    const line = () => document.querySelector('[data-slot="record-header-line"]');
    await expect.poll(() => line()?.textContent).toContain("Active");
    expect(line()?.textContent).not.toContain("12");
  });

  it("should_word_a_title_line_value_with_its_prefix", async () => {
    await renderShell("/products/4", {
      admin: products(),
      records: { products: { header: [{ field: "price", prefix: "Sells for" }] } },
    });

    const line = () => document.querySelector('[data-slot="record-header-line"]');
    await expect.poll(() => line()?.textContent).toMatch(/^Sells for.*12/);
  });

  it("should_show_a_title_line_value_as_a_toned_badge_with_its_text_verbatim", async () => {
    await renderShell("/products/4", {
      admin: products(),
      statuses: STATUSES,
      records: { products: { header: [{ field: "status", as: "badge", tone: "positive" }] } },
    });

    const badge = () =>
      document.querySelector('[data-slot="record-header-line"] [data-slot="status-tag"]');
    await expect.poll(() => badge()?.textContent).toBe("Active");
    expect(badge()?.getAttribute("data-hue")).toBe("green");
  });

  it("should_keep_a_badge_string_value_unchanged", async () => {
    await renderShell("/products/4", {
      admin: createTestAdmin([
        lumen.record("products", () => product(4, { name: "Live: revision 2" })),
        lumen.list("products", [product(4)]),
      ]),
      records: { products: { header: [{ field: "name", as: "badge", tone: "info" }] } },
    });

    const badge = () =>
      document.querySelector('[data-slot="record-header-line"] [data-slot="status-tag"]');
    await expect.poll(() => badge()?.textContent).toBe("Live: revision 2");
    expect(badge()?.getAttribute("data-hue")).toBe("blue");
  });

  it("should_show_the_chosen_key_numbers", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        lumen.list("orders", [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })]),
        lumen.list("customers", [customer(4)]),
      ]),
      records: {
        customers: {
          numbers: [
            { label: "Purchases", relation: "orders" },
            { label: "Contact", field: "email" },
          ],
        },
      },
    });

    const numbers = screen.getByRole("region", { name: /^Numbers for/ });
    await expect.element(numbers.getByText("Purchases")).toBeVisible();
    await expect.element(numbers.getByText("2", { exact: true }).first()).toBeVisible();
    await expect.element(numbers.getByText("customer4@example.test")).toBeVisible();
  });
});
