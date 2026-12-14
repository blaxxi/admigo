import { describe, expect, it } from "vitest";
import { createTestAdmin } from "../factories";
import { composeDashboard } from "../../src/pages/home/model/compose";
import type { DashboardBlock, OverviewTile } from "../../src/pages/home/model/compose";

const STATUSES = {
  has: (resource: string, field: string) => `${resource}.${field}` === "orders.status",
};
const MONEY = {
  resources: {
    customers: { fields: { email: { type: "email" as const } } },
    orders: {
      fields: { total: { type: "money" as const }, refunded: { type: "money" as const } },
      views: [
        {
          id: "pending",
          resource: "orders",
          name: "Pending",
          scope: "global" as const,
          query: {
            filters: [{ field: "status", op: "eq" as const, value: "pending" }],
            sort: [],
            page: { kind: "offset" as const, page: 1, perPage: 50 },
          },
        },
      ],
    },
  },
};

function tileName(tile: OverviewTile): string {
  if (tile.kind === "breakdown") return `status:${tile.props.field ?? ""}`;
  return `${tile.props.resource}:${tile.props.metric ?? "count"}`;
}

function block<K extends DashboardBlock["kind"]>(
  blocks: readonly DashboardBlock[],
  kind: K,
): Extract<DashboardBlock, { kind: K }> | undefined {
  return blocks.find(
    (candidate): candidate is Extract<DashboardBlock, { kind: K }> => candidate.kind === kind,
  );
}

describe("dashboard composition", () => {
  it("should_compose_today_overview_and_lists_in_that_order_for_a_money_resource", () => {
    const blocks = composeDashboard(createTestAdmin([], MONEY), STATUSES, undefined);

    expect(blocks.map((item) => item.kind)).toEqual(["today", "overview", "lists"]);
  });

  it("should_lead_today_with_volume_and_count", () => {
    const today = block(composeDashboard(createTestAdmin([], MONEY), STATUSES, undefined), "today");

    expect(today?.leads.map((lead) => lead.metric ?? "count")).toEqual(["sum:total", "count"]);
  });

  it("should_build_a_full_row_of_commerce_tiles_with_refunds_down_good", () => {
    const overview = block(
      composeDashboard(createTestAdmin([], MONEY), STATUSES, undefined),
      "overview",
    );

    expect(overview?.tiles.map(tileName)).toEqual([
      "orders:sum:total",
      "orders:count",
      "orders:average:total",
      "orders:sum:refunded",
      "customers:count",
      "status:status",
    ]);
    const refunds = overview?.tiles[3];
    expect(refunds?.kind === "metric" ? refunds.props.polarity : undefined).toBe("down-good");
  });

  it("should_rank_related_records_by_the_money_field_and_follow_a_named_primary", () => {
    const admin = createTestAdmin([], MONEY);

    const lists = block(composeDashboard(admin, STATUSES, undefined), "lists");
    const products = composeDashboard(admin, STATUSES, { primary: "products" });

    expect(lists?.ranking).toEqual({ resource: "orders", by: "customer_id", metric: "sum:total" });
    expect(block(products, "lists")?.recent).toBe("products");
  });

  it("should_render_nothing_when_the_dashboard_is_turned_off", () => {
    expect(composeDashboard(createTestAdmin(), STATUSES, false)).toEqual([]);
  });
});
