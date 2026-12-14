import { afterEach, describe, expect, it } from "vitest";
import { commands, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ROW_COUNT = 500;
const SHORT_LIST = 40;
const STEPS = 60;
const TAB_LIMIT = 20;
const COLUMNS = ["name", "description", "price", "status"];
const TEXT_COLUMNS = ["name", "price"];
const HEADER_ROWS = 1;
const FIRST_ROW_INDEX = 2;
const VIEWPORT = { width: 1440, height: 900 } as const;

function listAdmin(count: number, columns: readonly string[]) {
  return createTestAdmin(
    [
      lumen.list(
        "products",
        Array.from({ length: count }, (_, index) => product(index + 1)),
      ),
      lumen.list("categories", [{ id: 1, name: "Lighting", parent_id: null }]),
    ],
    {
      resources: {
        products: {
          listing: { maxPageSize: ROW_COUNT },
          views: [
            {
              id: "all",
              resource: "products",
              name: "All",
              scope: "global" as const,
              isDefault: true,
              columns: [...columns],
              query: {
                filters: [],
                sort: [],
                page: { kind: "offset" as const, page: 1, perPage: ROW_COUNT },
              },
            },
          ],
        },
      },
    },
  );
}

async function shownList(count = ROW_COUNT, lists = {}, columns = COLUMNS) {
  const shell = await renderShell("/products", {
    admin: listAdmin(count, columns),
    viewport: VIEWPORT,
    metrics: { products: false },
    lists,
  });
  await expect.element(shell.screen.getByText("Product 1", { exact: true })).toBeVisible();
  await expect.poll(() => document.querySelector('[data-slot="skeleton"]')).toBeNull();
  return shell;
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')];
}

function scroller(): HTMLElement {
  const found = document.querySelector<HTMLElement>('[data-slot="grid-scroller"]');
  if (found === null) throw new Error("No grid scroller.");
  return found;
}

function row(id: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`tr[data-slot="row"][data-row-id="${id}"]`);
}

function editable(id: number): HTMLElement[] {
  return [...(row(id)?.querySelectorAll<HTMLElement>("td[data-editable]") ?? [])];
}

async function startEditing(cell: HTMLElement | undefined): Promise<void> {
  cell?.focus({ preventScroll: true });
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.querySelector('[data-slot="inline-editor"]')).not.toBeNull();
}

function inGrid(element: Element | null): boolean {
  return element?.closest('table[role="grid"]') != null;
}

function inside(element: Element | null, frame: Element): boolean {
  if (element === null) return false;
  const box = element.getBoundingClientRect();
  const view = frame.getBoundingClientRect();
  return box.top >= view.top && box.bottom <= view.bottom;
}

afterEach(async () => {
  await commands.emulatePrint(false);
  await cleanup();
});

