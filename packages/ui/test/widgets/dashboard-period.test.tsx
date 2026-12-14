import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ComponentType } from "react";
import { Dashboard, DashboardRow, Funnel, Metric, usePeriod } from "../../src";
import type { PeriodPreset } from "../../src";
import type { ConfigOverrides } from "@admigo/core";
import { createTestAdmin, customer, hourlyAggregates, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { fixClock, freeClock } from "../clock";
import "../../src/app/styles/styles.css";

const NOW = new Date("2026-10-17T12:00:00Z");
const WARSAW = "Europe/Warsaw";
const WIDE = { width: 1440, height: 1200 } as const;
const PHONE = { width: 390, height: 1200 } as const;
const MONTH_START = "2026-09-30T22:00:00.000Z";
const SHORT_PRESETS: readonly PeriodPreset[] = ["7d", "30d", "90d"];

const requests: URL[] = [];

function aggregates() {
  return http.get(`${LUMEN_BASE_URL}/:resource/aggregate`, ({ request }) => {
    const url = new URL(request.url);
    requests.push(url);
    const grouped = url.searchParams.get("groupBy");
    if (grouped === "status") return HttpResponse.json({ data: [{ key: "paid", value: 3 }] });
    if (grouped === null) return HttpResponse.json({ data: [{ key: null, value: 7 }] });
    return HttpResponse.json({ data: [{ key: "2026-10-16", value: 2 }] });
  });
}

const BOUNDED = {
  resources: {
    orders: {
      fields: {
        placed_on: {
          filterOps: ["eq" as const, "gte" as const, "lt" as const],
          filterParams: { gte: "filter[placed_on][gte]", lt: "filter[placed_on][lt]" },
        },
      },
    },
  },
};

function admin(overrides: ConfigOverrides = BOUNDED) {
  return createTestAdmin(
    [
      aggregates(),
      lumen.list("orders", [order(1, { status: "paid", customer: customer(1) })]),
      lumen.list("customers", [customer(1)]),
      lumen.list("products", []),
      lumen.list("categories", []),
    ],
    overrides,
  );
}

function PeriodProbe() {
  const period = usePeriod();
  return (
    <output data-testid="probe">
      {[period.preset, period.from, period.to, period.start, period.end, period.timeZone].join("|")}
      {` ${period.label} ${period.compareLabel ?? "-"}`}
    </output>
  );
}

function Pulse() {
  return (
    <Dashboard title="Pulse" presets={SHORT_PRESETS} period="30d">
      <DashboardRow title="Questions" columns={2}>
        <Metric resource="orders" label="Orders" />
        <PeriodProbe />
      </DashboardRow>
      <DashboardRow title="Totals" columns={2}>
        <Metric resource="orders" metric="sum:total" label="Volume" />
      </DashboardRow>
    </Dashboard>
  );
}

function Sales() {
  return (
    <Dashboard title="Sales" period="month">
      <DashboardRow title="Overview" columns={3} period>
        <Metric resource="orders" time="placed_on" label="Orders" />
        <Funnel resource="orders" field="status" time="placed_on" label="Flow" />
        <PeriodProbe />
      </DashboardRow>
    </Dashboard>
  );
}

function Timed() {
  return (
    <Dashboard title="Timed" period="month">
      <DashboardRow title="Overview" columns={2} period>
        <Metric resource="orders" time="placed_on" label="Placed" />
      </DashboardRow>
    </Dashboard>
  );
}

function Quiet() {
  return (
    <Dashboard title="Quiet">
      <DashboardRow title="Nothing timed">
        <p>Static</p>
      </DashboardRow>
    </Dashboard>
  );
}

async function open(
  home: ComponentType,
  path = "/",
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  const shell = await renderShell(path, {
    admin: admin(),
    viewport,
    home,
    format: { timeZone: WARSAW },
  });
  await expect.element(shell.screen.getByRole("heading", { level: 1 })).toBeVisible();
  return shell;
}

function controls(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="period-control"]')];
}

