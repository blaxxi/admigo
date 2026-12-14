import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const CUSTOMER = customer(2, { name: "Ada Lovelace" });
const RANGED = {
  resources: { orders: { fields: { created_at: { filterOps: ["gte" as const, "lt" as const] } } } },
};
const RANGE_MAPPING = {
  filter: {
    param: "filter[{field}]",
    ops: { eq: "", in: "", gte: "_gte", lt: "_lt" },
    opStyle: "suffix",
    arraySeparator: ",",
  },
  sort: { param: "sort", descPrefix: "-", separator: "," },
  page: { kind: "offset", pageParam: "page", perPageParam: "per_page" },
  response: { itemsPath: "data", totalPath: "meta.total" },
} as const;

function ordersAdmin(overrides: Parameters<typeof createTestAdmin>[1] = RANGED) {
  return createTestAdmin(
    [
      lumen.list("orders", [order(1, { customer: CUSTOMER, customer_id: 2 })]),
      lumen.list("customers", [CUSTOMER]),
    ],
    overrides,
    { mapping: RANGE_MAPPING },
  );
}

function chips(): string[] {
  return [
    ...document.querySelectorAll(
      '[data-slot="toolbar"] [data-slot="filter-bar"] [data-slot="filter-chip"]',
    ),
  ].map((chip) => chip.textContent ?? "");
}

describe("datetime range presets in list filters", () => {
  it("should_show_a_named_preset_from_the_url_as_one_chip", async () => {
    await renderShell("/orders?f.created_at.within=week", { admin: ordersAdmin() });

    await expect.poll(chips).toHaveLength(1);
    expect(chips()[0]).toContain("This week");
  });

  it("should_write_a_picked_preset_to_the_url_by_name", async () => {
    const { screen, router } = await renderShell("/orders", { admin: ordersAdmin() });

    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Created/ }).click();
    await screen.getByRole("button", { name: "This month" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("f.created_at.within=month");
    expect(chips()[0]).toContain("This month");
  });
});

describe("rolling and restricted range presets", () => {
  it("should_offer_rolling_days_like_the_dashboard_period", async () => {
    const { screen, router } = await renderShell("/orders", { admin: ordersAdmin() });

    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Created/ }).click();
    await screen.getByRole("button", { name: "Last 30 days" }).click();

    await expect.poll(() => router.state.location.searchStr).toContain("f.created_at.within=30d");
    expect(chips()[0]).toContain("Last 30 days");
  });

  it("should_offer_only_the_presets_a_field_names", async () => {
    const restricted = {
      resources: {
        orders: {
          fields: {
            created_at: {
              filterOps: ["gte" as const, "lt" as const],
              filterPeriods: ["today" as const, "7d" as const],
            },
          },
        },
      },
    };
    const { screen } = await renderShell("/orders", { admin: ordersAdmin(restricted) });

    await screen.getByRole("button", { name: "Filter" }).click();
    await screen.getByRole("option", { name: /Created/ }).click();

    await expect.element(screen.getByRole("button", { name: "Last 7 days" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Today" })).toBeVisible();
    expect(screen.getByRole("button", { name: "This month" }).query()).toBeNull();
  });
});
