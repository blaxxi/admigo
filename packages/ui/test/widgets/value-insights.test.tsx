import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Breakdown, Funnel, Leaderboard } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const CHECKOUT = [
  { label: "Opened checkout", value: 1000, previous: 800 },
  { label: "Sent to Stripe", value: 250, previous: 240 },
  { label: "Paid", value: 50, previous: 60, href: "/orders" },
];
const SPLIT = [
  { label: "MoR (Stripe)", value: 30, previous: 20 },
  { label: "Self", value: 10 },
];
const COUNTRIES = [
  { label: "Poland", value: 40, detail: 4000, href: "/orders?country=PL" },
  { label: "Germany", value: 20, detail: 2500, image: "https://example.test/de.png" },
  { label: "France", value: 10, detail: 900 },
];

afterEach(() => cleanup());

async function show(
  node: React.ReactNode,
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  await page.viewport(viewport.width, viewport.height);
  await renderWithProviders(<div style={{ padding: 16, maxInlineSize: 520 }}>{node}</div>);
}

function texts(selector: string): readonly string[] {
  return [...document.querySelectorAll(selector)].map((node) => node.textContent ?? "");
}

describe("Funnel fed by values", () => {
  it("should_show_each_step_with_the_share_of_the_step_before_and_its_change", async () => {
    await show(<Funnel label="Report funnel" steps={CHECKOUT} />);

    await expect.element(page.getByRole("heading", { name: "Report funnel" })).toBeVisible();
    const steps = texts('[data-slot="funnel-step"]');
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain("Opened checkout");
    expect(steps[0]).toContain("1,000");
    expect(steps[0]).toContain("+25.0%");
    expect(steps[1]).toContain("25% of Opened checkout");
    expect(steps[2]).toContain("20% of Sent to Stripe");
    expect(steps[2]).toContain("−16.7%");
    expect(
      document.querySelector('[data-slot="funnel-step"]')?.closest("[data-chart]"),
    ).not.toBeNull();
    await expect
      .element(page.getByRole("link", { name: /Paid/ }))
      .toHaveAttribute("href", "/orders");
  });

  it("should_sum_up_the_overall_conversion_with_its_change_in_points", async () => {
    await show(<Funnel label="Report funnel" steps={CHECKOUT} />);

    const overall = document.querySelector('[data-slot="funnel-overall"]')?.textContent ?? "";
    expect(overall).toContain("Paid of Opened checkout");
    expect(overall).toContain("5.0%");
    expect(overall).toContain("−2.5 pp");
  });

  it("should_show_loading_empty_and_error_states", async () => {
    await show(<Funnel label="Report funnel" steps={undefined} />);
    await expect.element(page.getByText("Loading…")).toBeInTheDocument();
    cleanup();

    await show(<Funnel label="Report funnel" steps={[{ label: "Opened", value: 0 }]} />);
    await expect.element(page.getByText("Nothing to show yet")).toBeVisible();
    cleanup();

    let retried = 0;
    await show(
      <Funnel
        label="Report funnel"
        steps={undefined}
        status="error"
        onRetry={() => (retried += 1)}
      />,
    );
    await page.getByRole("button", { name: "Try again" }).click();
    expect(retried).toBe(1);
  });
});

describe("Breakdown fed by values", () => {
  it("should_show_the_total_each_share_and_a_bar_segment_per_item", async () => {
    await show(<Breakdown label="Seller of record" items={SPLIT} />);

    await expect.element(page.getByText("Seller of record")).toBeVisible();
    expect(document.querySelector('[data-slot="big-number"]')?.textContent).toBe("40");
    expect(document.querySelectorAll('[data-slot="stacked-bar"] > span')).toHaveLength(2);
    const rows = texts('[data-slot="share-row"]');
    expect(rows[0]).toContain("MoR (Stripe)");
    expect(rows[0]).toContain("30");
    expect(rows[0]).toContain("75.0%");
    expect(rows[1]).toContain("25.0%");
  });

  it("should_format_money_items", async () => {
    await show(<Breakdown label="Revenue by product" items={SPLIT} format="money" />);

    await expect.poll(() => texts('[data-slot="share-row"]')[0]).toContain("$30.00");
  });

  it("should_show_loading_and_empty_states", async () => {
    await show(<Breakdown label="Seller" items={undefined} />);
    await expect.poll(() => document.querySelector('[aria-busy="true"]')).not.toBeNull();
    cleanup();

    await show(<Breakdown label="Seller" items={[]} />);
    await expect.element(page.getByText("Nothing to show yet")).toBeVisible();
  });
});