beforeEach(() => {
  requests.length = 0;
  fixClock(NOW);
});
afterEach(() => freeClock());

describe("dashboard period", () => {
  it("should_place_one_control_in_the_page_header_when_no_row_asks_for_it", async () => {
    const { screen } = await open(Pulse);

    await expect.poll(() => controls().length).toBe(1);
    const header = screen
      .getByRole("heading", { level: 1, name: "Pulse" })
      .element()
      .closest("header");
    expect(header?.contains(controls()[0] ?? null)).toBe(true);
  });

  it("should_leave_the_control_out_when_nothing_on_the_page_follows_the_period", async () => {
    const { screen } = await open(Quiet);
    await expect.element(screen.getByText("Static")).toBeVisible();

    expect(controls()).toHaveLength(0);
  });

  it("should_keep_the_control_on_the_row_that_asks_for_it", async () => {
    const { screen } = await open(Sales);

    await expect.poll(() => controls().length).toBe(1);
    const row = screen.getByRole("heading", { name: "Overview" }).element().closest("header");
    expect(row?.contains(controls()[0] ?? null)).toBe(true);
  });

  it("should_offer_only_the_presets_the_dashboard_allows", async () => {
    const { screen } = await open(Pulse);

    await screen.getByRole("button", { name: /^Period:/u }).click();

    const offered = [
      ...document.querySelectorAll('[data-slot="period-presets"] [aria-pressed]'),
    ].map((item) => item.textContent);
    expect(offered).toEqual(["Last 7 days", "Last 30 days", "Last 90 days"]);
    expect(document.querySelector('[data-slot="period-presets"]')?.textContent).not.toContain(
      "Custom",
    );
  });

  it("should_give_custom_blocks_the_period_in_the_business_time_zone", async () => {
    const { screen } = await open(Sales);

    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toMatch(
        new RegExp(
          `^month\\|2026-10-01\\|2026-10-17\\|${MONTH_START}\\|2026-10-17T12:00:\\S+\\|${WARSAW} Oct 1 – 17, 2026 vs Sep 1 – 17, 2026$`,
          "u",
        ),
      );
  });

  it("should_build_daily_series_from_hours_in_the_business_time_zone", async () => {
    const { admin: hourly, buckets } = hourlyAggregates(
      admin({
        resources: {
          orders: {
            fields: {
              placed_on: {
                type: "datetime" as const,
                filterOps: ["gte" as const, "lt" as const],
                filterParams: { gte: "filter[placed_on][gte]", lt: "filter[placed_on][lt]" },
              },
            },
          },
        },
      }),
    );
    await renderShell("/", {
      admin: hourly,
      viewport: WIDE,
      home: Timed,
      format: { timeZone: WARSAW },
    });

    await expect.poll(buckets).toContain("hour");
    expect(buckets()).not.toContain("day");
  });

  it("should_show_the_range_and_its_comparison_beside_the_control", async () => {
    await open(Sales);

    await expect
      .poll(() => document.querySelector('[data-slot="period-range"]')?.textContent)
      .toBe("Oct 1 – 17, 2026 · vs Sep 1 – 17, 2026");
  });

  it("should_switch_to_a_calendar_preset_and_a_comparison_with_last_year", async () => {
    const { screen, router } = await open(Sales);
    const control = screen.getByRole("button", { name: /^Period:/u });

    await control.click();
    await screen.getByRole("button", { name: "Last month" }).click();
    await screen.getByRole("button", { name: "Last year" }).click();

    await expect.element(control).toHaveTextContent("Last month · vs last year");
    expect(router.state.location.search).toMatchObject({ period: "last_month", compare: "year" });
    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toMatch(/^last_month\|2026-09-01\|2026-09-30.* vs Sep 1 – 30, 2025$/u);
  });

  it("should_hide_the_comparison_for_all_time", async () => {
    const { screen } = await open(Sales);
    const control = screen.getByRole("button", { name: /^Period:/u });

    await control.click();
    await screen.getByRole("button", { name: "All time" }).click();

    await expect.element(control).toHaveTextContent("All time");
    expect(document.querySelector('[data-slot="period-compare"]')).toBeNull();
    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toMatch(/All time -$/u);
  });

  it("should_open_an_old_link_with_its_preset_and_comparison_turned_off", async () => {
    const { screen } = await open(Sales, "/?period=90d&compare=0");

    await expect
      .element(screen.getByRole("button", { name: /^Period:/u }))
      .toHaveTextContent("Last 90 days");
  });

  it("should_ask_the_backend_for_the_period_bounded_in_the_business_zone", async () => {
    await open(Sales);

    await expect.poll(() => requests.length).toBeGreaterThanOrEqual(4);
    const totals = requests.filter((url) => url.searchParams.get("groupBy") === null);
    expect(totals.map((url) => decodeURIComponent(url.search))).toEqual(
      expect.arrayContaining([
        expect.stringContaining("[gte]=2026-10-01"),
        expect.stringContaining("[gte]=2026-09-01"),
      ]),
    );
    const funnel = requests.find((url) => url.searchParams.get("groupBy") === "status");
    expect(decodeURIComponent(funnel?.search ?? "")).toContain("[gte]=2026-10-01");
  });

  it("should_keep_the_header_one_line_and_move_the_range_into_the_popover_on_a_phone", async () => {
    const { screen } = await open(Sales, "/", PHONE);

    const range = document.querySelector<HTMLElement>('[data-slot="period-range"]');
    expect(range === null || getComputedStyle(range).display === "none").toBe(true);
    await screen.getByRole("button", { name: /^Period:/u }).click();
    await expect
      .element(screen.getByText("Oct 1 – 17, 2026 · vs Sep 1 – 17, 2026").last())
      .toBeVisible();
  });
});

