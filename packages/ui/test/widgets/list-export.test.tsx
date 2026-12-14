import { http, HttpResponse } from "msw";
import { describe, expect, expectTypeOf, it } from "vitest";
import { userEvent } from "vitest/browser";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { createTestAdmin, customer, order, products } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import type { ListSettings } from "../../src/shared/config";
import "../../src/app/styles/styles.css";

type Spec = typeof lumenStoreSpec;

const ROWS = 3;
const ORDER_IDS = [1, 2, 3];
const LEGACY_CLIENT_EXPORT = JSON.parse('{ "products": { "export": "client" } }') as Readonly<
  Record<string, ListSettings>
>;

function listHandlers() {
  return [
    lumen.list("products", products(ROWS)),
    lumen.list(
      "orders",
      ORDER_IDS.map((id) => order(id)),
    ),
    lumen.list("customers", [customer(1)]),
    lumen.list("categories", []),
  ];
}

function exportSpec(): Spec {
  const spec = structuredClone(lumenStoreSpec) as unknown as { paths: Record<string, unknown> };
  spec.paths["/orders/export"] = {
    get: {
      operationId: "orders.export",
      responses: { "200": { description: "CSV", content: { "text/csv": {} } } },
    },
  };
  return spec as unknown as Spec;
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];
}

async function renderList(
  resource: string,
  options: Parameters<typeof renderShell>[1] = { admin: createTestAdmin(listHandlers()) },
) {
  const { screen } = await renderShell(`/${resource}`, options);
  await expect.poll(() => rows().length).toBe(ROWS);
  return screen;
}

describe("list export follows the API only", () => {
  it("should_offer_no_export_when_the_resource_has_no_export_operation", async () => {
    const screen = await renderList("orders");

    expect(screen.getByRole("button", { name: "Export" }).elements()).toHaveLength(0);
  });

  it("should_leave_the_selection_bar_without_export_selected", async () => {
    const screen = await renderList("products");

    await userEvent.click(screen.getByRole("checkbox", { name: "Select all rows" }));

    await expect.poll(() => document.querySelector('[data-slot="bulk-bar"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Export selected" }).elements()).toHaveLength(0);
  });

  it("should_offer_the_server_export_when_the_resource_has_an_export_operation", async () => {
    let requested = 0;
    const admin = createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders/export`, () => {
          requested += 1;
          return new HttpResponse("id\n1\n", { headers: { "Content-Type": "text/csv" } });
        }),
        ...listHandlers(),
      ],
      {},
      {},
      exportSpec(),
    );
    const screen = await renderList("orders", { admin });

    const buttons = screen.getByRole("button", { name: "Export" });
    expect(buttons.elements()).toHaveLength(1);
    await userEvent.click(buttons);

    await expect.poll(() => requested).toBe(1);
  });

  it("should_ignore_a_client_export_setting_when_the_resource_has_no_export_operation", async () => {
    const screen = await renderList("products", {
      admin: createTestAdmin(listHandlers()),
      lists: LEGACY_CLIENT_EXPORT,
    });

    await userEvent.click(screen.getByRole("checkbox", { name: "Select all rows" }));

    await expect.poll(() => document.querySelector('[data-slot="bulk-bar"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: /^Export/ }).elements()).toHaveLength(0);
  });

  it("should_have_no_client_export_setting_in_the_list_settings", () => {
    expectTypeOf<ListSettings>().not.toHaveProperty("export");
  });
});
