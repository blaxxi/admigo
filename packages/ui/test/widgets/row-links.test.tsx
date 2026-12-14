import type { ConfigOverrides } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../src/entities/resource";
import { createTestAdmin, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const EDGE_PX = 2;

function renderOrderCell(name: string, overrides: ConfigOverrides, record = order(1)) {
  const admin = createTestAdmin([], overrides);
  const def = admin.resource("orders").def;
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`orders has no ${name}`);
  return renderWithProviders(<Cell def={def} field={field} record={record} />, { admin });
}

describe("links to admin pages", () => {
  it("should_link_a_field_to_another_records_tab_in_place", async () => {
    const screen = await renderOrderCell("customer_id", {
      resources: {
        orders: {
          fields: {
            customer_id: {
              link: { to: { resource: "customers", id: "{customer_id}", tab: "billing" } },
            },
          },
        },
      },
    });

    const link = screen.getByRole("link");
    await expect.element(link).toHaveAttribute("href", "/customers/1?tab=billing");
    await expect.element(link).not.toHaveAttribute("target");
  });

  it("should_carry_filters_to_another_records_tab", async () => {
    const screen = await renderOrderCell("customer_id", {
      resources: {
        orders: {
          fields: {
            customer_id: {
              link: {
                to: {
                  resource: "customers",
                  id: "{customer_id}",
                  tab: "orders",
                  filters: { status: "{status}" },
                },
              },
            },
          },
        },
      },
    });

    await expect
      .element(screen.getByRole("link"))
      .toHaveAttribute("href", "/customers/1?tab=orders&status=paid");
  });

  it("should_link_an_embedded_record_chip_in_a_list_to_the_link_target", async () => {
    const admin = createTestAdmin(
      [lumen.list("accounts", [{ customer: { id: 1, name: "Ada Park" }, plan: "pro" }])],
      {
        resources: {
          accounts: {
            label: "Accounts",
            path: "/accounts",
            idField: "_key",
            key: ["customer", "plan"],
            operations: { list: true, get: false, create: false, update: false, delete: false },
            fields: [
              {
                name: "customer",
                type: "relation",
                label: "Account",
                nullable: false,
                readOnly: true,
                required: true,
                relation: { resource: "customers", kind: "belongsTo", embedding: "object" },
                link: { to: { resource: "customers", id: "{customer.id}", tab: "billing" } },
              },
              {
                name: "plan",
                type: "string",
                label: "Plan",
                nullable: false,
                readOnly: true,
                required: true,
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/accounts", {
      admin,
      viewport: { width: 1440, height: 900 },
    });

    const link = screen.getByRole("link", { name: /Ada Park/u });
    await expect.element(link).toHaveAttribute("href", "/customers/1?tab=billing");
  });

  it("should_open_a_row_of_a_list_only_resource_at_its_list_open_target", async () => {
    const admin = createTestAdmin(
      [
        lumen.list("accounts", [{ customer: { id: 1, name: "Ada Park" }, plan: "pro" }]),
        lumen.record("customers", () => ({ id: 1, name: "Ada Park" })),
        lumen.list("orders", []),
      ],
      {
        resources: {
          accounts: {
            label: "Accounts",
            path: "/accounts",
            idField: "_key",
            key: ["customer", "plan"],
            operations: { list: true, get: false, create: false, update: false, delete: false },
            fields: [
              {
                name: "customer",
                type: "relation",
                label: "Account",
                nullable: false,
                readOnly: true,
                required: true,
                relation: { resource: "customers", kind: "belongsTo", embedding: "object" },
              },
              {
                name: "plan",
                type: "string",
                label: "Plan",
                nullable: false,
                readOnly: true,
                required: true,
              },
            ],
          },
        },
      },
    );
    const { screen, router } = await renderShell("/accounts", {
      admin,
      viewport: { width: 1440, height: 900 },
      lists: {
        accounts: { open: { to: { resource: "customers", id: "{customer.id}", tab: "billing" } } },
      },
    });

    await screen.getByText("pro", { exact: true }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/customers/1");
    expect(router.state.location.search).toMatchObject({ tab: "billing" });
  });

  it.each(["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x"])(
    "should_not_link_a_record_value_that_holds_a_script_url_%s",
    async (value) => {
      const screen = await renderOrderCell(
        "status",
        { resources: { orders: { fields: { status: { link: "{status}" } } } } },
        order(1, { status: value }),
      );

      await expect.poll(() => screen.container.textContent?.trim() ?? "").not.toBe("");
      expect(screen.getByRole("link").query()).toBeNull();
    },
  );

  it("should_encode_record_values_placed_inside_a_link_template", async () => {
    const screen = await renderOrderCell(
      "status",
      {
        resources: {
          orders: { fields: { status: { link: "https://shop.test/find?q={status}" } } },
        },
      },
      order(1, { status: "a&b=c" }),
    );

    await expect
      .element(screen.getByRole("link"))
      .toHaveAttribute("href", "https://shop.test/find?q=a%26b%3Dc");
  });

  it("should_link_a_field_to_a_list_filtered_by_the_row_under_its_label", async () => {
    const screen = await renderOrderCell("status", {
      resources: {
        orders: {
          fields: {
            status: {
              link: {
                to: { resource: "orders", filters: { customer_id: "{customer_id}" } },
                label: "Same customer",
              },
            },
          },
        },
      },
    });

    const link = screen.getByRole("link", { name: "Same customer" });
    await expect.element(link).toHaveAttribute("href", "/orders?f.customer_id.eq=1");
  });

  it("should_leave_the_value_unlinked_while_the_link_rule_fails", async () => {
    const screen = await renderOrderCell("total", {
      resources: {
        orders: {
          fields: {
            total: {
              link: {
                href: "/orders/{id}/refunds",
                when: { field: "status", op: "eq", value: "refunded" },
              },
            },
          },
        },
      },
    });

    await expect.element(screen.getByText(/184/u)).toBeVisible();
    expect(screen.getByRole("link").query()).toBeNull();
  });

  it("should_mark_a_link_to_another_site_with_an_arrow", async () => {
    const screen = await renderOrderCell("id", {
      resources: {
        orders: {
          fields: { id: { link: "https://shop.example.com/o/{id}", format: "identifier" } },
        },
      },
    });

    const link = screen.getByRole("link");
    await expect.element(link).toHaveAttribute("target", "_blank");
    expect(link.element().querySelector("svg")).not.toBeNull();
  });

  it("should_open_a_resource_link_to_another_resource_list", async () => {
    const admin = createTestAdmin(
      [lumen.record("products", () => product(4)), lumen.list("products", [product(4)])],
      {
        resources: {
          products: {
            links: [
              {
                label: "Same category",
                to: { resource: "products", filters: { category_id: "{category_id}" } },
              },
            ],
          },
        },
      },
    );

    const { screen, router } = await renderShell("/products/4", { admin });
    await screen.getByRole("link", { name: "Same category" }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/products");
    expect(router.state.location.search).toEqual({ "f.category_id.eq": "1" });
  });

  it("should_list_row_links_at_the_end_of_each_row", async () => {
    const admin = createTestAdmin([lumen.list("products", [product(4), product(5)])], {
      resources: {
        products: {
          links: [
            {
              label: "Same category",
              to: { resource: "products", filters: { category_id: "{category_id}" } },
              placement: ["row"],
            },
          ],
        },
      },
    });

    const { screen } = await renderShell("/products", { admin });

    await expect
      .poll(() => screen.getByRole("link", { name: "Same category" }).all().length)
      .toBe(2);
  });
});

describe("link columns", () => {
  it("should_show_a_link_in_its_own_column_on_every_row", async () => {
    const admin = createTestAdmin([lumen.list("products", [product(4), product(5)])], {
      resources: {
        products: {
          fields: {
            review: {
              type: "string",
              label: "Review",
              readOnly: true,
              derive: { template: "{id}" },
              link: { to: { resource: "products", id: "{id}" }, label: "View product" },
            },
          },
        },
      },
    });

    const { screen } = await renderShell("/products", {
      admin,
      viewport: { width: 1440, height: 900 },
    });

    await expect
      .poll(() => screen.getByRole("link", { name: "View product" }).all().length)
      .toBe(2);
    await expect.element(screen.getByRole("columnheader", { name: /Review/u })).toBeVisible();
    for (const link of screen.getByRole("link", { name: "View product" }).all())
      await expect.element(link).toBeVisible();
  });
});

describe("linked numbers", () => {
  it("should_keep_a_linked_number_at_the_end_of_its_cell_and_underline_it", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(1), order(2)])], {
      resources: {
        orders: {
          fields: {
            total: {
              type: "number",
              link: {
                to: { resource: "orders", id: "{id}" },
                when: { field: "id", op: "eq", value: 1 },
              },
            },
          },
        },
      },
    });
    await renderShell("/orders", { admin, viewport: { width: 1440, height: 900 } });

    const link = () => document.querySelector<HTMLElement>('td [data-slot="cell-link"]');
    await expect.poll(() => link()).not.toBeNull();
    const anchor = link();
    const cell = anchor?.closest("td");
    if (anchor === null || anchor === undefined || cell === null || cell === undefined)
      throw new Error("No linked cell.");
    const padding = Number.parseFloat(getComputedStyle(cell).paddingInlineEnd);
    const text = document.createRange();
    text.selectNodeContents(anchor);
    const gap = cell.getBoundingClientRect().right - padding - text.getBoundingClientRect().right;
    expect(Math.abs(gap)).toBeLessThan(EDGE_PX);
    expect(getComputedStyle(anchor).textDecorationLine).toBe("underline");
  });
});

describe("links from field values", () => {
  it("should_link_a_value_by_its_url_template", async () => {
    const admin = createTestAdmin([], {
      resources: {
        orders: {
          fields: { number: { type: "string", link: "https://shop.example.com/o/{number}" } },
        },
      },
    });
    const def = admin.resource("orders").def;
    const field = def.fields.find((candidate) => candidate.name === "number");
    if (field === undefined) throw new Error("orders has no number");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={{ ...order(1), number: "A-17" }} />,
      { admin },
    );

    const link = screen.getByRole("link", { name: /A-17/u });
    await expect.element(link).toHaveAttribute("href", "https://shop.example.com/o/A-17");
    await expect.element(link).toHaveAttribute("target", "_blank");
  });

  it("should_offer_the_resource_links_on_a_record_page", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))], {
      resources: {
        products: {
          links: [{ label: "View in store", href: "https://shop.example.com/p/{id}" }],
        },
      },
    });

    const { screen } = await renderShell("/products/4", { admin });

    await expect
      .element(screen.getByRole("link", { name: /View in store/u }))
      .toHaveAttribute("href", "https://shop.example.com/p/4");
  });

  it("should_open_an_internal_resource_link_in_the_same_tab", async () => {
    const admin = createTestAdmin(
      [lumen.record("products", () => product(4)), lumen.list("products", [product(4)])],
      {
        resources: {
          products: {
            links: [{ label: "Same category", href: "/products?f.category_id.eq={category_id}" }],
          },
        },
      },
    );

    const { screen, router } = await renderShell("/products/4", { admin });
    const link = screen.getByRole("link", { name: "Same category" });
    await expect.element(link).not.toHaveAttribute("target");

    await link.click();

    await expect.poll(() => router.state.location.pathname).toBe("/products");
    expect(router.state.location.search).toEqual({ "f.category_id.eq": "1" });
  });

  it("should_show_a_resource_link_only_while_its_rule_holds", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))], {
      resources: {
        products: {
          links: [
            {
              label: "Live listing",
              href: "https://shop.example.com/p/{id}",
              when: { field: "status", op: "eq", value: "active" },
            },
            {
              label: "Archive",
              href: "https://shop.example.com/a/{id}",
              when: { field: "status", op: "eq", value: "archived" },
            },
          ],
        },
      },
    });

    const { screen } = await renderShell("/products/4", { admin });

    await expect.element(screen.getByRole("link", { name: /Live listing/u })).toBeVisible();
    expect(screen.getByRole("link", { name: /Archive/u }).query()).toBeNull();
  });
});

