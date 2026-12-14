import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { ConfigOverrides } from "@admigo/core";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const LOCKED = "Archived products keep their price.";

function cell(row: number, column: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    `tr[data-row-id="${row}"] td[data-col="${column}"]`,
  );
  if (found === null) throw new Error(`No cell ${row}/${column}.`);
  return found;
}

function admin(overrides: ConfigOverrides, sent: unknown[]) {
  const rows = [
    product(1, { name: "Desk lamp", status: "active" }),
    product(2, { name: "Old lamp", status: "archived" }),
  ];
  return createTestAdmin(
    [
      lumen.list(PRODUCTS, rows),
      http.put(`${LUMEN_BASE_URL}/${PRODUCTS}/:id`, async ({ request, params }) => {
        sent.push({ path: `update/${String(params["id"])}`, body: await request.json() });
        return HttpResponse.json({ data: rows[0] });
      }),
      http.put(`${LUMEN_BASE_URL}/${PRODUCTS}/:id/tags`, async ({ request, params }) => {
        sent.push({ path: `tags/${String(params["id"])}`, body: await request.json() });
        return HttpResponse.json({ data: rows[0] });
      }),
    ],
    overrides,
  );
}

async function shown(overrides: ConfigOverrides, sent: unknown[] = []) {
  const { screen } = await renderShell(`/${PRODUCTS}`, { admin: admin(overrides, sent) });
  await expect.element(screen.getByText("Desk lamp")).toBeVisible();
  return screen;
}

describe("inline edit rules", () => {
  it("should_lock_a_cell_with_its_reason_when_the_row_matches_disabled_when", async () => {
    await shown({
      resources: {
        products: {
          fields: {
            price: {
              disabledWhen: { field: "status", op: "eq", value: "archived" },
              disabledReason: LOCKED,
            },
          },
        },
      },
    });

    expect(cell(1, "price").hasAttribute("data-editable")).toBe(true);
    expect(cell(2, "price").hasAttribute("data-editable")).toBe(false);
    expect(cell(2, "price").getAttribute("title")).toBe(LOCKED);
  });

  it("should_cycle_an_enum_cell_to_its_next_value", async () => {
    const sent: unknown[] = [];
    await shown({ resources: { products: { fields: { status: { format: "cycle" } } } } }, sent);

    await userEvent.dblClick(cell(1, "status"));

    await expect.poll(() => sent).toEqual([{ path: "update/1", body: { status: "archived" } }]);
  });

  it("should_save_through_the_named_operation_when_the_field_edits_via_one", async () => {
    const sent: unknown[] = [];
    await shown(
      {
        resources: {
          products: {
            fields: {
              status: {
                format: "cycle",
                editVia: { operation: "products.tags.update", param: "value" },
              },
            },
          },
        },
      },
      sent,
    );

    await userEvent.dblClick(cell(1, "status"));

    await expect.poll(() => sent).toEqual([{ path: "tags/1", body: { value: "archived" } }]);
  });
});