const PERIOD_STORE = "admigo:period:/";

function Remembered() {
  return (
    <Dashboard title="Pulse" period="today" remember>
      <DashboardRow title="Questions" period>
        <PeriodProbe />
      </DashboardRow>
    </Dashboard>
  );
}

describe("remembering the dashboard period", () => {
  afterEach(() => localStorage.removeItem(PERIOD_STORE));

  it("should_open_on_the_last_period_picked_when_the_address_names_none", async () => {
    const { screen, router } = await open(Remembered);
    await screen.getByRole("button", { name: /^Period:/u }).click();
    await screen.getByRole("button", { name: "Last 7 days" }).click();
    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toContain("7d|2026-10-11");

    await router.navigate({ to: "/products" });
    await router.navigate({ to: "/" });

    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toContain("7d|2026-10-11");
    expect(router.state.location.searchStr).toContain("period=7d");
  });

  it("should_follow_the_address_over_the_remembered_period", async () => {
    localStorage.setItem(PERIOD_STORE, "period=7d");
    const { screen } = await open(Remembered, "/?period=30d");

    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toContain("30d|2026-09-18");
  });

  it("should_start_on_the_default_when_nothing_was_picked", async () => {
    const { screen } = await open(Remembered);

    await expect
      .poll(() => screen.getByTestId("probe").element().textContent)
      .toContain("today|2026-10-17");
  });
});

function Trends() {
  return (
    <Dashboard title="Trends" presets={SHORT_PRESETS} period="30d" compare="none" intervals={false}>
      <DashboardRow title="Snapshots" columns={2}>
        <PeriodProbe />
      </DashboardRow>
    </Dashboard>
  );
}