describe("Leaderboard fed by values", () => {
  it("should_rank_items_with_detail_images_links_and_a_relative_bar", async () => {
    await show(
      <Leaderboard
        label="Countries"
        items={COUNTRIES}
        valueLabel="Paid orders"
        detailLabel="Revenue"
        detailFormat="money"
      />,
    );

    await expect.element(page.getByRole("heading", { name: "Countries" })).toBeVisible();
    await expect
      .element(page.getByRole("columnheader", { name: "Paid orders" }))
      .toBeInTheDocument();
    const rows = texts('[data-slot="widget-table"] tbody tr');
    expect(rows[0]).toContain("1");
    expect(rows[0]).toContain("Poland");
    expect(rows[0]).toContain("$4,000.00");
    expect(rows[0]).toContain("40");
    await expect
      .element(page.getByRole("link", { name: "Poland" }))
      .toHaveAttribute("href", "/orders?country=PL");
    expect(document.querySelector('[data-slot="widget-table"] img')).not.toBeNull();
    const bars = [...document.querySelectorAll<HTMLElement>('[data-slot="rank-bar"]')];
    expect(bars.map((bar) => bar.style.inlineSize)).toEqual(["100%", "50%", "25%"]);
  });

  it("should_show_a_description_line_under_the_title", async () => {
    await show(
      <Leaderboard label="Top clients" description="By usage this week" items={COUNTRIES} />,
    );

    const board = page.getByRole("region", { name: "Top clients" });
    await expect.element(board).toHaveAccessibleDescription("By usage this week");
    const heading = page.getByRole("heading", { name: "Top clients" }).element();
    const line = page.getByText("By usage this week").element();
    expect(line.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      heading.getBoundingClientRect().bottom,
    );
  });

  it("should_show_an_item_status_badge_beside_its_name", async () => {
    await show(
      <Leaderboard
        label="Top accounts"
        items={[
          { label: "North Ltd", value: 90, href: "/accounts/1" },
          {
            label: "South Ltd",
            value: 40,
            href: "/accounts/2",
            status: { label: "Suspended", tone: "warning" },
          },
        ]}
      />,
    );

    const rows = [...document.querySelectorAll('[data-slot="widget-table"] tbody tr')];
    const badge = rows[1]?.querySelector('[data-slot="status-tag"]');
    expect(badge?.textContent).toBe("Suspended");
    expect(badge?.getAttribute("data-hue")).toBe("amber");
    expect(rows[0]?.querySelector('[data-slot="status-tag"]')).toBeNull();
    await expect.element(page.getByRole("link", { name: "South Ltd" })).toBeVisible();
    expect(page.getByRole("link", { name: "South Ltd" }).element().textContent).toBe("South Ltd");
  });

  it("should_show_the_empty_state", async () => {
    await show(<Leaderboard label="Countries" items={[]} />);

    await expect.element(page.getByText("Nothing to show yet")).toBeVisible();
  });
});

describe("Value insights layout", () => {
  it("should_fit_a_phone_and_pass_axe_in_light_and_dark", async () => {
    await show(
      <>
        <Funnel label="Report funnel" steps={CHECKOUT} />
        <Breakdown label="Seller of record" items={SPLIT} />
        <Leaderboard label="Countries" items={COUNTRIES} detailFormat="money" />
      </>,
      PHONE,
    );
    await expect.element(page.getByText("Countries")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);

    const light = await axeViolations();
    document.documentElement.classList.add("dark");
    try {
      expect({ light, dark: await axeViolations() }).toEqual({ light: [], dark: [] });
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});
