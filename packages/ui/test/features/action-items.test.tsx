import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const REFUNDS = [
  { id: 7, amount: 12, reason: "Damaged", created_at: "2026-11-04T09:00:00Z" },
  { id: 8, amount: 8, reason: "Late", created_at: "2026-11-05T09:00:00Z" },
];

describe("list field in an action dialog", () => {
  it("should_list_the_record_items_under_the_form_and_delete_one_by_its_key", async () => {
    const removed: string[] = [];
    const admin = createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
          HttpResponse.json({ data: {} }),
        ),
        http.delete(`${LUMEN_BASE_URL}/tags/:tag`, ({ params }) => {
          removed.push(String(params["tag"]));
          return new HttpResponse(null, { status: 204 });
        }),
        lumen.record("orders", () => order(ORDER_ID, { refunds: REFUNDS })),
        lumen.list("orders", []),
      ],
      {
        operations: { "orders.refund": { items: "refunds" } },
        resources: {
          orders: { fields: { refunds: { itemOperations: { delete: "tags.destroy" } } } },
        },
      },
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = page.getByRole("dialog");
    const items = dialog.getByRole("list", { name: "Refunds" });
    await expect.element(items.getByText("Damaged")).toBeVisible();
    await items.getByRole("button", { name: "Delete" }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

    await expect.poll(() => removed).toEqual(["7"]);
    await expect.element(items.getByText("Damaged")).not.toBeInTheDocument();
    await expect.element(items.getByText("Late")).toBeVisible();
  });
});

function refundsAdmin(
  removed: string[],
  orders: NonNullable<ConfigOverrides["resources"]>[string],
) {
  return createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
      http.delete(`${LUMEN_BASE_URL}/tags/:tag`, ({ params }) => {
        removed.push(String(params["tag"]));
        return new HttpResponse(null, { status: 204 });
      }),
      lumen.record("orders", () => order(ORDER_ID, { refunds: REFUNDS })),
      lumen.list("orders", []),
    ],
    {
      operations: { "orders.refund": { items: "refunds" } },
      resources: { orders },
    },
  );
}

describe("list field items in an action dialog", () => {
  it("should_delete_an_item_at_once_when_its_delete_needs_no_confirmation", async () => {
    const removed: string[] = [];
    const admin = refundsAdmin(removed, {
      fields: { refunds: { itemOperations: { delete: "tags.destroy", confirmDelete: false } } },
    });
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const items = page.getByRole("dialog").getByRole("list", { name: "Refunds" });
    await items.getByRole("button", { name: "Delete" }).first().click();

    await expect.poll(() => removed).toEqual(["7"]);
    expect(page.getByRole("alertdialog").query()).toBeNull();
  });

  it("should_mark_an_item_delete_only_when_it_asks_first", async () => {
    const asks = refundsAdmin([], {
      fields: { refunds: { itemOperations: { delete: "tags.destroy" } } },
    });
    const first = await renderShell(`/orders/${ORDER_ID}`, { admin: asks });
    await first.screen.getByRole("button", { name: "Refund" }).click();
    const listed = page.getByRole("dialog").getByRole("list", { name: "Refunds" });
    await expect
      .element(listed.getByRole("button", { name: "Delete" }).first())
      .toHaveAttribute("aria-haspopup", "dialog");
    await first.screen.unmount();

    const atOnce = refundsAdmin([], {
      fields: { refunds: { itemOperations: { delete: "tags.destroy", confirmDelete: false } } },
    });
    const second = await renderShell(`/orders/${ORDER_ID}`, { admin: atOnce });
    await second.screen.getByRole("button", { name: "Refund" }).click();
    const items = page.getByRole("dialog").getByRole("list", { name: "Refunds" });
    await expect.element(items.getByRole("button", { name: "Delete" }).first()).toBeVisible();
    expect(
      items.getByRole("button", { name: "Delete" }).first().element().hasAttribute("aria-haspopup"),
    ).toBe(false);
  });

  it("should_format_item_fields_by_their_overrides", async () => {
    const admin = refundsAdmin([], {
      fields: {
        refunds: { itemOperations: { delete: "tags.destroy" } },
        "refunds[].amount": { type: "money" },
      },
    });
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const items = page.getByRole("dialog").getByRole("list", { name: "Refunds" });

    await expect.element(items.getByText("$12.00")).toBeVisible();
  });

  it("should_show_each_item_as_a_title_over_a_secondary_line_when_the_field_says_so", async () => {
    const admin = refundsAdmin([], {
      fields: {
        refunds: { itemOperations: { delete: "tags.destroy" } },
        "refunds[].amount": { type: "money" },
      },
    });
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin,
      fields: {
        orders: { refunds: { item: { title: "{amount}", secondary: ["{reason}", "#{id}"] } } },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const items = page.getByRole("dialog").getByRole("list", { name: "Refunds" });
    const first = items.getByRole("listitem").first();

    await expect.element(first.getByText("$12.00")).toBeVisible();
    await expect.element(first.getByText("Damaged · #7")).toBeVisible();
  });

  it("should_show_the_item_picture_when_the_field_names_an_item_image", async () => {
    const picture = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>";
    const admin = refundsAdmin([], {
      fields: { refunds: { itemOperations: { delete: "tags.destroy" } } },
    });
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin,
      fields: { orders: { refunds: { item: { title: "{reason}", image: picture } } } },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const items = page.getByRole("dialog").getByRole("list", { name: "Refunds" });
    await expect.element(items.getByText("Damaged")).toBeVisible();

    expect(items.element().querySelector("li img")?.getAttribute("src")).toBe(picture);
  });

  it("should_label_the_item_buttons_inside_the_dialog", async () => {
    const admin = refundsAdmin([], {
      fields: { refunds: { itemOperations: { delete: "tags.destroy" } } },
    });
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const items = page.getByRole("dialog").getByRole("list", { name: "Refunds" });

    await expect
      .element(items.getByRole("button", { name: "Delete" }).first())
      .toHaveTextContent("Delete");
  });
});
