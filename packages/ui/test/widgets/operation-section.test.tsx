import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { OperationSection } from "../../src";
import type { FieldSettings, OperationSectionSource } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const LIMIT = 184.5;
const OCEAN_DAYS = 32;
const RULES = `${LUMEN_BASE_URL}/orders/:order/refund-rules`;
const RECORD = order(22, { customer: customer(4), customer_id: 4 });
const ANSWER = {
  data: {
    limits: { maximum: LIMIT, currency: "USD", ocean_days: OCEAN_DAYS },
    sales: [
      { sold_on: "2026-10-01", platform: "Canopy", final_price: 1200 },
      { sold_on: "2026-10-12", platform: "Iris", final_price: 1350 },
    ],
    notes: ["Keys present", "Runs and drives"],
  },
};

interface Traffic {
  readonly calls: string[];
}

function admin(traffic: Traffic = { calls: [] }) {
  return createTestAdmin([
    http.get(RULES, ({ params }) => {
      traffic.calls.push(String(params["order"]));
      return HttpResponse.json(ANSWER);
    }),
    lumen.record("orders", () => RECORD),
    lumen.list("orders", [RECORD]),
    lumen.list("customers", [customer(4)]),
  ]);
}

const SECTIONS: readonly OperationSectionSource[] = [
  { operation: "orders.refundRules", render: "facts", path: "data.limits", label: "Limits" },
  {
    operation: "orders.refundRules",
    render: "table",
    path: "data.sales",
    label: "Earlier orders",
  },
  { operation: "orders.refundRules", render: "list", path: "data.notes", label: "Condition" },
];

const PEEKED: FieldSettings = {
  orders: {
    total: {
      peek: {
        operation: "orders.refundRules",
        render: "facts",
        path: "data.limits",
        label: "Limits",
      },
    },
  },
};

describe("sections fed by a member read", () => {
  it("should_render_facts_table_and_list_sections_from_one_member_get_on_the_record_page", async () => {
    const traffic: Traffic = { calls: [] };
    const { screen } = await renderShell("/orders/22", {
      admin: admin(traffic),
      sections: { orders: { reads: SECTIONS } },
    });

    const limits = screen.getByRole("region", { name: "Limits" });
    await expect.element(limits.getByText("Maximum")).toBeVisible();
    await expect.element(limits.getByText("184.5")).toBeVisible();
    await expect.element(limits.getByText("Ocean days")).toBeVisible();
    const sales = screen.getByRole("region", { name: "Earlier orders" });
    await expect.element(sales.getByRole("columnheader", { name: "Platform" })).toBeVisible();
    await expect.element(sales.getByText("Iris").first()).toBeVisible();
    const notes = screen.getByRole("region", { name: "Condition" });
    await expect.element(notes.getByText("Runs and drives")).toBeVisible();
    expect(new Set(traffic.calls)).toEqual(new Set(["22"]));
  });

  it("should_load_a_field_peek_only_when_it_opens_and_show_the_same_facts", async () => {
    const traffic: Traffic = { calls: [] };
    const { screen } = await renderShell("/orders", { admin: admin(traffic), fields: PEEKED });

    const trigger = screen.getByRole("button", { name: /Limits/ }).first();
    await expect.element(trigger).toBeVisible();
    expect(traffic.calls).toEqual([]);
    await userEvent.hover(trigger);

    const card = screen.getByRole("region", { name: "Limits" });
    await expect.element(card.getByText("Maximum")).toBeVisible();
    await expect.element(card.getByText("184.5")).toBeVisible();
    expect(card.element().closest('[data-slot="field-peek"]')).not.toBeNull();
    expect(traffic.calls).toEqual(["22"]);
  });

  it("should_place_an_operation_section_in_a_user_page", async () => {
    const screen = await renderWithProviders(
      <OperationSection
        resource="orders"
        id={22}
        operation="orders.refundRules"
        render="facts"
        path="data.limits"
        label="Limits"
      />,
      { admin: admin() },
    );

    await expect.element(screen.getByText("Maximum")).toBeVisible();
    await expect.element(screen.getByText("USD")).toBeVisible();
  });

  it("should_leave_a_section_out_when_its_path_is_missing", async () => {
    const screen = await renderWithProviders(
      <>
        <OperationSection
          resource="orders"
          id={22}
          operation="orders.refundRules"
          render="table"
          path="data.missing"
          label="Missing"
        />
        <OperationSection
          resource="orders"
          id={22}
          operation="orders.refundRules"
          render="list"
          path="data.notes"
          label="Condition"
        />
      </>,
      { admin: admin() },
    );

    await expect.element(screen.getByText("Keys present")).toBeVisible();
    expect(screen.getByText("Missing").query()).toBeNull();
  });
});

describe("empty member reads", () => {
  const EMPTY_SALES = { data: { limits: ANSWER.data.limits, sales: [], notes: [] } };
  const NO_SALES = { title: "No earlier sales", description: "Sales of this SKU appear here." };

  function quiet() {
    return createTestAdmin([
      http.get(RULES, () => HttpResponse.json(EMPTY_SALES)),
      lumen.record("orders", () => RECORD),
      lumen.list("orders", [RECORD]),
      lumen.list("customers", [customer(4)]),
    ]);
  }

  it("should_show_an_empty_read_with_its_copy_when_show_empty_is_set", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: quiet(),
      sections: {
        orders: {
          reads: [
            {
              operation: "orders.refundRules",
              render: "table",
              path: "data.sales",
              label: "Earlier orders",
              showEmpty: true,
              empty: NO_SALES,
            },
          ],
        },
      },
    });

    const sales = screen.getByRole("region", { name: "Earlier orders" });
    await expect.element(sales.getByText(NO_SALES.title)).toBeVisible();
    await expect.element(sales.getByText(NO_SALES.description)).toBeVisible();
  });

  it("should_leave_out_an_empty_read_by_default", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: quiet(),
      sections: {
        orders: {
          reads: [
            {
              operation: "orders.refundRules",
              render: "facts",
              path: "data.limits",
              label: "Limits",
            },
            {
              operation: "orders.refundRules",
              render: "table",
              path: "data.sales",
              label: "Sales",
            },
          ],
        },
      },
    });

    await expect.element(screen.getByRole("region", { name: "Limits" })).toBeVisible();
    expect(document.querySelector('[aria-label="Sales"]')).toBeNull();
  });
});
