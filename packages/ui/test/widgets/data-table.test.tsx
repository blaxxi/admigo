import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow, DataTable, Metric } from "../../src";
import type { DataTableColumn } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

interface Brand {
  readonly brand: string;
  readonly site: string;
  readonly orders: number;
  readonly ordersBefore: number;
  readonly revenue: number;
  readonly conversion: number;
  readonly change: number;
  readonly since: string;
}

const BRANDS: readonly Brand[] = [
  {
    brand: "Cedar",
    site: "/orders?brand=cedar",
    orders: 30,
    ordersBefore: 20,
    revenue: 1500,
    conversion: 0.12,
    change: 0.25,
    since: "2026-10-01",
  },
  {
    brand: "Acorn",
    site: "/orders?brand=acorn",
    orders: 10,
    ordersBefore: 12,
    revenue: 400,
    conversion: 0.05,
    change: -0.1,
    since: "2026-09-15",
  },
];

const COLUMNS: readonly DataTableColumn<Brand>[] = [
  { key: "brand", label: "Brand", format: "link", href: (row) => row.site },
  { key: "orders", label: "Paid orders", format: "number", previous: "ordersBefore" },
  { key: "revenue", label: "Revenue", format: "money" },
  { key: "conversion", label: "Conv.", format: "percent", total: false },
  { key: "change", label: "Change", format: "delta", total: false },
  { key: "since", label: "Since", format: "date", total: false },
];

afterEach(() => cleanup());

async function show(
  node: React.ReactNode,
  viewport: { readonly width: number; readonly height: number } = WIDE,
) {
  await page.viewport(viewport.width, viewport.height);
  await renderWithProviders(<div style={{ padding: 16, maxInlineSize: 900 }}>{node}</div>);
}

function bodyRows(): readonly string[][] {
  return [...document.querySelectorAll('[data-slot="data-table"] tbody tr')].map((row) =>
    [...row.querySelectorAll("td")].map((cell) => cell.textContent ?? ""),
  );
}

function totals(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="data-table"] tfoot td')].map(
    (cell) => cell.textContent ?? "",
  );
}

describe("DataTable", () => {
  it("should_render_each_cell_in_its_format", async () => {
    await show(<DataTable label="Sales by brand" rows={BRANDS} columns={COLUMNS} />);

    await expect.element(page.getByRole("heading", { name: "Sales by brand" })).toBeVisible();
    await expect.element(page.getByRole("table", { name: "Sales by brand" })).toBeVisible();
    const [cedar] = bodyRows();
    expect(cedar?.[0]).toBe("Cedar");
    expect(cedar?.[1]).toContain("30");
    expect(cedar?.[1]).toContain("+50.0%");
    expect(cedar?.[1]).toContain("vs 20");
    expect(cedar?.[2]).toBe("$1,500.00");
    expect(cedar?.[3]).toBe("12.0%");
    expect(cedar?.[4]).toBe("+25.0%");
    expect(cedar?.[5]).toBe("Oct 1, 2026");
    await expect
      .element(page.getByRole("link", { name: "Cedar" }))
      .toHaveAttribute("href", "/orders?brand=cedar");
  });

  it("should_align_numbers_to_the_end", async () => {
    await show(<DataTable label="Sales by brand" rows={BRANDS} columns={COLUMNS} />);
    await expect.poll(() => bodyRows().length).toBe(2);

    const cells = [
      ...document.querySelectorAll<HTMLElement>('[data-slot="data-table"] tbody tr:first-child td'),
    ];
    expect(getComputedStyle(cells[0] ?? document.body).textAlign).toMatch(/start|left/);
    expect(getComputedStyle(cells[2] ?? document.body).textAlign).toMatch(/end|right/);
  });

  it("should_line_the_first_column_text_up_with_the_table_heading", async () => {
    await show(<DataTable label="Sales by brand" rows={BRANDS} columns={COLUMNS} />);
    await expect.poll(() => bodyRows().length).toBe(2);
    const heading = page.getByRole("heading", { name: "Sales by brand" }).element();

    const first = page.getByRole("link", { name: "Cedar" }).element();

    expect(first.getBoundingClientRect().left).toBe(heading.getBoundingClientRect().left);
  });

  it("should_add_a_totals_row_only_for_two_rows_or_more", async () => {
    await show(<DataTable label="Sales by brand" rows={BRANDS} columns={COLUMNS} totals />);

    await expect.poll(() => totals()[0]).toBe("Total");
    expect(totals()[1]).toContain("40");
    expect(totals()[1]).toContain("+25.0%");
    expect(totals()[2]).toBe("$1,900.00");
    expect(totals()[3]).toBe("");
    cleanup();

    await show(
      <DataTable label="Sales by brand" rows={BRANDS.slice(0, 1)} columns={COLUMNS} totals />,
    );
    await expect.poll(() => bodyRows().length).toBe(1);
    expect(document.querySelector('[data-slot="data-table"] tfoot')).toBeNull();
  });

  it("should_sort_by_a_column_header", async () => {
    await show(<DataTable label="Sales by brand" rows={BRANDS} columns={COLUMNS} />);
    await expect.poll(() => bodyRows()[0]?.[0]).toBe("Cedar");

    await page.getByRole("button", { name: /Brand/ }).click();
    await expect.poll(() => bodyRows()[0]?.[0]).toBe("Acorn");
  });

  it("should_page_long_tables", async () => {
    const days = Array.from({ length: 5 }, (_, index) => ({
      day: `2026-10-0${String(index + 1)}`,
      questions: index * 3,
    }));
    await show(
      <DataTable
        label="Daily data"
        rows={days}
        pageSize={2}
        columns={[
          { key: "day", label: "Date", format: "date" },
          { key: "questions", label: "Questions", format: "number" },
        ]}
      />,
    );

    await expect.element(page.getByText("1–2 of 5")).toBeVisible();
    expect(bodyRows()).toHaveLength(2);
    await page.getByRole("button", { name: "Next page" }).click();
    await expect.element(page.getByText("3–4 of 5")).toBeVisible();
    expect(bodyRows()[0]?.[0]).toBe("Oct 3, 2026");
  });

  it("should_show_every_row_without_a_pager_when_no_page_size_is_set", async () => {
    const MANY = 9;
    const rows = Array.from({ length: MANY }, (_, index) => index + 1).flatMap((number) =>
      BRANDS.slice(0, 1).map((brand) => ({ ...brand, brand: `Brand ${String(number)}` })),
    );
    await show(<DataTable label="Sales by brand" rows={rows} columns={COLUMNS} />);

    await expect.poll(() => bodyRows().length).toBe(MANY);
    expect(document.querySelector('[data-slot="data-table-pager"]')).toBeNull();
  });

  it("should_show_loading_empty_and_error_states", async () => {
    await show(<DataTable label="Daily data" rows={undefined} columns={COLUMNS} />);
    await expect.element(page.getByText("Loading…")).toBeInTheDocument();
    cleanup();

    await show(<DataTable label="Daily data" rows={[]} columns={COLUMNS} />);
    await expect.element(page.getByText("Nothing to show yet")).toBeVisible();
    cleanup();

    let retried = 0;
    await show(
      <DataTable
        label="Daily data"
        rows={undefined}
        columns={COLUMNS}
        status="error"
        onRetry={() => (retried += 1)}
      />,
    );
    await page.getByRole("button", { name: "Try again" }).click();
    expect(retried).toBe(1);
  });

  it("should_scroll_inside_its_frame_on_a_phone_and_pass_axe", async () => {
    await show(<DataTable label="Sales by brand" rows={BRANDS} columns={COLUMNS} totals />, PHONE);
    await expect.poll(() => bodyRows().length).toBe(2);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);

    await userEvent.keyboard("{Tab}");
    const light = await axeViolations();
    document.documentElement.classList.add("dark");
    try {
      expect({ light, dark: await axeViolations() }).toEqual({ light: [], dark: [] });
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });
});

