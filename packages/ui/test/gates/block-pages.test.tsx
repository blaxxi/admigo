import { http, HttpResponse } from "msw";
import { useState } from "react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  Breakdown,
  Chart,
  Dashboard,
  DashboardRow,
  DataTable,
  Dialog,
  Funnel,
  Leaderboard,
  Metric,
  SegmentedControl,
  useEndpoint,
  usePeriod,
} from "../../src";
import type { DataTableColumn } from "../../src";
import { axeViolations } from "../axe";
import { fixClock, freeClock } from "../clock";
import { createTestAdmin, lumenSpecWith } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { scaleFindings } from "./index";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

interface Kpi {
  readonly value: number | null;
  readonly previous: number | null;
  readonly extra?: string;
}

interface Sales {
  readonly kpis: {
    readonly revenue: Kpi;
    readonly orders: Kpi;
    readonly checkout: Kpi;
    readonly refunds: Kpi;
    readonly balance: Kpi;
  };
  readonly daily: readonly {
    readonly date: string;
    readonly revenue: number;
    readonly revenue_before: number;
  }[];
  readonly funnel: readonly {
    readonly label: string;
    readonly value: number;
    readonly previous: number;
  }[];
  readonly brands: readonly {
    readonly brand: string;
    readonly orders: number;
    readonly orders_before: number;
    readonly revenue: number;
    readonly revenue_before: number;
  }[];
  readonly countries: readonly {
    readonly label: string;
    readonly value: number;
    readonly detail: number;
  }[];
  readonly products: readonly { readonly label: string; readonly value: number }[];
}

function sales(brand: string): Sales {
  const scale = brand === "all" ? 2 : 1;
  return {
    kpis: {
      revenue: { value: 4_820 * scale, previous: 3_950 * scale, extra: "+ €120" },
      orders: { value: 61 * scale, previous: 0 },
      checkout: { value: 0.42, previous: 0.38 },
      refunds: { value: 3, previous: 5 },
      balance: { value: null, previous: null },
    },
    daily: Array.from({ length: 17 }, (_, index) => ({
      date: `2026-11-${String(index + 1).padStart(2, "0")}`,
      revenue: (200 + ((index * 37) % 180)) * scale,
      revenue_before: (180 + ((index * 23) % 160)) * scale,
    })),
    funnel: [
      { label: "Opened checkout", value: 812, previous: 760 },
      { label: "Sent to Stripe", value: 214, previous: 190 },
      { label: "Paid", value: 61, previous: 58 },
    ],
    brands: [
      { brand: "Northwind", orders: 40, orders_before: 33, revenue: 3_200, revenue_before: 2_700 },
      { brand: "Contoso", orders: 21, orders_before: 25, revenue: 1_620, revenue_before: 1_250 },
    ],
    countries: [
      { label: "United States", value: 31, detail: 2_480 },
      { label: "Canada", value: 12, detail: 960 },
      { label: "Poland", value: 9, detail: 690 },
    ],
    products: [
      { label: "Desk lamp", value: 44 },
      { label: "Floor lamp", value: 12 },
      { label: "Wall lamp", value: 5 },
    ],
  };
}

function isSales(raw: unknown): raw is { readonly data: Sales } {
  if (typeof raw !== "object" || raw === null) return false;
  const data: unknown = Reflect.get(raw, "data");
  return typeof data === "object" && data !== null && "kpis" in data;
}

function readSales(raw: unknown): Sales | undefined {
  return isSales(raw) ? raw.data : undefined;
}

const OBJECT = { type: "object", additionalProperties: true } as const;

function spec() {
  const base = lumenSpecWith({});
  const read = (operationId: string) => ({
    get: {
      operationId,
      tags: ["Reports"],
      parameters: ["from", "to", "compare", "brand"].map((name) => ({
        name,
        in: "query",
        required: false,
        schema: { type: "string" },
      })),
      responses: {
        "200": {
          description: "Report",
          content: {
            "application/json": {
              schema: { type: "object", properties: { data: OBJECT }, required: ["data"] },
            },
          },
        },
      },
    },
  });
  Reflect.set(base.paths, "/dashboard", read("dashboard"));
  Reflect.set(base.paths, "/navigation-badges", read("navigation-badges"));
  return base;
}

interface Calls {
  readonly dashboard: URL[];
}

function admin(calls: Calls) {
  return createTestAdmin(
    [
      http.get(`${LUMEN_BASE_URL}/dashboard`, ({ request }) => {
        const url = new URL(request.url);
        calls.dashboard.push(url);
        return HttpResponse.json({ data: sales(url.searchParams.get("brand") ?? "all") });
      }),
      http.get(`${LUMEN_BASE_URL}/navigation-badges`, () =>
        HttpResponse.json({ data: { orders: 3, failed: 120 } }),
      ),
      ...emptyLists(),
    ],
    {},
    {},
    spec(),
  );
}

