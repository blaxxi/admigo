import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { DataTable } from "../../src";
import type { DataTableColumn } from "../../src";
import { createTestAdmin, customer } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { DESKTOP } from "../shell";
import "../../src/app/styles/styles.css";

interface Coverage {
  readonly metric: string;
  readonly platform: string;
  readonly share: number;
  readonly part: number;
  readonly whole: number;
  readonly sold: number | null;
  readonly delta: number;
  readonly chosen: boolean;
}

const ROWS: readonly Coverage[] = [
  {
    metric: "Photos",
    platform: "Canopy",
    share: 0.92,
    part: 412,
    whole: 448,
    sold: 12,
    delta: 0.01,
    chosen: false,
  },
  {
    metric: "Photos",
    platform: "Iris",
    share: 0.71,
    part: 320,
    whole: 451,
    sold: null,
    delta: 0.03,
    chosen: true,
  },
  {
    metric: "Final price",
    platform: "Canopy",
    share: 0.31,
    part: 139,
    whole: 448,
    sold: 4,
    delta: 0.08,
    chosen: false,
  },
];

const COLUMNS: readonly DataTableColumn<Coverage>[] = [
  { key: "metric", label: "Metric", group: true },
  { key: "platform", label: "Platform" },
  {
    key: "share",
    label: "Share",
    format: "share",
    tones: { warning: 0.85, danger: 0.5, below: true },
    secondary: (row) => `${String(row.part)} / ${String(row.whole)}`,
  },
  { key: "sold", label: "Sold", format: "number" },
  { key: "delta", label: "Δ price", format: "percent", tones: { warning: 0.02, danger: 0.05 } },
];

afterEach(() => cleanup());

function cells(column: number): readonly HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("tbody tr")].map(
    (row) => row.querySelectorAll<HTMLElement>("td")[column] ?? row,
  );
}

async function show() {
  await renderWithProviders(
    <DataTable
      label="Coverage"
      rows={ROWS}
      columns={COLUMNS}
      rowTone={(row) => (row.chosen ? "highlight" : undefined)}
    />,
  );
  await expect.element(page.getByRole("table", { name: "Coverage" })).toBeVisible();
}

