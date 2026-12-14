import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { FieldValue } from "../../src";
import { createTestAdmin, customer } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const CUSTOMER_ID = 4;
const PAID = { "orders.status": { paid: { glyph: "half", hue: "blue" } } } as const;

afterEach(() => cleanup());

describe("FieldValue", () => {
  it("should_show_a_status_the_way_the_lists_show_it", async () => {
    await renderWithProviders(<FieldValue resource="orders" field="status" value="paid" />, {
      settings: { statuses: PAID },
    });

    const value = page.getByText("Paid");
    await expect.element(value).toBeVisible();
    expect(
      value.element().closest("[data-slot=field-value]")?.querySelector("[data-hue]"),
    ).not.toBeNull();
    expect(
      value
        .element()
        .closest("[data-slot=field-value]")
        ?.querySelector("[data-hue]")
        ?.getAttribute("data-hue"),
    ).toBe("blue");
  });

  it("should_show_a_related_record_by_its_name", async () => {
    const admin = createTestAdmin([
      lumen.record("customers", () => customer(CUSTOMER_ID)),
      lumen.list("customers", [customer(CUSTOMER_ID)]),
    ]);
    await renderWithProviders(
      <FieldValue resource="orders" field="customer_id" value={CUSTOMER_ID} />,
      { admin },
    );

    await expect.element(page.getByText(`Customer ${String(CUSTOMER_ID)}`)).toBeVisible();
  });

  it("should_show_a_short_choice_label_and_the_full_one_on_hover", async () => {
    const admin = createTestAdmin([], {
      resources: {
        orders: { fields: { status: { surfaces: { list: { enumLabels: { paid: "PD" } } } } } },
      },
    });
    await renderWithProviders(<FieldValue resource="orders" field="status" value="paid" />, {
      admin,
    });

    await userEvent.hover(page.getByText("PD"));
    await expect.element(page.getByText("Paid")).toBeVisible();
  });

  it("should_tone_a_number_by_the_field_rules", async () => {
    const admin = createTestAdmin([], {
      resources: {
        orders: {
          fields: {
            refunded: {
              tones: [{ when: { field: "refunded", op: "eq", value: 0 }, tone: "muted" }],
            },
          },
        },
      },
    });
    await renderWithProviders(
      <div>
        <span data-testid="none">
          <FieldValue resource="orders" field="refunded" value={0} record={{ refunded: 0 }} />
        </span>
        <span data-testid="some">
          <FieldValue resource="orders" field="refunded" value={3} record={{ refunded: 3 }} />
        </span>
      </div>,
      { admin },
    );

    const color = (id: string) =>
      getComputedStyle(page.getByTestId(id).getByText(/\d/u).element()).color;
    await expect.poll(() => color("none")).not.toBe(color("some"));
  });
});
