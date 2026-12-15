import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ObjectList } from "../../src";
import { createTestAdmin, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const REFUNDS = [
  { id: 1, amount: 12, reason: "Damaged", created_at: "2026-11-04T09:00:00Z" },
  { id: 2, amount: 8, reason: "Late", created_at: "2026-11-05T09:00:00Z" },
  { id: 3, amount: 4, reason: "Missing", created_at: "2026-11-06T09:00:00Z" },
];

function orders(refunds: readonly object[] = REFUNDS) {
  return createTestAdmin(
    [lumen.record("orders", () => order(22, { refunds })), lumen.list("orders", [])],
    { resources: { orders: { fields: { refunds: { emptyText: "No refunds yet." } } } } },
  );
}

function region(name: string) {
  return page.getByRole("region", { name });
}

describe("lists of objects on record pages", () => {
  it("should_show_a_list_of_objects_as_chips_with_the_rest_behind_a_count", async () => {
    await renderShell("/orders/22", {
      admin: orders(),
      fields: { orders: { refunds: { as: "chips", item: { title: "{reason}" }, limit: 2 } } },
    });

    const section = region("Refunds");
    await expect.element(section.getByText("Damaged", { exact: true })).toBeVisible();
    await expect.element(section.getByText("Late", { exact: true })).toBeVisible();
    await expect.element(section.getByText("+1 more")).toBeVisible();
    expect(section.getByText("Missing", { exact: true }).query()).toBeNull();
  });

  it("should_number_the_items_and_link_each_one_from_its_own_fields", async () => {
    await renderShell("/orders/22", {
      admin: orders(),
      fields: {
        orders: {
          refunds: {
            as: "numbered",
            item: {
              title: "{reason}",
              secondary: "{amount}",
              meta: ["{reason}", "{missing}", "refund"],
              links: [{ label: "Open receipt", href: "https://pay.example.test/refunds/{id}" }],
            },
          },
        },
      },
    });

    const list = region("Refunds").getByRole("list");
    await expect.element(list).toBeVisible();
    expect(list.element().tagName).toBe("OL");
    await expect.element(list.getByText("Damaged · refund")).toBeVisible();
    const links = region("Refunds").getByRole("link", { name: /Open receipt/ });
    expect(links.elements()).toHaveLength(REFUNDS.length);
    expect(links.elements()[0]?.getAttribute("href")).toBe("https://pay.example.test/refunds/1");
  });

  it("should_fold_each_item_until_it_is_opened", async () => {
    await renderShell("/orders/22", {
      admin: orders(),
      fields: {
        orders: {
          refunds: {
            as: "disclosure",
            item: { title: "{reason}", quote: "Refunded {amount} on order" },
          },
        },
      },
    });

    const toggle = region("Refunds").getByRole("button", { name: "Damaged" });
    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect.element(page.getByText("Refunded $12.00 on order")).toBeVisible();
  });

  it("should_word_item_parts_by_the_labels_of_the_list_item_fields", async () => {
    await renderShell("/orders/22", {
      admin: createTestAdmin(
        [lumen.record("orders", () => order(22, { refunds: REFUNDS })), lumen.list("orders", [])],
        {
          resources: {
            orders: {
              fields: { "refunds[].reason": { enumLabels: { Damaged: "Arrived damaged" } } },
            },
          },
        },
      ),
      fields: {
        orders: { refunds: { as: "numbered", item: { title: "#{id}", meta: ["{reason|label}"] } } },
      },
    });

    await expect.element(region("Refunds").getByText("Arrived damaged")).toBeVisible();
  });

  it("should_show_captioned_cards_with_a_linked_title_and_a_show_all_button", async () => {
    await renderShell("/orders/22", {
      admin: orders(),
      fields: {
        orders: {
          refunds: {
            as: "cards",
            item: { title: "{reason}", secondary: "{amount}", link: "/orders/{id}" },
            limit: 2,
          },
        },
      },
    });

    const section = region("Refunds");
    await expect.element(section.getByRole("link", { name: /Damaged/ })).toBeVisible();
    expect(section.getByRole("link", { name: /Missing/ }).query()).toBeNull();
    await section.getByRole("button", { name: "Show all 3" }).click();
    await expect.element(section.getByRole("link", { name: /Missing/ })).toBeVisible();
  });

  it("should_show_captioned_cards_for_a_list_of_images_when_cards_are_asked_for", async () => {
    const images = [
      {
        id: 11,
        url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        width: 8,
        height: 8,
      },
      {
        id: 12,
        url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        width: 8,
        height: 8,
      },
    ];
    await renderShell("/products/7", {
      admin: createTestAdmin([
        lumen.record("products", () => product(7, { images })),
        lumen.list("products", []),
        lumen.list("categories", []),
      ]),
      fields: {
        products: { images: { as: "cards", item: { title: "Edition {id}", image: "{url}" } } },
      },
    });

    const section = region("Images");
    await expect.element(section.getByText("Edition 11")).toBeVisible();
    await expect.element(section.getByText("Edition 12")).toBeVisible();
  });

  it("should_swap_a_card_image_that_fails_to_load_for_the_placeholder", async () => {
    const images = [
      {
        id: 11,
        url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        width: 8,
        height: 8,
      },
      { id: 12, url: "data:image/png;base64,broken", width: 8, height: 8 },
    ];
    await renderShell("/products/7", {
      admin: createTestAdmin([
        lumen.record("products", () => product(7, { images })),
        lumen.list("products", []),
        lumen.list("categories", []),
      ]),
      fields: {
        products: { images: { as: "cards", item: { title: "Edition {id}", image: "{url}" } } },
      },
    });

    const section = region("Images");
    await expect.element(section.getByText("Edition 12")).toBeVisible();
    await expect
      .poll(() => section.element().querySelectorAll('[data-slot="image-fallback"]').length)
      .toBe(1);
    expect(section.element().querySelectorAll("img")).toHaveLength(1);
  });

  it("should_say_the_field_empty_text_when_an_items_table_is_empty", async () => {
    await renderShell("/orders/22", { admin: orders([]) });

    await expect.element(region("Refunds").getByText("No refunds yet.")).toBeVisible();
    expect(region("Refunds").getByRole("table").query()).toBeNull();
  });

  it("should_leave_out_an_empty_items_table_without_empty_text", async () => {
    await renderShell("/orders/22", {
      admin: createTestAdmin([
        lumen.record("orders", () => order(22, { refunds: [] })),
        lumen.list("orders", []),
      ]),
    });

    await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(region("Refunds").query()).toBeNull();
  });

  it("should_say_the_field_empty_text_when_a_presented_list_is_empty", async () => {
    await renderShell("/orders/22", {
      admin: orders([]),
      fields: { orders: { refunds: { as: "chips", item: { title: "{reason}" } } } },
    });

    await expect.element(region("Refunds").getByText("No refunds yet.")).toBeVisible();
  });
});

describe("ObjectList block", () => {
  it("should_render_plain_items_in_a_user_composed_page", async () => {
    await renderShell("/sources", {
      pages: [
        {
          path: "/sources",
          label: "Sources",
          element: (
            <ObjectList
              label="Sources"
              as="numbered"
              items={[{ title: "Handbook", pages: "p. 4" }]}
              item={{ title: "{title}", secondary: "{pages}" }}
            />
          ),
        },
      ],
    });

    await expect.element(page.getByRole("list", { name: "Sources" })).toBeVisible();
    await expect.element(page.getByText("p. 4")).toBeVisible();
  });
});

describe("lists of objects in section slots", () => {
  it("should_draw_a_list_field_of_a_slot_as_its_configured_list", async () => {
    await renderShell("/orders/22", {
      admin: orders(),
      fields: { orders: { refunds: { as: "numbered", item: { title: "{reason}" } } } },
      sections: { orders: { add: [{ id: "evidence", title: "Evidence", fields: ["refunds"] }] } },
    });

    const list = region("Evidence").getByRole("list");
    await expect.element(list).toBeVisible();
    expect(list.element().tagName).toBe("OL");
    await expect.element(list.getByText("Damaged", { exact: true })).toBeVisible();
    expect(region("Evidence").element().querySelector('[data-slot="facts"]')).toBeNull();
    expect(page.getByRole("region", { name: "Refunds" }).query()).toBeNull();
  });
});