describe("long grid bodies", () => {
  it("should_render_only_the_rows_near_the_viewport_and_count_them_all", async () => {
    await shownList();

    const shown = rows();
    expect(shown.length).toBeGreaterThan(10);
    expect(shown.length).toBeLessThan(100);
    expect(document.querySelector('table[role="grid"]')?.getAttribute("aria-rowcount")).toBe(
      String(ROW_COUNT + HEADER_ROWS),
    );
    expect(shown[0]?.getAttribute("aria-rowindex")).toBe(String(FIRST_ROW_INDEX));
  });

  it("should_render_every_row_of_a_short_list", async () => {
    await shownList(SHORT_LIST);

    await expect.poll(() => rows().length).toBe(SHORT_LIST);
  });

  it("should_number_rows_by_their_place_after_scrolling", async () => {
    await shownList();

    scroller().scrollTop = scroller().scrollHeight / 2;

    await expect.poll(() => row(ROW_COUNT / 2)).not.toBeNull();
    expect(row(ROW_COUNT / 2)?.getAttribute("aria-rowindex")).toBe(String(ROW_COUNT / 2 + 1));
    expect(row(2)).toBeNull();
  });

  it("should_move_focus_past_the_rendered_rows_with_the_keyboard", async () => {
    await shownList();
    row(1)?.focus();

    for (let step = 0; step < STEPS; step += 1) await userEvent.keyboard("j");

    await expect.poll(() => document.activeElement).toBe(row(STEPS + 1));
    expect(inside(row(STEPS + 1), scroller())).toBe(true);
  });

  it("should_keep_the_focused_row_while_it_is_scrolled_away", async () => {
    await shownList();
    row(1)?.focus();

    scroller().scrollTop = scroller().scrollHeight;

    await expect.poll(() => row(ROW_COUNT)).not.toBeNull();
    expect(document.activeElement).toBe(row(1));
    await userEvent.keyboard("j");
    await expect.poll(() => document.activeElement).toBe(row(2));
  });

  it("should_step_to_the_next_cell_from_a_row_scrolled_away", async () => {
    await shownList();
    row(1)?.querySelector<HTMLElement>('td[data-col="price"]')?.focus();

    scroller().scrollTop = scroller().scrollHeight;
    await expect.poll(() => row(ROW_COUNT)).not.toBeNull();
    await userEvent.keyboard("{ArrowDown}");

    await expect
      .poll(() => document.activeElement)
      .toBe(row(2)?.querySelector('td[data-col="price"]'));
  });

  it("should_tab_from_a_row_scrolled_away_into_the_next_row", async () => {
    await shownList(ROW_COUNT, {}, TEXT_COLUMNS);
    await startEditing(editable(1).at(-1));

    scroller().scrollTop = scroller().scrollHeight;
    await expect.poll(() => row(ROW_COUNT)).not.toBeNull();
    expect(row(2)).toBeNull();
    await userEvent.keyboard("{Tab}");

    await expect.poll(() => document.activeElement === editable(2)[0]).toBe(true);
  });

  it("should_shift_tab_from_a_row_scrolled_away_into_the_row_before", async () => {
    await shownList(ROW_COUNT, {}, TEXT_COLUMNS);
    scroller().scrollTop = scroller().scrollHeight / 2;
    await expect.poll(() => row(ROW_COUNT / 2)).not.toBeNull();
    await startEditing(editable(ROW_COUNT / 2)[0]);

    scroller().scrollTop = 0;
    await expect.poll(() => row(ROW_COUNT / 2 - 1)).toBeNull();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    await expect
      .poll(() => document.activeElement === editable(ROW_COUNT / 2 - 1).at(-1))
      .toBe(true);
  });

  it("should_leave_the_grid_when_tabbing_past_the_last_row", async () => {
    await shownList(ROW_COUNT, {}, TEXT_COLUMNS);
    scroller().scrollTop = scroller().scrollHeight;
    await expect.poll(() => row(ROW_COUNT)).not.toBeNull();
    const final = editable(ROW_COUNT).at(-1);

    await userEvent.dblClick(final ?? document.body);
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.activeElement).toBe(final);
    for (let step = 0; step < TAB_LIMIT && inGrid(document.activeElement); step += 1)
      await userEvent.keyboard("{Tab}");

    expect(inGrid(document.activeElement)).toBe(false);
  });

  it("should_select_every_row_from_the_header_checkbox", async () => {
    const { screen } = await shownList();

    await screen.getByRole("checkbox", { name: "Select all rows" }).click({ force: true });

    await expect.element(screen.getByText(`${ROW_COUNT} selected`)).toBeVisible();
    scroller().scrollTop = scroller().scrollHeight;
    await expect.poll(() => row(ROW_COUNT)?.getAttribute("aria-selected")).toBe("true");
  });

  it("should_keep_the_header_over_the_rows_while_the_body_scrolls", async () => {
    await shownList();

    scroller().scrollTop = scroller().scrollHeight / 3;

    await expect.poll(() => scroller().scrollTop).toBeGreaterThan(0);
    const head = document.querySelector("thead")?.getBoundingClientRect();
    expect(head?.top).toBe(scroller().getBoundingClientRect().top);
  });

  it("should_end_with_the_last_row_fully_in_view", async () => {
    const { screen } = await shownList();

    scroller().scrollTop = scroller().scrollHeight;

    await expect.element(screen.getByText(`Product ${ROW_COUNT}`, { exact: true })).toBeVisible();
    await expect.poll(() => inside(row(ROW_COUNT), scroller())).toBe(true);
    const tail = scroller();
    expect(Math.abs(tail.scrollHeight - tail.clientHeight - tail.scrollTop)).toBeLessThan(2);
  });

  it("should_place_rows_after_an_opened_detail_without_overlap", async () => {
    const { screen } = await shownList(ROW_COUNT, {
      products: { rowDetails: { fields: ["description"] } },
    });

    await screen.getByRole("button", { name: "Details of Product 1" }).click();

    await expect.poll(() => document.querySelector('[data-slot="row-details"]')).not.toBeNull();
    const details = document.querySelector('[data-slot="row-details"]')?.getBoundingClientRect();
    await expect.poll(() => row(2)?.getBoundingClientRect().top).toBe(details?.bottom);
  });

  it("should_render_every_row_when_printed", async () => {
    await shownList();

    await commands.emulatePrint(true);

    await expect.poll(() => rows().length).toBe(ROW_COUNT);
  });
});