interface BrandRow {
  readonly brand: string;
  readonly orders: number;
  readonly orders_before: number;
  readonly revenue: number;
  readonly revenue_before: number;
}

const BRAND_COLUMNS: readonly DataTableColumn<BrandRow>[] = [
  { key: "brand", label: "Brand" },
  { key: "orders", label: "Paid orders", format: "number", previous: "orders_before", total: true },
  {
    key: "revenue",
    label: "Revenue",
    format: "money",
    currency: "EUR",
    previous: "revenue_before",
    total: true,
  },
];

const DAILY_COLUMNS: readonly DataTableColumn<Sales["daily"][number]>[] = [
  { key: "date", label: "Day", format: "date", sortable: true },
  { key: "revenue", label: "Revenue", format: "money", currency: "EUR", total: true },
];

function SalesPage(): ReactElement {
  const period = usePeriod();
  const [brand, setBrand] = useState("all");
  const report = useEndpoint("dashboard", {
    query: {
      from: period.from ?? "",
      to: period.to,
      compare: period.compare,
      ...(brand === "all" ? {} : { brand }),
    },
    select: readSales,
  });
  const data = report.data;
  const status = report.status;
  const retry = report.refetch;
  const kpi = (pick: (sales: Sales) => Kpi) => (data === undefined ? undefined : pick(data));
  return (
    <>
      <DashboardRow title="Sales" columns={5} period>
        <Metric
          label="Revenue"
          value={kpi((s) => s.kpis.revenue)?.value}
          previous={kpi((s) => s.kpis.revenue)?.previous}
          secondary={kpi((s) => s.kpis.revenue)?.extra}
          format="money"
          currency="EUR"
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Paid orders"
          value={kpi((s) => s.kpis.orders)?.value}
          previous={kpi((s) => s.kpis.orders)?.previous}
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Checkout to paid"
          value={kpi((s) => s.kpis.checkout)?.value}
          previous={kpi((s) => s.kpis.checkout)?.previous}
          format="percent"
          delta="points"
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Refunds"
          value={kpi((s) => s.kpis.refunds)?.value}
          previous={kpi((s) => s.kpis.refunds)?.previous}
          polarity="down-good"
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Hub balance"
          value={kpi((s) => s.kpis.balance)?.value}
          format="money"
          currency="EUR"
          status={status}
          onRetry={retry}
        />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 2fr) minmax(0, 1fr)">
        <Chart
          kind="bar"
          title="Revenue"
          label="Revenue per day"
          data={data?.daily}
          status={status === "error" ? "error" : "ready"}
          onRetry={retry}
          x="date"
          format="money"
          currency="EUR"
          series={[{ key: "revenue", label: "This period", compare: "revenue_before" }]}
          actions={
            <SegmentedControl
              label="Brand"
              value={brand}
              onValueChange={setBrand}
              options={[
                { value: "all", label: "Both brands" },
                { value: "northwind", label: "Northwind" },
                { value: "contoso", label: "Contoso" },
              ]}
            />
          }
        />
        <Funnel label="Report funnel" steps={data?.funnel} status={status} onRetry={retry} />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr)">
        <DataTable
          label="Sales by brand"
          rows={data?.brands}
          columns={BRAND_COLUMNS}
          totals
          status={status}
          onRetry={retry}
          actions={
            <Dialog
              title="Daily data"
              description="Revenue on each day of the period."
              trigger="View daily data"
            >
              <DataTable
                label="Daily revenue"
                heading={false}
                rows={data?.daily}
                columns={DAILY_COLUMNS}
                pageSize={10}
              />
            </Dialog>
          }
        />
        <Leaderboard
          label="Card countries"
          items={data?.countries}
          valueLabel="Paid"
          detailLabel="Revenue"
          detailFormat="money"
          currency="EUR"
          status={status}
          onRetry={retry}
        />
        <Breakdown label="What sold" items={data?.products} status={status} onRetry={retry} />
      </DashboardRow>
    </>
  );
}

function Sales(): ReactElement {
  return (
    <Dashboard
      title="Dashboard"
      period="month"
      presets={["today", "month", "last_month", "7d", "30d", "90d", "year", "all", "custom"]}
    >
      <SalesPage />
    </Dashboard>
  );
}

function PulseNumbers(): ReactElement {
  const period = usePeriod();
  const report = useEndpoint("dashboard", {
    query: { from: period.from ?? "", to: period.to },
    select: readSales,
    refetchInterval: 60_000,
  });
  const data = report.data;
  return (
    <DashboardRow title="Questions" columns={2} period>
      <Metric
        label="New users"
        value={data?.kpis.orders.value}
        previous={data?.kpis.orders.previous}
        status={report.status}
        onRetry={report.refetch}
      />
      <Leaderboard
        label="Most asked-about products"
        items={data?.countries}
        status={report.status}
        onRetry={report.refetch}
      />
    </DashboardRow>
  );
}

