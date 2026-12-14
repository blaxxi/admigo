import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Queues } from "../../src";
import type { QueuesProps } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

const KINDS = {
  overdue: {
    tone: "critical",
    title: "{customer} is overdue",
    detail: "Balance {balance|money}. Orders are on hold.",
    href: "/customers/{customerId}?tab=balance",
    sort: { field: "balance", dir: "asc" },
  },
  outage: {
    tone: "critical",
    title: "Service errors",
    detail: "{share|percent} of {requests|number} requests failed.",
  },
  slow: {
    tone: "warning",
    title: "Slow responses",
    detail: "Most requests took under {p95|duration}.",
  },
  waiting: {
    tone: "warning",
    title: (item: Readonly<Record<string, unknown>>) =>
      item["count"] === 1 ? "1 request waiting" : `${String(item["count"])} requests waiting`,
    detail: "The oldest waits since {oldestAt|date}.",
    href: "/requests",
  },
} as const satisfies NonNullable<QueuesProps["kinds"]>;

const MICROS = { currency: "USD", scale: "minor", exponent: 6 } as const;

async function show(props: Partial<QueuesProps>) {
  await page.viewport(1440, 900);
  await renderWithProviders(
    <div style={{ padding: 16, inlineSize: 560 }}>
      <Queues label="Needs attention" kinds={KINDS} items={[]} {...MICROS} {...props} />
    </div>,
  );
}

function rows(): string[] {
  return [...document.querySelectorAll('[data-slot="item-list-title"]')].map(
    (node) => node.textContent ?? "",
  );
}

describe("value-fed queues", () => {
  it("should_order_alerts_by_kind_then_by_the_exact_amount", async () => {
    await show({
      items: [
        { kind: "waiting", count: 3, oldestAt: "2026-11-02T10:00:00Z" },
        { kind: "overdue", customer: "Small", customerId: "c1", balance: "-9007199254740993" },
        { kind: "slow", p95: 2400 },
        { kind: "overdue", customer: "Large", customerId: "c2", balance: "-9007199254740995" },
        { kind: "outage", share: 0.042, requests: 1200 },
      ],
    });

    await expect
      .poll(rows)
      .toEqual([
        "Critical: Large is overdue",
        "Critical: Small is overdue",
        "Critical: Service errors",
        "Warning: Slow responses",
        "Warning: 3 requests waiting",
      ]);
  });

  it("should_fill_details_with_money_percent_number_and_duration_formats", async () => {
    await show({
      items: [
        { kind: "overdue", customer: "Acme", customerId: "c1", balance: "-12500000" },
        { kind: "outage", share: 0.042, requests: 1200 },
        { kind: "slow", p95: 2400 },
      ],
    });

    await expect.element(page.getByText("Balance −$12.50. Orders are on hold.")).toBeVisible();
    await expect.element(page.getByText("4.2% of 1,200 requests failed.")).toBeVisible();
    await expect.element(page.getByText("Most requests took under 2.4 s.")).toBeVisible();
  });

  it("should_link_the_kinds_that_name_a_target_and_count_them_in_the_header", async () => {
    await show({
      items: [
        { kind: "overdue", customer: "Acme", customerId: "c 1", balance: "-1" },
        { kind: "slow", p95: 400 },
        { kind: "retired", note: "unknown to this build" },
      ],
    });

    await expect
      .element(page.getByRole("link", { name: "Critical: Acme is overdue" }))
      .toHaveAttribute("href", "/customers/c%201?tab=balance");
    expect(page.getByRole("link", { name: /Slow responses/u }).query()).toBeNull();
    expect(document.querySelector('[data-slot="queues-count"]')?.textContent).toBe("2");
  });

  it("should_say_all_clear_when_nothing_needs_attention", async () => {
    await show({ items: [], empty: { title: "All clear", description: "No debts right now." } });

    await expect.element(page.getByText("All clear")).toBeVisible();
    await expect.element(page.getByText("No debts right now.")).toBeVisible();
    expect(document.querySelector('[data-slot="queues-count"]')).toBeNull();
  });

  it("should_list_overflow_lines_linked_or_not", async () => {
    await show({
      items: [{ kind: "slow", p95: 400 }],
      overflow: {
        counts: { overdue: 4, waiting: 0, spikes: 2 },
        lines: {
          overdue: { text: "+{count} more customers overdue", href: "/customers" },
          waiting: { text: "+{count} more requests" },
          spikes: { text: "+{count} more spikes" },
        },
      },
    });

    await expect
      .element(page.getByRole("link", { name: "+4 more customers overdue" }))
      .toHaveAttribute("href", "/customers");
    await expect.element(page.getByText("+2 more spikes")).toBeVisible();
    expect(page.getByRole("link", { name: "+2 more spikes" }).query()).toBeNull();
    expect(page.getByText("+0 more requests").query()).toBeNull();
  });

  it("should_show_loading_rows_while_the_items_are_undefined", async () => {
    await show({ items: undefined });

    await expect
      .element(page.getByRole("list", { name: "Needs attention" }))
      .toHaveAttribute("aria-busy", "true");
  });
});
