import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { ReactElement } from "react";
import { DataTable, useEndpoint } from "../../src";
import type { DataTableColumn } from "../../src";
import { createTestAdmin } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

type Tag = Readonly<{ id: number; name: string }>;

const PER_PAGE = 2;
const TAG_COUNT = 5;
const TAGS: readonly Tag[] = Array.from({ length: TAG_COUNT }, (_, index) => ({
  id: index + 1,
  name: `Tag ${String(index + 1)}`,
}));
const COLUMNS: readonly DataTableColumn<Tag>[] = [{ key: "name", label: "Name" }];

afterEach(() => cleanup());

function bodyRows(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="data-table"] tbody tr')].map(
    (row) => row.textContent ?? "",
  );
}

function rowsOf(raw: unknown): readonly Tag[] | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const data: unknown = Reflect.get(raw, "data");
  return Array.isArray(data) ? TAGS.filter((tag) => data.some((row) => row.id === tag.id)) : [];
}

function PagedTags(): ReactElement {
  const tags = useEndpoint("tags.index", {
    paged: { perPage: PER_PAGE, total: "meta.total" },
    select: rowsOf,
  });
  return (
    <DataTable
      label="Tags"
      rows={tags.data}
      columns={COLUMNS}
      status={tags.status}
      {...tags.paging}
    />
  );
}

describe("server pages in a DataTable", () => {
  it("should_page_through_server_pages_when_given_a_page_and_its_count", async () => {
    const turns: number[] = [];
    await renderWithProviders(
      <DataTable
        label="Runs"
        rows={TAGS.slice(0, PER_PAGE)}
        columns={COLUMNS}
        page={2}
        pageCount={3}
        onPageChange={(next) => turns.push(next)}
      />,
    );

    await expect.element(page.getByText("Page 2 of 3")).toBeVisible();
    expect(bodyRows()).toEqual(["Tag 1", "Tag 2"]);
    await page.getByRole("button", { name: "Next page" }).click();
    await page.getByRole("button", { name: "Previous page" }).click();
    expect(turns).toEqual([3, 1]);
  });

  it("should_show_the_range_and_stop_at_the_last_page_when_given_a_total", async () => {
    await renderWithProviders(
      <DataTable
        label="Runs"
        rows={TAGS.slice(4)}
        columns={COLUMNS}
        page={3}
        total={TAG_COUNT}
        pageSize={PER_PAGE}
        onPageChange={() => undefined}
      />,
    );

    await expect.element(page.getByText("5–5 of 5")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("should_word_the_pager_with_its_own_buttons_and_page_of_last", async () => {
    const turns: number[] = [];
    await renderWithProviders(
      <DataTable
        label="Revisions"
        rows={TAGS.slice(0, PER_PAGE)}
        columns={COLUMNS}
        page={2}
        total={TAG_COUNT}
        pageSize={PER_PAGE}
        pager={{ label: "pages", previous: "Previous revisions", next: "Next revisions" }}
        onPageChange={(next) => turns.push(next)}
      />,
    );

    const pager = () => document.querySelector('[data-slot="data-table-pager"]');
    await expect.poll(() => pager()?.textContent).toBe("Previous revisions2 / 3Next revisions");
    await page.getByRole("button", { name: "Next revisions" }).click();
    await page.getByRole("button", { name: "Previous revisions" }).click();
    expect(turns).toEqual([3, 1]);
  });

  it("should_leave_the_pager_out_when_there_is_one_server_page", async () => {
    await renderWithProviders(
      <DataTable
        label="Runs"
        rows={TAGS.slice(0, PER_PAGE)}
        columns={COLUMNS}
        page={1}
        pageCount={1}
        onPageChange={() => undefined}
      />,
    );

    await expect.poll(() => bodyRows().length).toBe(PER_PAGE);
    expect(document.querySelector('[data-slot="data-table-pager"]')).toBeNull();
  });

  it("should_turn_endpoint_pages_with_use_endpoint_paged", async () => {
    await renderWithProviders(<PagedTags />, {
      admin: createTestAdmin([lumen.list("tags", TAGS)]),
    });

    await expect.poll(() => bodyRows()).toEqual(["Tag 1", "Tag 2"]);
    await expect.element(page.getByText("1–2 of 5")).toBeVisible();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect.poll(() => bodyRows()).toEqual(["Tag 3", "Tag 4"]);
    await expect.element(page.getByText("3–4 of 5")).toBeVisible();
  });
});

describe("row-open cells", () => {
  it("should_open_a_row_from_a_link_style_title_button", async () => {
    const opened: string[] = [];
    await renderWithProviders(
      <DataTable
        label="Runs"
        rows={TAGS.slice(0, PER_PAGE)}
        columns={[{ key: "name", label: "Name", onOpen: (row) => opened.push(row.name) }]}
      />,
    );

    const open = page.getByRole("button", { name: "Tag 2" });
    await expect.element(open).toBeVisible();
    expect(open.element().closest('[data-slot="open-cell"]')).not.toBeNull();
    await open.click();
    expect(opened).toEqual(["Tag 2"]);
  });
});