function Pulse(): ReactElement {
  return (
    <Dashboard title="Pulse" period="30d" presets={["7d", "30d", "90d"]}>
      <PulseNumbers />
    </Dashboard>
  );
}

function render(viewport: typeof WIDE | typeof PHONE, calls: Calls) {
  return renderShell("/sales", {
    admin: admin(calls),
    viewport,
    pages: [
      { path: "/sales", label: "Sales", element: <Sales /> },
      { path: "/pulse", label: "Pulse", element: <Pulse /> },
    ],
    badges: [
      {
        operation: "navigation-badges",
        interval: false,
        counts: { orders: "data.orders", "/sales": "data.failed" },
      },
    ],
  });
}

beforeEach(() => fixClock(new Date("2026-11-17T12:00:00Z")));
afterEach(freeClock);

describe("a dashboard built from public blocks", () => {
  it("should_show_endpoint_numbers_with_deltas_new_and_unknown", async () => {
    const calls: Calls = { dashboard: [] };
    const { screen } = await render(WIDE, calls);

    await expect.element(screen.getByText("+ €120")).toBeVisible();
    await expect.element(screen.getByText("New")).toBeVisible();
    await expect.element(screen.getByText("Unknown")).toBeVisible();
    await expect.element(screen.getByText("Opened checkout")).toBeVisible();
    await expect.element(screen.getByText("United States")).toBeVisible();
    await expect.element(screen.getByText("€2,480.00")).toBeVisible();
    await expect.element(screen.getByText("Floor lamp")).toBeVisible();
    await expect.element(screen.getByRole("row", { name: /Total/ })).toBeVisible();
    expect(calls.dashboard.at(-1)?.searchParams.get("from")).toBe("2026-11-01");
    expect(calls.dashboard.at(-1)?.searchParams.get("to")).toBe("2026-11-17");
  });

  it("should_query_the_endpoint_again_when_the_brand_changes", async () => {
    const calls: Calls = { dashboard: [] };
    const { screen } = await render(WIDE, calls);
    await expect.element(screen.getByText("+ €120")).toBeVisible();

    await screen.getByRole("button", { name: "Northwind" }).click();

    await expect.poll(() => calls.dashboard.at(-1)?.searchParams.get("brand")).toBe("northwind");
  });

  it("should_badge_the_page_in_the_navigation_and_cap_it", async () => {
    const calls: Calls = { dashboard: [] };
    const { screen } = await render(WIDE, calls);

    await expect
      .element(screen.getByRole("link", { name: /Sales/ }).getByText("99+"))
      .toBeVisible();
  });

  it("should_open_the_daily_data_in_a_dialog_with_pages", async () => {
    const calls: Calls = { dashboard: [] };
    const { screen } = await render(WIDE, calls);
    await expect.element(screen.getByText("+ €120")).toBeVisible();

    await screen.getByRole("button", { name: "View daily data" }).click();

    const dialog = screen.getByRole("dialog", { name: "Daily data" });
    await expect.element(dialog.getByRole("table", { name: "Daily revenue" })).toBeVisible();
  });

  it("should_offer_only_the_pulse_presets_and_query_the_chosen_span", async () => {
    const calls: Calls = { dashboard: [] };
    const { screen } = await render(WIDE, calls);
    await screen.getByRole("link", { name: /Pulse/ }).click();
    await expect.element(screen.getByText("Most asked-about products")).toBeVisible();

    await screen.getByRole("button", { name: /Last 30 days/ }).click();
    await expect.element(screen.getByRole("button", { name: "Last 7 days" })).toBeVisible();
    expect(document.body.textContent).not.toContain("This month");
    await userEvent.click(screen.getByRole("button", { name: "Last 7 days" }));

    await expect.poll(() => calls.dashboard.at(-1)?.searchParams.get("from")).toBe("2026-11-11");
  });

  it("should_pass_axe_and_the_scale_gates_wide_and_on_a_phone", async () => {
    for (const viewport of [WIDE, PHONE]) {
      const calls: Calls = { dashboard: [] };
      const { screen } = await render(viewport, calls);
      await expect.element(screen.getByText("+ €120")).toBeVisible();
      const page = document.querySelector('[data-slot="dashboard"]');

      expect(await axeViolations()).toEqual([]);
      expect(page === null ? [] : scaleFindings(page)).toEqual([]);
      expect(page).not.toBeNull();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport.width);
    }
  });
});
