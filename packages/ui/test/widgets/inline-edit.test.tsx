import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { act } from "../act";
import { axeViolations } from "../axe";
import { createTestAdmin, customer, order, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const FIRST = 1;
const NEW_PRICE = 25;
const NEW_NAME = "Arc floor lamp";
const LAMPS = 4;
const OVERRIDES = {
  resources: {
    products: { fields: { price: { type: "money" as const } } },
    categories: {
      globalSearch: { title: "name" },
      fields: {
        parent_id: {
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
  },
};
const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: LAMPS, name: "Floor lamps", parent_id: 1 },
];
const PRICE_ERROR = "The price may not be greater than 9999.";
const CLICK_SETTLE_MS = 400;
const CELL_START_PX = 12;
const TALL_ROW_PX = 48;

interface Store {
  readonly rows: LumenRecord[];
  readonly sent: unknown[];
}

function store(): Store {
  return { rows: [product(FIRST, { name: "Desk lamp" }), product(2)], sent: [] };
}

function saving(data: Store, hold: Promise<void> = Promise.resolve()) {
  return http.put(`${LUMEN_BASE_URL}/${PRODUCTS}/:id`, async ({ request, params }) => {
    const body = await request.json();
    data.sent.push(body);
    await hold;
    const index = data.rows.findIndex((row) => String(row.id) === params.id);
    const saved = { ...data.rows[index], ...(typeof body === "object" ? body : {}) };
    data.rows[index] = saved;
    return HttpResponse.json({ data: saved });
  });
}

function productsAdmin(data: Store, extra: Parameters<typeof createTestAdmin>[0] = []) {
  return createTestAdmin(
    [...extra, saving(data), lumen.list(PRODUCTS, data.rows), lumen.list("categories", CATEGORIES)],
    OVERRIDES,
  );
}

function cell(row: number, column: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    `tr[data-row-id="${row}"] td[data-col="${column}"]`,
  );
  if (found === null) throw new Error(`No cell ${row}/${column}.`);
  return found;
}

function cellStart(target: HTMLElement) {
  return { position: { x: CELL_START_PX, y: target.getBoundingClientRect().height / 2 } };
}

async function editCell(row: number, column: string): Promise<void> {
  const target = cell(row, column);
  await userEvent.dblClick(target, cellStart(target));
}

async function ready(screen: Awaited<ReturnType<typeof renderShell>>["screen"]) {
  await expect.element(screen.getByText("Desk lamp")).toBeVisible();
  await expect.poll(() => document.querySelector('[data-slot="skeleton"]')).toBeNull();
}

afterEach(async () => {
  try {
    await cleanup();
  } finally {
    vi.useRealTimers();
  }
});

describe("inline cell editing", () => {
  it("should_save_only_the_changed_field_when_enter_is_pressed_in_the_cell", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    await editCell(FIRST, "price");
    const input = screen.getByRole("textbox", { name: "Price" });
    await input.fill(String(NEW_PRICE));
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => data.sent).toEqual([{ price: NEW_PRICE }]);
    await expect.poll(() => cell(FIRST, "price").textContent).toContain("$25.00");
    expect(document.querySelector('[data-slot="inline-editor"]')).toBeNull();
    await expect.poll(() => document.activeElement).toBe(cell(FIRST, "price"));
  });

  it("should_leave_the_start_of_a_last_editable_cell_clear_of_the_row_actions", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, {
      admin: productsAdmin(data),
      statuses: { "products.status": { active: { glyph: "check", hue: "green" } } },
    });
    await ready(screen);

    const row = document.querySelector<HTMLElement>(`tr[data-row-id="${FIRST}"]`);
    const columns = [...(row?.querySelectorAll("td[data-col]") ?? [])];
    const price = cell(FIRST, "price").getBoundingClientRect();
    const hit = document.elementFromPoint(price.left + CELL_START_PX, price.top + price.height / 2);

    expect(columns.at(-1)?.getAttribute("data-col")).toBe("price");
    expect(row?.querySelector("[data-slot=row-actions-overlay][data-covers]")).toBeNull();
    expect(hit?.closest("[data-slot=row-actions-overlay]")).toBeNull();
  });

  it("should_ring_a_cell_that_has_keyboard_focus", async () => {
    const data = store();
    const admin = createTestAdmin(
      [lumen.list(PRODUCTS, data.rows), lumen.list("categories", CATEGORIES)],
      OVERRIDES,
    );
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await ready(screen);

    cell(FIRST, "name").focus();
    await userEvent.keyboard("{ArrowRight}");

    const focused = document.activeElement;
    expect(focused?.matches("td[data-col]")).toBe(true);
    const style = focused === null ? undefined : getComputedStyle(focused);
    expect(style?.outlineStyle).toBe("solid");
    expect(style?.outlineWidth).not.toBe("0px");
  });

  it("should_show_the_new_value_and_a_spinner_while_the_save_is_in_flight", async () => {
    const data = store();
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const admin = createTestAdmin(
      [saving(data, hold), lumen.list(PRODUCTS, data.rows), lumen.list("categories", CATEGORIES)],
      OVERRIDES,
    );
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await ready(screen);

    cell(FIRST, "name").focus();
    await userEvent.keyboard("{Enter}");
    await screen.getByRole("textbox").first().fill(NEW_NAME);
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => cell(FIRST, "name").textContent).toContain(NEW_NAME);
    expect(cell(FIRST, "name").getAttribute("aria-busy")).toBe("true");
    expect(cell(FIRST, "name").querySelector('[data-slot="cell-saving"]')).not.toBeNull();
    await expect
      .element(screen.getByRole("status").filter({ hasText: "Saving Name" }))
      .toBeInTheDocument();
    release();
    await expect.poll(() => cell(FIRST, "name").getAttribute("aria-busy")).toBeNull();
    await expect.element(screen.getByText("Name saved")).toBeInTheDocument();
  });

  it("should_roll_back_and_show_the_server_field_error_under_the_cell_when_rejected", async () => {
    const data = store();
    const admin = productsAdmin(data, [
      lumen.rejectUpdate(PRODUCTS, 422, {
        message: "The given data was invalid.",
        errors: { price: [PRICE_ERROR] },
      }),
    ]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await ready(screen);

    await editCell(FIRST, "price");
    await screen.getByRole("textbox").first().fill("100000");
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => cell(FIRST, "price").getAttribute("aria-invalid")).toBe("true");
    expect(cell(FIRST, "price").textContent).toContain("$10.00");
    expect(cell(FIRST, "price").querySelector('[data-slot="inline-error"]')?.textContent).toContain(
      PRICE_ERROR,
    );
    expect(data.sent).toEqual([]);
  });

  it.each([
    { outcome: "fails", status: 422 },
    { outcome: "succeeds", status: 200 },
  ])("should_keep_a_later_edit_of_the_row_shown_when_the_first_$outcome", async ({ status }) => {
    const data = store();
    const releases: (() => void)[] = [];
    const admin = productsAdmin(data, [
      http.put(`${LUMEN_BASE_URL}/${PRODUCTS}/:id`, async () => {
        const answer = releases.length === 0 ? status : 200;
        await new Promise<void>((resolve) => releases.push(resolve));
        return HttpResponse.json(
          answer === 200 ? { data: data.rows[0] } : { message: PRICE_ERROR, errors: {} },
          { status: answer },
        );
      }),
    ]);
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
    await ready(screen);

    await editCell(FIRST, "price");
    await screen.getByRole("textbox", { name: "Price" }).fill(String(NEW_PRICE));
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => releases.length).toBe(1);
    await editCell(FIRST, "name");
    await screen.getByRole("textbox", { name: "Name" }).fill(NEW_NAME);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => cell(FIRST, "name").getAttribute("aria-busy")).toBe("true");

    releases[0]?.();
    await expect.poll(() => cell(FIRST, "price").getAttribute("aria-busy")).toBeNull();

    expect(cell(FIRST, "name").getAttribute("aria-busy")).toBe("true");
    expect(cell(FIRST, "name").textContent).toContain(NEW_NAME);
    await expect.poll(() => releases.length).toBe(2);
    releases[1]?.();
    await expect.poll(() => cell(FIRST, "name").getAttribute("aria-busy")).toBeNull();
  });

  it.each([
    { outcome: "saved", status: 200, price: NEW_PRICE },
    { outcome: "rejected", status: 422, price: 10 },
  ])(
    "should_keep_the_server_price_in_a_later_whole_record_update_when_$outcome",
    async ({ status, price }) => {
      const data = store();
      const sent: unknown[] = [];
      let release: () => void = () => undefined;
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const admin = createTestAdmin(
        [
          http.put(`${LUMEN_BASE_URL}/${PRODUCTS}/:id`, async ({ request }) => {
            sent.push(await request.json());
            if (sent.length > 1) return HttpResponse.json({ data: data.rows[0] });
            await hold;
            return HttpResponse.json({ data: data.rows[0], errors: {} }, { status });
          }),
          lumen.list(PRODUCTS, data.rows),
          lumen.list("categories", CATEGORIES),
        ],
        {
          resources: {
            ...OVERRIDES.resources,
            products: {
              ...OVERRIDES.resources.products,
              writes: { update: { operation: "products.update" } },
            },
          },
        },
      );
      const { screen } = await renderShell(`/${PRODUCTS}`, { admin });
      await ready(screen);

      await editCell(FIRST, "price");
      await screen.getByRole("textbox", { name: "Price" }).fill(String(NEW_PRICE));
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => sent.length).toBe(1);
      await editCell(FIRST, "name");
      await screen.getByRole("textbox", { name: "Name" }).fill(NEW_NAME);
      await userEvent.keyboard("{Enter}");
      release();

      await expect.poll(() => sent.length).toBe(2);
      expect(sent[1]).toMatchObject({ price });
    },
  );

  it("should_keep_the_value_and_send_nothing_when_escape_is_pressed", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    cell(FIRST, "name").focus();
    await userEvent.keyboard("X");
    await expect.element(screen.getByRole("textbox").first()).toHaveValue("X");
    await userEvent.keyboard("{Escape}");

    await expect.poll(() => document.querySelector('[data-slot="inline-editor"]')).toBeNull();
    expect(cell(FIRST, "name").textContent).toContain("Desk lamp");
    expect(document.activeElement).toBe(cell(FIRST, "name"));
    expect(data.sent).toEqual([]);
  });

  it("should_block_an_invalid_value_with_the_form_validation_message", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    await editCell(FIRST, "name");
    await screen.getByRole("textbox", { name: "Name" }).clear();
    await userEvent.keyboard("{Enter}");

    await expect.element(screen.getByRole("alert").filter({ hasText: "Required" })).toBeVisible();
    expect(document.querySelector('[data-slot="inline-editor"]')).not.toBeNull();
    expect(data.sent).toEqual([]);
  });

  it("should_lay_the_editor_over_the_cell_borders_without_a_second_line", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    const target = cell(FIRST, "status");
    target.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.querySelector('[data-slot="inline-editor"]')).not.toBeNull();

    const box = document.querySelector('[data-slot="inline-editor"]')?.getBoundingClientRect();
    const own = target.getBoundingClientRect();
    expect(Math.round(box?.right ?? 0)).toBe(Math.round(own?.right ?? Number.NaN));
  });

  it("should_cover_the_bottom_border_of_a_row_taller_than_the_row_height", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);
    const target = cell(FIRST, "price");
    target.style.height = `${String(TALL_ROW_PX)}px`;

    target.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.querySelector('[data-slot="field-shell"]')).not.toBeNull();

    const shell = document.querySelector('[data-slot="field-shell"]')?.getBoundingClientRect();
    expect(Math.round(shell?.bottom ?? 0)).toBe(Math.round(target.getBoundingClientRect().bottom));
  });

  it("should_save_a_status_picked_from_the_select", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    cell(FIRST, "status").focus();
    await userEvent.keyboard("{Enter}");
    await screen.getByRole("option", { name: "Archived" }).click();

    await expect.poll(() => data.sent).toEqual([{ status: "archived" }]);
  });

  it("should_save_a_day_picked_from_the_inline_calendar", async () => {
    const sent: unknown[] = [];
    const rows = [order(FIRST, { placed_on: "2026-11-03" })];
    const admin = createTestAdmin(
      [
        http.patch(`${LUMEN_BASE_URL}/orders/:id`, async ({ request }) => {
          const body = await request.json();
          sent.push(body);
          return HttpResponse.json({
            data: { ...rows[0], ...(typeof body === "object" ? body : {}) },
          });
        }),
        lumen.list("orders", rows),
        lumen.list("customers", [customer(1)]),
      ],
      { resources: { orders: { fields: { placed_on: { readOnly: false, absentFrom: [] } } } } },
    );
    const { screen } = await renderShell("/orders", { admin });
    await expect.poll(() => document.querySelector('tr[data-row-id="1"]')).not.toBeNull();

    await editCell(FIRST, "placed_on");
    await expect.element(screen.getByRole("dialog", { name: "Choose a date" })).toBeVisible();
    await screen.getByRole("button", { name: "Saturday, November 7, 2026" }).click();

    await expect.poll(() => sent).toEqual([{ placed_on: "2026-11-07" }]);
  });

  it("should_write_the_foreign_key_when_a_category_is_picked_from_the_tree", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    await editCell(FIRST, "category");
    await screen
      .getByRole("treeitem", { name: /Floor lamps/ })
      .last()
      .click();

    await expect.poll(() => data.sent).toEqual([{ category_id: LAMPS }]);
  });

  it("should_move_to_the_next_editable_cell_when_tab_is_pressed", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    await editCell(FIRST, "name");
    await userEvent.keyboard("{Tab}");

    const editable = [...document.querySelectorAll(`tr[data-row-id="${FIRST}"] td[data-editable]`)];
    await expect.poll(() => document.activeElement).toBe(editable[1]);
    expect(data.sent).toEqual([]);
  });

  it("should_open_the_peek_on_a_single_click_but_edit_on_a_double_click", async () => {
    const data = store();
    const { screen, router } = await renderShell(`/${PRODUCTS}`, {
      admin: productsAdmin(data, [lumen.record(PRODUCTS, () => product(FIRST))]),
    });
    await ready(screen);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    await editCell(FIRST, "price");
    await expect.element(screen.getByRole("textbox").first()).toBeVisible();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CLICK_SETTLE_MS);
    });
    expect(router.state.location.searchStr).not.toContain("peek");

    await userEvent.keyboard("{Escape}");
    const price = cell(FIRST, "price");
    await userEvent.click(price, cellStart(price));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CLICK_SETTLE_MS);
    });

    expect(router.state.location.searchStr).toContain("peek=1");
  });

  it("should_leave_read_only_columns_and_resources_without_editors", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(22)])], {
      resources: { orders: { operations: { update: false } } },
    });
    const { screen } = await renderShell("/orders", { admin });
    await expect.element(screen.getByText("#22")).toBeVisible();

    expect(document.querySelectorAll("td[data-editable]")).toHaveLength(0);
  });

  it("should_leave_list_columns_to_the_form", async () => {
    const admin = createTestAdmin([
      lumen.list("customers", [
        customer(1, { phones: [{ label: "work", number: "+16078557250" }] }),
      ]),
    ]);
    await renderShell("/customers", { admin, viewport: { width: 1920, height: 1080 } });
    await expect
      .poll(() => document.querySelector('td[data-col="name"][data-editable]'))
      .not.toBeNull();

    expect(document.querySelector('td[data-col="phones"]')).not.toBeNull();
    expect(document.querySelector('td[data-col="phones"][data-editable]')).toBeNull();
  });

  it("should_hide_the_row_actions_only_on_the_row_being_edited", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);
    const overlay = (row: number) =>
      document.querySelector(`tr[data-row-id="${row}"] [data-slot="row-actions-overlay"]`);
    expect(overlay(FIRST)).not.toBeNull();

    await editCell(FIRST, "price");
    await expect.element(screen.getByRole("textbox", { name: "Price" })).toBeVisible();

    expect(overlay(FIRST)).toBeNull();
    expect(overlay(2)).not.toBeNull();
  });

  it("should_have_no_accessibility_violations_while_a_cell_is_edited", async () => {
    const data = store();
    const { screen } = await renderShell(`/${PRODUCTS}`, { admin: productsAdmin(data) });
    await ready(screen);

    await editCell(FIRST, "name");
    await expect.element(screen.getByRole("textbox").first()).toBeVisible();

    expect(await axeViolations()).toEqual([]);
  });
});
