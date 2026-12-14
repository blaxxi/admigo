import type { ConfigOverrides, OperationDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { OperationForm } from "../../src";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRICING = "Pricing";
const TEXT = "Text";
const SECTIONED: ConfigOverrides = {
  operations: {
    "products.update": {
      form: {
        sections: [
          { title: PRICING, fields: [["price", "rating"]] },
          { title: TEXT, fields: ["description"] },
        ],
      },
    },
  },
};

async function inline(overrides: ConfigOverrides) {
  return renderShell("/details", {
    admin: createTestAdmin(emptyLists(), overrides),
    pages: [
      {
        path: "/details",
        element: (
          <OperationForm
            operation="products.update"
            input={{ path: { product: 1 } }}
            only={["price", "rating", "description"]}
          />
        ),
      },
    ],
  });
}

function control(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-slot="operation-form"] [data-field="${name}"]`);
}

describe("operation form sections", () => {
  it("should_group_fields_under_the_declared_headings", async () => {
    const { screen } = await inline(SECTIONED);

    await expect.element(screen.getByRole("heading", { name: PRICING })).toBeVisible();
    await expect.element(screen.getByRole("heading", { name: TEXT })).toBeVisible();
    const [pricing, text] = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="operation-form"] [data-slot="form-section"]',
      ),
    ];
    expect(pricing?.contains(control("price"))).toBe(true);
    expect(text?.contains(control("description"))).toBe(true);
  });

  it("should_lay_a_declared_pair_side_by_side", async () => {
    await inline(SECTIONED);
    await expect.poll(() => control("rating")).not.toBeNull();

    const price = control("price")?.getBoundingClientRect();
    const rating = control("rating")?.getBoundingClientRect();
    expect(price?.top).toBe(rating?.top);
    expect((rating?.left ?? 0) > (price?.right ?? 0) - 1).toBe(true);
  });

  it("should_keep_one_field_per_line_without_sections", async () => {
    await inline({});
    await expect.poll(() => control("rating")).not.toBeNull();

    expect(
      document.querySelector('[data-slot="operation-form"] [data-slot="form-section"]'),
    ).toBeNull();
    const price = control("price")?.getBoundingClientRect();
    const rating = control("rating")?.getBoundingClientRect();
    expect(price?.top).not.toBe(rating?.top);
  });

  it("should_show_the_sections_in_an_operation_dialog", async () => {
    const state = accountsState();
    const { screen } = await renderShell(`/accounts/${ACCOUNT_ID}`, {
      admin: accountsAdmin(accountHandlers(state), {
        resources: { accounts: { relations: { entries: { showEmpty: true } } } },
        operations: {
          adjustAccount: {
            label: "Adjust credit",
            resource: "accounts-entries",
            placement: ["list"],
            input: { kind: "adjustment" },
            form: {
              sections: [
                { title: "Amount", fields: ["deltaMicros"] },
                { title: "Reason", fields: ["note"] },
              ],
            },
          },
        },
      }),
    });

    await screen.getByRole("button", { name: "Adjust credit" }).click();
    const dialog = page.getByRole("dialog");

    await expect.element(dialog.getByRole("heading", { name: "Amount" })).toBeVisible();
    await expect.element(dialog.getByRole("heading", { name: "Reason" })).toBeVisible();
  });

  it("should_pair_fields_of_a_resource_form_with_the_same_section_shape", async () => {
    await renderShell("/products/1/edit", {
      admin: createTestAdmin([lumen.record("products", () => product(1)), ...emptyLists()]),
      forms: { products: { sections: [{ title: PRICING, fields: [["price", "rating"]] }] } },
    });
    const field = (name: string) =>
      document.querySelector<HTMLElement>(`[data-slot="form-pair"] [data-field="${name}"]`);
    await expect.poll(() => field("rating")).not.toBeNull();

    expect(field("price")?.getBoundingClientRect().top).toBe(
      field("rating")?.getBoundingClientRect().top,
    );
  });
});

type Sections = NonNullable<OperationDef["sections"]>;

const ABOUT = "Shown on the product page and in search results.";
const DESCRIPTION = "Description";

function shaped(sections: Sections): ConfigOverrides {
  return { operations: { "products.update": { form: { sections } } } };
}

function headings(): string[] {
  return [
    ...document.querySelectorAll('[data-slot="operation-form"] [data-slot="form-section"] h3'),
  ].map((heading) => heading.textContent ?? "");
}

function divided(section: Element | null | undefined): boolean {
  return section === null || section === undefined
    ? false
    : Number.parseFloat(getComputedStyle(section).borderTopWidth) > 0;
}

describe("operation form section shapes", () => {
  it("should_pair_fields_in_a_section_without_a_title_and_draw_no_heading_for_it", async () => {
    const { screen } = await inline(
      shaped([{ fields: [["price", "rating"]] }, { title: TEXT, fields: ["description"] }]),
    );

    await expect.element(screen.getByRole("heading", { name: TEXT })).toBeVisible();
    expect(headings()).toEqual([TEXT]);
    const price = control("price")?.getBoundingClientRect();
    const rating = control("rating")?.getBoundingClientRect();
    expect(price?.top).toBe(rating?.top);
  });

  it("should_divide_an_untitled_section_from_a_titled_one_before_it", async () => {
    await inline(shaped([{ fields: [["price", "rating"]] }]));
    await expect.poll(() => control("rating")).not.toBeNull();

    const pair = control("rating")?.closest('[data-slot="form-section"]');
    expect(pair?.previousElementSibling?.querySelector("h3")).not.toBeNull();
    expect(divided(pair)).toBe(true);
  });

  it("should_run_consecutive_untitled_sections_together_without_a_divider", async () => {
    await inline(shaped([{ fields: [["price", "rating"]] }, { fields: ["description"] }]));
    await expect.poll(() => control("description")).not.toBeNull();

    const sections = [
      control("rating")?.closest('[data-slot="form-section"]'),
      control("description")?.closest('[data-slot="form-section"]'),
    ];
    expect(sections.map(divided)).toEqual([false, false]);
  });

  it("should_show_a_section_description_under_its_heading", async () => {
    const { screen } = await inline(
      shaped([
        { title: PRICING, fields: [["price", "rating"]] },
        { title: TEXT, description: ABOUT, fields: ["description"] },
      ]),
    );

    const heading = screen.getByRole("heading", { name: TEXT });
    const about = screen.getByText(ABOUT);
    await expect.element(about).toBeVisible();
    expect(
      heading.element().compareDocumentPosition(about.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const section = heading.element().closest('[data-slot="form-section"]');
    expect(section?.getAttribute("aria-describedby")).toBe(about.element().id);
  });

  it("should_hide_a_lone_field_label_that_repeats_its_section_title_but_keep_its_name", async () => {
    const { screen } = await inline(
      shaped([
        { title: PRICING, fields: [["price", "rating"]] },
        { title: DESCRIPTION, fields: ["description"] },
      ]),
    );

    await expect.element(screen.getByRole("heading", { name: DESCRIPTION })).toBeVisible();
    const label = control("description")?.querySelector('[data-slot="field-label"]');
    expect(label?.textContent).toBe(DESCRIPTION);
    expect(label?.checkVisibility() && label.getBoundingClientRect().width > 1).toBe(false);
    await expect
      .element(screen.getByRole("textbox", { name: new RegExp(`^${DESCRIPTION}`) }).first())
      .toBeInTheDocument();
  });
});

describe("resource form section shapes", () => {
  async function edit(sections: Sections) {
    const { screen } = await renderShell("/products/1/edit", {
      admin: createTestAdmin([lumen.record("products", () => product(1)), ...emptyLists()]),
      forms: { products: { sections } },
    });
    await expect.poll(() => document.querySelector('[data-field="rating"]')).not.toBeNull();
    return screen;
  }

  it("should_draw_no_heading_for_a_section_without_a_title_on_the_page", async () => {
    await edit([{ fields: [["price", "rating"]] }, { title: TEXT, fields: ["description"] }]);
    const section = document
      .querySelector('[data-field="rating"]')
      ?.closest('[data-slot="form-section"]');

    expect(section?.querySelector("h2")).toBeNull();
  });

  it("should_show_a_section_description_on_the_page", async () => {
    const screen = await edit([
      { title: PRICING, fields: [["price", "rating"]] },
      { title: TEXT, description: ABOUT, fields: ["description"] },
    ]);

    await expect.element(screen.getByText(ABOUT)).toBeVisible();
  });
});
