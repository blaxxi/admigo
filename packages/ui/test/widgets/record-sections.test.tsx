import { describe, expect, it } from "vitest";
import { Kbd } from "../../src";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const STOCK = "Stock by warehouse";

describe("record page sections", () => {
  it("should_add_a_custom_section_to_the_generated_record_page", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          add: [
            {
              id: "stock",
              title: STOCK,
              render: ({ id }) => <p>Warehouse view for {id}</p>,
            },
          ],
        },
      },
    });

    await expect.element(screen.getByRole("heading", { name: STOCK })).toBeVisible();
    await expect.element(screen.getByText("Warehouse view for 4")).toBeVisible();
  });

  it("should_put_a_section_s_actions_beside_its_title", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          add: [
            {
              id: "stock",
              title: STOCK,
              actions: ({ id }) => (
                <span data-testid="hint">
                  <Kbd>J</Kbd> <Kbd>K</Kbd> pages of {id}
                </span>
              ),
              render: () => <p>Warehouse view</p>,
            },
          ],
        },
      },
    });

    const heading = screen.getByRole("heading", { name: STOCK });
    await expect.element(heading).toBeVisible();
    const header = heading.element().closest("header");
    expect(header?.querySelector('[data-testid="hint"]')?.textContent).toContain("pages of 4");
    expect(header?.querySelectorAll('kbd[data-slot="kbd"]').length).toBe(2);
  });

  it("should_replace_the_section_of_a_field_on_the_record_page", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          replace: { description: ({ value }) => <p data-testid="own">{JSON.stringify(value)}</p> },
        },
      },
    });

    await expect.element(screen.getByTestId("own")).toBeVisible();
    expect(document.body.textContent).not.toContain("About product 4About");
  });

  it("should_leave_out_the_section_heading_when_a_custom_section_has_no_title", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          add: [
            {
              id: "stock",
              render: () => (
                <section aria-label={STOCK}>
                  <h2>{STOCK}</h2>
                </section>
              ),
            },
          ],
        },
      },
    });

    await expect.element(screen.getByRole("heading", { name: STOCK })).toBeVisible();
    expect(screen.getByRole("heading", { name: STOCK }).elements()).toHaveLength(1);
    const blank = [...document.querySelectorAll("h2")].filter((h) => h.textContent === "");
    expect(blank).toHaveLength(0);
  });

  it("should_show_a_slot_only_when_its_rule_holds_with_a_title_from_the_record", async () => {
    const shown = createTestAdmin([lumen.record("products", () => product(4, { price: 0 }))]);
    const slot = {
      id: "free",
      title: ({ id }: { readonly id: string }) => `Free product ${id}`,
      description: "Free products skip checkout.",
      tone: "attention" as const,
      visibleWhen: { field: "price", op: "eq" as const, value: 0 },
      render: () => <p>Check the price</p>,
    };

    const { screen } = await renderShell("/products/4", {
      admin: shown,
      sections: { products: { add: [slot] } },
    });

    const region = screen.getByRole("region", { name: "Free product 4" });
    await expect.element(region.getByText("Free products skip checkout.")).toBeVisible();
    expect(region.element().getAttribute("data-tone")).toBe("attention");
    await expect.element(region.getByText("Check the price")).toBeVisible();
  });

  it("should_describe_a_slot_from_its_record_when_the_description_is_a_function", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4, { price: 12 }))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          add: [
            {
              id: "pricing",
              title: "Pricing",
              description: ({ record }) => `Sold at ${String(record["price"])} today`,
              render: () => <p>Price history</p>,
            },
          ],
        },
      },
    });

    const region = screen.getByRole("region", { name: "Pricing" });
    await expect.element(region.getByText("Sold at 12 today")).toBeVisible();
  });

  it("should_tone_a_replaced_section_while_its_record_asks_for_it", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4, { price: 0 }))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          replace: {
            description: {
              tone: ({ record }) => (record["price"] === 0 ? "danger" : undefined),
              render: () => <p>Passages to render</p>,
            },
          },
        },
      },
    });

    const region = screen.getByRole("region", { name: "Description" });
    await expect.element(region.getByText("Passages to render")).toBeVisible();
    expect(region.element().getAttribute("data-tone")).toBe("danger");
  });

  it("should_leave_a_slot_out_when_its_rule_fails", async () => {
    const admin = createTestAdmin([lumen.record("products", () => product(4))]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          add: [
            {
              id: "free",
              title: "Free product",
              visibleWhen: { field: "price", op: "eq", value: 0 },
              render: () => <p>Check the price</p>,
            },
          ],
        },
      },
    });

    await expect.element(screen.getByText("About product 4").first()).toBeVisible();
    expect(screen.getByText("Check the price").query()).toBeNull();
  });

  it("should_run_a_replace_renderer_for_an_empty_value_when_asked", async () => {
    const admin = createTestAdmin([
      lumen.record("products", () => product(4, { description: null })),
    ]);

    const { screen } = await renderShell("/products/4", {
      admin,
      sections: {
        products: {
          replace: {
            description: {
              whenEmpty: true,
              render: ({ value }) => <p>{value === null ? "No description yet" : "Written"}</p>,
            },
          },
        },
      },
    });

    await expect.element(screen.getByText("No description yet")).toBeVisible();
  });
});