describe("DataTable cells for reports", () => {
  it("should_draw_a_share_as_a_bar_with_threshold_tones_and_a_part_of_whole_line", async () => {
    await show();

    const meters = [...document.querySelectorAll<HTMLElement>('[data-slot="meter"]')];
    expect(meters).toHaveLength(3);
    expect(cells(2).map((cell) => cell.dataset.cellStatus)).toEqual([
      undefined,
      "warning",
      "danger",
    ]);
    expect(cells(2)[0]?.textContent).toContain("412 / 448");
  });

  it("should_mark_an_accent_row_with_a_bar_at_its_start", async () => {
    await renderWithProviders(
      <DataTable
        label="Revisions"
        rows={ROWS}
        columns={COLUMNS}
        rowTone={(row) => (row.chosen ? "accent" : undefined)}
      />,
    );
    await expect.element(page.getByRole("table", { name: "Revisions" })).toBeVisible();

    const firsts = cells(0);
    expect(getComputedStyle(firsts[1] ?? document.body).boxShadow).toMatch(/inset/);
    expect(getComputedStyle(firsts[0] ?? document.body).boxShadow).toBe("none");
  });

  it("should_show_a_dash_for_a_missing_value", async () => {
    await show();

    expect(cells(3)[1]?.textContent).toBe("—");
  });

  it("should_tone_values_past_their_thresholds", async () => {
    await show();

    expect(cells(4).map((cell) => cell.dataset.cellStatus)).toEqual([
      undefined,
      "warning",
      "danger",
    ]);
  });

  it("should_show_a_share_change_its_previous_percent_and_the_part_of_whole_line", async () => {
    const before = [0.817, 0.7, 0.3];
    await renderWithProviders(
      <DataTable
        label="Coverage"
        rows={ROWS.map((row, index) => ({ ...row, before: before[index] ?? 0 }))}
        columns={[
          { key: "platform", label: "Platform" },
          {
            key: "share",
            label: "Share",
            format: "share",
            previous: "before",
            delta: "points",
            secondary: (row) => `${String(row.part)} / ${String(row.whole)}`,
          },
        ]}
      />,
    );
    await expect.element(page.getByRole("table", { name: "Coverage" })).toBeVisible();

    const share = cells(1)[0];
    expect(share?.querySelector("[data-slot=delta]")).not.toBeNull();
    expect(share?.textContent).toContain("vs 81.7%");
    expect(share?.textContent).toContain("412 / 448");
  });

  it("should_draw_a_count_with_a_bar_sized_to_the_largest_in_its_column", async () => {
    await renderWithProviders(
      <DataTable
        label="Coverage"
        rows={ROWS}
        columns={[
          { key: "platform", label: "Platform" },
          { key: "whole", label: "Parcels", format: "number", bar: true },
        ]}
      />,
    );
    await expect.element(page.getByRole("table", { name: "Coverage" })).toBeVisible();

    const meters = cells(1).map((cell) => cell.querySelector<HTMLElement>("[role=meter]"));
    expect(cells(1).map((cell) => cell.textContent)).toEqual(["448", "451", "448"]);
    expect(meters.map((meter) => Number(meter?.getAttribute("aria-valuenow")))).toEqual([
      448, 451, 448,
    ]);
    expect(meters.map((meter) => Number(meter?.getAttribute("aria-valuemax")))).toEqual([
      451, 451, 451,
    ]);
    expect(meters[1]?.firstElementChild?.getAttribute("style")).toContain("100%");
  });

  it("should_mark_a_row_tone_and_group_repeated_values", async () => {
    await show();

    const rows = [...document.querySelectorAll<HTMLElement>("tbody tr")];
    expect(rows.map((row) => row.dataset.rowStatus)).toEqual([undefined, "highlight", undefined]);
    expect(cells(0).map((cell) => cell.textContent)).toEqual(["Photos", "", "Final price"]);
    expect(cells(0)[1]?.dataset.cellStatus).toBe("continued");
  });

  it("should_join_a_grouped_value_with_the_rows_that_repeat_it", async () => {
    await show();

    const [first, repeat] = cells(0);
    expect(getComputedStyle(first ?? document.body).borderBottomColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(repeat ?? document.body).borderBottomColor).not.toBe(
      "rgba(0, 0, 0, 0)",
    );
  });

  it("should_mark_toned_and_grouped_cells_by_color_only", async () => {
    await show();

    const marked = document.querySelectorAll<HTMLElement>("td[data-cell-status]");
    expect(marked.length).toBeGreaterThan(0);
    expect([...marked].map((cell) => getComputedStyle(cell, "::after").content)).toEqual(
      [...marked].map(() => "none"),
    );
  });
});

interface Pending {
  readonly id: number;
  readonly kind: string;
  readonly state: string;
  readonly product_id: number;
  readonly asked_at: string;
}

const PENDING: readonly Pending[] = [
  {
    id: 1,
    kind: "support_assistant",
    state: "needs_review",
    product_id: 4,
    asked_at: "2026-11-22T09:00:00Z",
  },
];