describe("one polarity per metric", () => {
  interface StatusRow {
    readonly key: string;
    readonly status: string;
    readonly count: number;
    readonly before: number;
  }
  const STATUS_ROWS: readonly StatusRow[] = [
    { key: "backlog", status: "Backlog", count: 5, before: 2 },
    { key: "done", status: "Done", count: 5, before: 2 },
  ];
  const STATUS_COLUMNS: readonly DataTableColumn<StatusRow>[] = [
    { key: "status", label: "Status" },
    {
      key: "count",
      label: "Tasks",
      format: "number",
      previous: "before",
      metric: (row) => row.key,
    },
  ];
  const POLARITY = { backlog: "down-good" } as const;

  function tones(): Readonly<Record<string, string | undefined>> {
    return Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>("[data-slot=delta]")].map((delta) => [
        delta.closest("tr")?.querySelector("td")?.textContent ?? "metric",
        delta.dataset.tone,
      ]),
    );
  }

  it("should_tone_a_table_row_and_its_metric_tile_from_the_same_polarity", async () => {
    await show(
      <Dashboard polarity={POLARITY}>
        <DashboardRow>
          <Metric label="Still in backlog" name="backlog" value={5} previous={2} />
          <DataTable label="By status" rows={STATUS_ROWS} columns={STATUS_COLUMNS} />
        </DashboardRow>
      </Dashboard>,
    );
    await expect.poll(() => document.querySelectorAll("[data-slot=delta]").length).toBe(3);

    expect(tones()).toEqual({ metric: "bad", Backlog: "bad", Done: "good" });
  });

  it("should_keep_a_previous_value_cell_on_the_row_label_baseline", async () => {
    await show(<DataTable label="By status" rows={STATUS_ROWS} columns={STATUS_COLUMNS} />);
    await expect.poll(() => bodyRows().length).toBe(2);

    const row = document.querySelector('[data-slot="data-table"] tbody tr');
    const [label, value] = [...(row?.querySelectorAll("td") ?? [])];
    const delta = value?.querySelector("[data-slot=delta]");
    const textBottom = (cell: Element | undefined) => {
      const range = document.createRange();
      range.selectNodeContents(cell ?? document.body);
      return range.getClientRects()[0]?.bottom ?? Number.NaN;
    };
    expect(delta).not.toBeNull();
    expect(Math.abs(textBottom(value) - textBottom(label))).toBeLessThanOrEqual(2);
    expect(
      Math.abs(
        (value?.getBoundingClientRect().height ?? 0) - (label?.getBoundingClientRect().height ?? 0),
      ),
    ).toBeLessThanOrEqual(1);
  });
});
