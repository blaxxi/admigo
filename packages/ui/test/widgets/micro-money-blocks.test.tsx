import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { DataTable, Leaderboard, Metric } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const MICROS = { format: "money", scale: "minor", exponent: 6 } as const;

afterEach(() => cleanup());

async function show(node: React.ReactNode) {
  await page.viewport(1440, 900);
  await renderWithProviders(<div style={{ padding: 16, inlineSize: 480 }}>{node}</div>);
}

function textOf(slot: string): string {
  return document.querySelector(`[data-slot="${slot}"]`)?.textContent ?? "";
}

describe("blocks fed by micro-unit strings", () => {
  it("should_show_a_metric_and_its_change_from_integer_strings", async () => {
    await show(
      <Metric label="Balance" value="125437500" previous="62718750" {...MICROS} delta="percent" />,
    );

    await expect.poll(() => textOf("big-number")).toBe("$125.44");
    expect(textOf("delta")).toBe("+100.0%");
    expect(textOf("meta-line")).toContain("$62.72");
  });

  it("should_show_an_exact_absolute_change_when_the_difference_is_under_a_cent", async () => {
    await show(
      <Metric label="Spent" value="1000002" previous="1000000" {...MICROS} delta="absolute" />,
    );

    await expect.poll(() => textOf("delta")).toBe("+$0.000002");
  });

  it("should_rank_leaderboard_items_by_their_exact_amounts", async () => {
    await show(
      <Leaderboard
        label="Top spenders"
        items={[
          { label: "Acme", value: "1500000" },
          { label: "Globex", value: "4200" },
        ]}
        {...MICROS}
      />,
    );

    await expect.element(page.getByText("$1.50")).toBeVisible();
    await expect.element(page.getByText("$0.0042")).toBeVisible();
  });

  it("should_sort_data_table_money_by_its_exact_value", async () => {
    await show(
      <DataTable
        label="Balances"
        rows={[
          { name: "Debt", balance: "-5000000" },
          { name: "Large", balance: "10000000" },
          { name: "Small", balance: "9000000" },
        ]}
        columns={[
          { key: "name", label: "Name" },
          { key: "balance", label: "Balance", format: "money", scale: "minor", exponent: 6 },
        ]}
        sort={{ key: "balance", dir: "asc" }}
        totals
      />,
    );

    await expect.element(page.getByText("−$5.00")).toBeVisible();
    const names = [...document.querySelectorAll("tbody tr td:first-child")].map(
      (cell) => cell.textContent,
    );
    expect(names).toEqual(["Debt", "Small", "Large"]);
    await expect.element(page.getByText("$14.00")).toBeVisible();
  });
});