describe("Dashboard period for custom data", () => {
  it("should_offer_only_the_period_when_the_page_reads_neither_interval_nor_comparison", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: Trends,
      format: { timeZone: WARSAW },
    });
    const control = screen.getByRole("button", { name: /^Period:/u });
    await expect.element(control).toHaveTextContent("Last 30 days");

    await control.click();

    await expect.element(screen.getByRole("button", { name: "Last 90 days" })).toBeVisible();
    expect(document.querySelector('[data-slot="period-compare"]')).toBeNull();
    expect(screen.getByText("Interval").query()).toBeNull();
    expect(control.element().textContent).not.toContain("vs");
  });

  it("should_start_the_custom_range_calendar_on_the_configured_first_weekday", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: Sales,
      format: { timeZone: WARSAW, locale: "fr-FR" },
    });

    await screen.getByRole("button", { name: /^Period:/u }).click();
    await screen.getByRole("button", { name: "Custom range" }).click();

    await expect
      .poll(() => document.querySelector(".rdp-weekday")?.getAttribute("aria-label"))
      .toBe("Monday");
  });

  it("should_write_the_period_range_in_the_app_fixed_date_format", async () => {
    const { screen } = await renderShell("/", {
      admin: admin(),
      viewport: WIDE,
      home: Trends,
      format: { timeZone: WARSAW, locale: "fr-FR", date: "dd.MM.yyyy" },
    });

    await screen.getByRole("button", { name: /^Period:/u }).click();

    await expect
      .element(document.querySelector<HTMLElement>('[data-slot="period-summary"]'))
      .toHaveTextContent("18.09.2026 – 17.10.2026");
  });
});

function Fixed({ compare }: { readonly compare: readonly ("previous" | "year" | "none")[] }) {
  return (
    <Dashboard title="Pulse" presets={SHORT_PRESETS} period="30d" compare={compare}>
      <DashboardRow title="Snapshots" columns={2}>
        <PeriodProbe />
      </DashboardRow>
    </Dashboard>
  );
}

describe("comparisons a page can honor", () => {
  it("should_offer_only_the_listed_comparisons", async () => {
    const { screen } = await open(() => <Fixed compare={["previous", "none"]} />);

    await screen.getByRole("button", { name: /^Period:/u }).click();

    const setting = document.querySelector<HTMLElement>('[data-slot="period-compare"]');
    await expect.element(setting).toBeVisible();
    expect(
      [...(setting?.querySelectorAll("button") ?? [])].map((button) => button.textContent),
    ).toHaveLength(2);
  });

  it("should_keep_one_comparison_without_offering_a_choice", async () => {
    const { screen } = await open(() => <Fixed compare={["previous"]} />);
    const control = screen.getByRole("button", { name: /^Period:/u });

    await expect.poll(() => controls()[0]?.textContent).toContain("vs previous");
    await control.click();

    await expect.element(screen.getByRole("button", { name: "Last 90 days" })).toBeVisible();
    expect(document.querySelector('[data-slot="period-compare"]')).toBeNull();
    expect(screen.getByTestId("probe").element().textContent).not.toMatch(/ -$/u);
  });
});

function Segmented() {
  return (
    <Dashboard
      title="Pulse"
      presets={SHORT_PRESETS}
      period="30d"
      intervals={false}
      periodControl="segmented"
      rangeCaption={({ current, previous }) =>
        `${current} compared with ${previous ?? "nothing"} · today is partial`
      }
    >
      <DashboardRow title="Questions" columns={2}>
        <Metric resource="orders" label="Orders" />
        <PeriodProbe />
      </DashboardRow>
    </Dashboard>
  );
}

describe("segmented period control", () => {
  it("should_offer_the_presets_as_segments_with_full_names_as_titles", async () => {
    const { screen } = await open(Segmented);

    const group = screen.getByRole("group", { name: "Period" });
    await expect.element(group).toBeVisible();
    const week = group.getByRole("button", { name: "7d" });
    await expect.element(week).toHaveAttribute("title", "Last 7 days");
    await week.click();

    await expect.poll(() => screen.getByTestId("probe").element().textContent).toMatch(/^7d\|/u);
    expect(controls().length).toBe(0);
  });

  it("should_word_the_range_caption_with_the_page_copy", async () => {
    const { screen } = await open(Segmented);

    await expect
      .element(screen.getByText(/compared with .* · today is partial/u))
      .toBeInTheDocument();
  });
});
