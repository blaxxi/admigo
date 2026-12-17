import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { ReadTable } from "@/shared/ui/data";

interface Month {
  readonly key: string;
  readonly total: number;
}

const MONTHS: readonly Month[] = [
  { key: "October", total: 12 },
  { key: "November", total: 18 },
];

const COLUMNS = [
  { key: "month", head: "Month", cell: (row: Month) => row.key },
  { key: "total", head: "Total", cell: (row: Month) => String(row.total) },
];

afterEach(() => cleanup());

describe("read table rows that open", () => {
  it("should_open_a_row_from_the_keyboard_when_rows_open_on_click", async () => {
    const opened = vi.fn();
    await render(
      <ReadTable
        columns={COLUMNS}
        rows={MONTHS}
        rowKey={(row) => row.key}
        look="sheet"
        onRowClick={opened}
      />,
    );

    await userEvent.tab();
    await userEvent.keyboard("{Enter}");

    expect(opened).toHaveBeenCalledWith(MONTHS[0]);
  });

  it("should_keep_rows_out_of_the_tab_order_when_they_do_not_open", async () => {
    const screen = await render(
      <>
        <ReadTable columns={COLUMNS} rows={MONTHS} rowKey={(row) => row.key} look="sheet" />
        <button type="button">After</button>
      </>,
    );

    await userEvent.tab();

    await expect.element(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });
});