describe("DataTable status, time and record cells", () => {
  it("should_show_a_status_with_its_label_and_tone", async () => {
    await renderWithProviders(
      <DataTable
        label="Inbox"
        rows={PENDING}
        columns={[
          {
            key: "state",
            label: "State",
            format: "status",
            statuses: { needs_review: { label: "Needs review", tone: "warning" } },
          },
          { key: "kind", label: "Kind", format: "status" },
        ]}
      />,
    );

    const state = page.getByText("Needs review").element();
    expect(state.closest("[data-hue]")?.getAttribute("data-hue")).toBe("amber");
    await expect.element(page.getByText("Support assistant")).toBeVisible();
  });

  it("should_show_a_relative_time_with_the_full_time_on_hover", async () => {
    await renderWithProviders(
      <DataTable
        label="Inbox"
        rows={PENDING}
        columns={[{ key: "asked_at", label: "Asked", format: "relative" }]}
      />,
    );

    const cell = page.getByRole("cell").first();
    await expect.element(cell).toBeVisible();
    expect(cell.element().textContent).not.toMatch(/2026/u);
    await userEvent.hover(cell.element().querySelector("[data-slot=hint]") ?? cell.element());
    await expect.element(page.getByText(/2026/u)).toBeVisible();
  });

  it("should_count_whole_days_when_a_relative_column_is_strict", async () => {
    const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    await renderWithProviders(
      <DataTable
        label="Inbox"
        rows={[{ id: 1, asked_at: week }]}
        columns={[{ key: "asked_at", label: "Asked", format: "relative", relativeStyle: "strict" }]}
      />,
    );

    await expect.element(page.getByText("7 days ago")).toBeVisible();
  });

  it("should_count_whole_days_without_ago_when_a_relative_column_drops_the_suffix", async () => {
    const days = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    await renderWithProviders(
      <DataTable
        label="Inbox"
        rows={[{ id: 1, asked_at: days }]}
        columns={[{ key: "asked_at", label: "Asked", format: "relative", relativeSuffix: false }]}
      />,
    );

    await expect.element(page.getByText("6 days", { exact: true })).toBeVisible();
  });

  it("should_hide_a_column_below_its_breakpoint", async () => {
    await page.viewport(390, 800);
    await renderWithProviders(
      <DataTable
        label="Inbox"
        rows={PENDING}
        columns={[
          { key: "kind", label: "Kind" },
          { key: "state", label: "State", hideBelow: "sm" },
        ]}
      />,
    );

    await expect.element(page.getByRole("columnheader", { name: "Kind" })).toBeVisible();
    expect(page.getByRole("columnheader", { name: "State" }).query()).toBeNull();
    expect(page.getByRole("cell", { name: "needs_review" }).query()).toBeNull();
    await page.viewport(DESKTOP.width, DESKTOP.height);
    await expect.element(page.getByRole("columnheader", { name: "State" })).toBeVisible();
  });

  it("should_keep_column_headers_for_screen_readers_only_when_asked", async () => {
    await renderWithProviders(
      <DataTable
        label="Inbox"
        columnHeaders={false}
        rows={PENDING}
        columns={[{ key: "kind", label: "Kind" }]}
      />,
    );

    await expect.element(page.getByText("support_assistant")).toBeVisible();
    const header = page.getByRole("columnheader", { name: "Kind" }).element().closest("thead");
    expect(header?.getBoundingClientRect().height).toBeLessThanOrEqual(1);
  });

  it("should_show_a_record_by_its_name_from_its_id", async () => {
    const admin = createTestAdmin([
      lumen.record("customers", () => customer(4)),
      lumen.list("customers", [customer(4)]),
    ]);
    await renderWithProviders(
      <DataTable
        label="Top buyers"
        rows={PENDING}
        columns={[
          { key: "product_id", label: "Customer", format: "record", resource: "customers" },
        ]}
      />,
      { admin },
    );

    await expect.element(page.getByText("Customer 4")).toBeVisible();
  });

  it("should_show_an_embedded_record_by_its_name_without_loading_it", async () => {
    await renderWithProviders(
      <DataTable
        label="Top buyers"
        rows={[{ id: 1, buyer: customer(4, { name: "Ada Park" }) }]}
        columns={[{ key: "buyer", label: "Customer", format: "record", resource: "customers" }]}
      />,
    );

    await expect.element(page.getByText("Ada Park")).toBeVisible();
  });

  it("should_render_a_column_as_a_resource_field", async () => {
    await renderWithProviders(
      <DataTable
        label="Orders"
        rows={[{ id: 1, status: "paid" }]}
        columns={[{ key: "status", label: "Status", resource: "orders", field: "status" }]}
      />,
    );

    await expect.element(page.getByText("Paid")).toBeVisible();
  });

  it("should_draw_a_compact_grid_with_cell_borders", async () => {
    await renderWithProviders(
      <DataTable
        label="Candidates"
        density="compact"
        borders="cells"
        rows={PENDING}
        columns={[
          { key: "kind", label: "Kind" },
          { key: "state", label: "State" },
        ]}
      />,
    );

    const cell = page.getByText("support_assistant").element().closest("td");
    expect(cell && getComputedStyle(cell).borderInlineEndWidth).toBe("1px");
    expect(cell?.getBoundingClientRect().height ?? 0).toBeLessThan(36);
  });
});
