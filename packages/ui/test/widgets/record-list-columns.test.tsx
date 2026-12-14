import { describe, expect, it } from "vitest";
import { Dashboard, DashboardRow, RecordList } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const ADA = customer(2, { name: "Ada Lovelace" });

function admin() {
  return createTestAdmin(
    [
      lumen.list("orders", [
        order(7, { status: "shipped", total: 42, customer: ADA, customer_id: 2 }),
      ]),
      lumen.list("customers", [ADA]),
    ],
    { resources: { orders: { fields: { total: { type: "money" as const } } } } },
  );
}

function Recent() {
  return (
    <Dashboard title="Home">
      <DashboardRow>
        <RecordList
          resource="orders"
          label="Recent orders"
          columns={["status", "total", "customer_id", "created_at"]}
        />
      </DashboardRow>
    </Dashboard>
  );
}

function headers(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="widget-table"] thead th')].map(
    (cell) => cell.textContent ?? "",
  );
}

describe("RecordList with chosen columns", () => {
  it.each([WIDE, PHONE])("should_show_exactly_the_columns_asked_for_at_%o", async (viewport) => {
    const { screen } = await renderShell("/", { admin: admin(), viewport, home: Recent });

    await expect.poll(headers).toEqual(["Status", "Total", "Customer ID", "Created at"]);
    await expect.element(screen.getByRole("link", { name: /Shipped/i })).toBeVisible();
    await expect
      .poll(() => document.querySelector('[data-slot="widget-table"]')?.textContent)
      .toContain("Ada Lovelace");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport.width);
  });
});

describe("RecordList pages", () => {
  const PAGE = 2;
  const ORDERS = 5;

  function many() {
    return createTestAdmin([
      lumen.list(
        "orders",
        Array.from({ length: ORDERS }, (_, index) => order(index + 1, { total: index + 1 })),
      ),
      lumen.list("customers", [ADA]),
    ]);
  }

  function Paged() {
    return (
      <Dashboard title="Home">
        <DashboardRow>
          <RecordList
            resource="orders"
            label="Orders"
            pageSize={PAGE}
            columns={[
              "total",
              { id: "named", label: "Named", render: (row) => `Order ${String(row["id"])}` },
            ]}
          />
        </DashboardRow>
      </Dashboard>
    );
  }

  function named(): readonly string[] {
    return [...document.querySelectorAll('[data-slot="widget-table"] tbody tr')].map(
      (row) => row.lastElementChild?.textContent ?? "",
    );
  }

  it("should_page_its_rows_in_place_with_the_shared_pager", async () => {
    const { screen } = await renderShell("/", { admin: many(), viewport: WIDE, home: Paged });

    await expect.poll(named).toEqual(["Order 1", "Order 2"]);
    await expect.element(screen.getByText("Page 1 of 3")).toBeVisible();
    await screen.getByRole("button", { name: "Next page" }).click();
    await expect.poll(named).toEqual(["Order 3", "Order 4"]);
    await expect.element(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
  });
});
