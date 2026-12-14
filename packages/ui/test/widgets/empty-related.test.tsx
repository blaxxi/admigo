import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import type { ConfigOverrides } from "@admigo/core";
import { createTestAdmin, customer } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const NO_ORDERS = {
  title: "No orders yet",
  description: "Orders this customer places appear here.",
};

afterEach(() => cleanup());

function customers(overrides: ConfigOverrides) {
  return createTestAdmin(
    [
      lumen.record("customers", () => customer(4, { name: "Ada Park" })),
      http.get(`${LUMEN_BASE_URL}/customers/:id/orders`, () =>
        HttpResponse.json({ data: [], meta: { total: 0 } }),
      ),
      lumen.list("orders", []),
      lumen.list("customers", [customer(4)]),
    ],
    overrides,
  );
}

function section(): Element | null {
  return document.querySelector('[data-slot="related-list"][data-relation="orders"]');
}

describe("empty related lists", () => {
  it("should_show_an_empty_related_list_with_the_child_copy_when_show_empty_is_set", async () => {
    const admin = customers({
      resources: {
        customers: { relations: { orders: { showEmpty: true } } },
        orders: { empty: NO_ORDERS },
      },
    });

    await renderShell("/customers/4", { admin });

    await expect.poll(() => section()?.textContent ?? "").toContain(NO_ORDERS.title);
    expect(section()?.textContent).toContain(NO_ORDERS.description);
    expect(section()?.querySelector('[data-slot="empty-state"]')).not.toBeNull();
  });

  it("should_leave_out_an_empty_related_list_by_default", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: customers({ resources: { orders: { empty: NO_ORDERS } } }),
    });

    await expect.element(screen.getByText("Ada Park").first()).toBeVisible();
    await settled();
    expect(section()).toBeNull();
  });

  it("should_show_a_relation_own_empty_copy_over_the_child_copy", async () => {
    const own = { title: "Nothing ordered", description: "Place an order for this customer." };
    const admin = customers({
      resources: {
        customers: { relations: { orders: { showEmpty: true, empty: own } } },
        orders: { empty: NO_ORDERS },
      },
    });

    await renderShell("/customers/4", { admin });

    await expect.poll(() => section()?.textContent ?? "").toContain(own.title);
    expect(section()?.textContent).toContain(own.description);
    expect(section()?.textContent).not.toContain(NO_ORDERS.title);
  });

  it("should_apply_settings_to_a_relation_inferred_from_another_resource", async () => {
    const own = { title: "No notes yet", description: "Notes about this customer show here." };
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        http.get(`${LUMEN_BASE_URL}/customers/:id/orders`, () =>
          HttpResponse.json({ data: [], meta: { total: 0 } }),
        ),
        lumen.list("orders", []),
        lumen.list("notes", []),
        lumen.list("customers", [customer(4)]),
      ],
      {
        resources: {
          customers: { relations: { notes_customer_id: { showEmpty: true, empty: own } } },
          notes: {
            label: "Notes",
            path: "/notes",
            idField: "id",
            operations: { list: true, get: false, create: false, update: false, delete: false },
            fields: [
              {
                name: "id",
                type: "integer",
                label: "Id",
                nullable: false,
                readOnly: true,
                required: true,
              },
              {
                name: "customer_id",
                type: "relation",
                label: "Customer",
                nullable: false,
                readOnly: true,
                required: true,
                filterOps: ["eq"],
                relation: { resource: "customers", kind: "belongsTo" },
              },
            ],
          },
        },
      },
    );

    await renderShell("/customers/4", { admin });

    const notes = () =>
      document.querySelector('[data-slot="related-list"][data-relation="notes_customer_id"]');
    await expect.poll(() => notes()?.textContent ?? "").toContain(own.title);
  });
});