describe("link cells", () => {
  it("should_list_several_links_in_one_trailing_column_without_a_visible_header", async () => {
    const admin = createTestAdmin([lumen.list("products", [product(4), product(5)])]);

    const { screen } = await renderShell("/products", {
      admin,
      viewport: { width: 1440, height: 900 },
      fields: {
        products: {
          open: {
            header: false,
            links: [
              { label: "Product", to: { resource: "products", id: "{id}" } },
              {
                label: "Category",
                to: { resource: "products", filters: { category_id: "{category_id}" } },
              },
              { label: "Hidden", href: "javascript:alert(1)" },
            ],
          },
        },
      },
    });

    await expect.poll(() => screen.getByRole("link", { name: "Product" }).all().length).toBe(2);
    const cell = document.querySelector('tbody tr td[data-col="open"]');
    expect(cell?.textContent).toBe("ProductCategory");
    await expect
      .element(screen.getByRole("link", { name: "Product" }).first())
      .toHaveAttribute("href", "/products/4");
    const header = screen.getByRole("columnheader", { name: "Open" });
    expect(header.element().querySelector('[data-slot="header-label"]')?.className).toContain(
      "sr-only",
    );
  });
  it("should_fit_a_links_column_beside_a_long_code_column_inside_the_panel", async () => {
    const model =
      "provider/a-very-long-model-name-preview-2026-11-25-with-a-rather-long-suffix-and-more";
    const admin = createTestAdmin(
      [
        lumen.list(
          "products",
          [4, 5, 6].map((id) => product(id, { name: { en: `A rather long product title ${id}` } })),
        ),
      ],
      {
        resources: {
          products: {
            fields: {
              model: {
                type: "string",
                label: "Model",
                format: "code",
                readOnly: true,
                derive: { template: model },
              },
            },
            views: [
              {
                id: "all",
                resource: "products",
                name: "All",
                scope: "global",
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 20 } },
                columns: ["name", "status", "price", "model", "category_id", "open"],
                isDefault: true,
              },
            ],
          },
        },
      },
    );

    const { screen } = await renderShell("/products", {
      admin,
      viewport: { width: 1440, height: 900 },
      fields: {
        products: {
          open: {
            header: false,
            links: [
              { label: "Product", to: { resource: "products", id: "{id}" } },
              { label: "Review", to: { resource: "products", id: "{id}" } },
            ],
          },
        },
      },
    });

    await expect.poll(() => screen.getByRole("link", { name: "Review" }).all().length).toBe(3);
    const scroller = document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');
    const panel = (scroller ?? document.body).getBoundingClientRect();
    const review = screen.getByRole("link", { name: "Review" }).first().element();
    await expect
      .poll(() => review.getBoundingClientRect().right)
      .toBeLessThanOrEqual(panel.right + EDGE_PX);
    expect(scroller?.scrollWidth ?? 0).toBeLessThanOrEqual((scroller?.clientWidth ?? 0) + EDGE_PX);
  });
});
