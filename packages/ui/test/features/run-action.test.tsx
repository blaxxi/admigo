import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { act } from "../act";
import { axeViolations } from "../axe";
import { createTestAdmin, customer, order, product, products } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts, expectToast, toastTitle } from "../toast";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const PRODUCT_COUNT = 3;
const MAX_SELECTABLE = 1;
const LATER_MS = 400;
const FADE_PX = 24;
const SLIVER_PX = 48;
const ICON_MIN_PX = 14;
const REFUND = { amount: 12.5, reason: "Damaged in transit" };

function selectRows(...ids: readonly string[]): Promise<void> {
  return ids.reduce(async (previous, id) => {
    await previous;
    const box = document.querySelector<HTMLElement>(`tr[data-row-id="${id}"] [role="checkbox"]`);
    if (box === null) throw new Error(`No checkbox for row ${id}.`);
    await act(() => userEvent.click(box));
  }, Promise.resolve());
}

function cellOf(row: string, column: string): HTMLElement {
  const cell = document.querySelector<HTMLElement>(
    `tr[data-row-id="${row}"] td[data-col="${column}"]`,
  );
  if (cell === null) throw new Error(`No ${column} cell in row ${row}.`);
  return cell;
}

async function productsPage(handlers: Parameters<typeof createTestAdmin>[0] = [], overrides = {}) {
  const admin = createTestAdmin(
    [...handlers, lumen.list("products", products(PRODUCT_COUNT)), lumen.list("categories", [])],
    overrides,
  );
  const shell = await renderShell("/products", { admin });
  await expect.element(shell.screen.getByText("Product 1")).toBeVisible();
  return shell;
}

const CATEGORY_TREE = {
  resources: {
    categories: {
      fields: {
        parent_id: {
          label: "Parent",
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
    products: { fields: { category_id: { label: "Category" } } },
  },
};
const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: 2, name: "Desk lamps", parent_id: 1 },
  { id: 3, name: "Floor lamps", parent_id: 1 },
];

describe("bulk move", () => {
  it("should_move_the_selection_to_a_node_picked_from_the_tree", async () => {
    const sent: unknown[] = [];
    const update = http.post(`${LUMEN_BASE_URL}/products/bulk-update`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: { succeeded: [1, 2], failed: [] } });
    });
    const admin = createTestAdmin(
      [
        update,
        lumen.list("products", products(PRODUCT_COUNT)),
        lumen.list("categories", CATEGORIES),
      ],
      CATEGORY_TREE,
    );
    const { screen } = await renderShell("/products", { admin });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    await selectRows("1", "2");

    await act(() => screen.getByRole("button", { name: "Move to category" }).click());
    const dialog = page.getByRole("dialog");
    await act(() => dialog.getByLabelText("Category").click());
    const floor = page.getByRole("tree").getByRole("treeitem", { name: /Floor lamps/ });
    await expect.element(floor).toHaveAttribute("aria-level", "2");
    await act(() => floor.click());
    await act(() => dialog.getByRole("button", { name: "Move", exact: true }).click());

    await expect.poll(() => JSON.stringify(sent)).toContain('"category_id":3');
  });

  it("should_offer_no_move_when_the_relation_is_read_only", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", products(PRODUCT_COUNT)), lumen.list("categories", CATEGORIES)],
      {
        resources: {
          ...CATEGORY_TREE.resources,
          products: { fields: { category_id: { label: "Category", readOnly: true } } },
        },
      },
    );
    const { screen } = await renderShell("/products", { admin });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    await selectRows("1");

    await expect.element(screen.getByRole("button", { name: "Delete" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Move to/ }).query()).toBeNull();
  });
});

describe("bulk actions", () => {
  it("should_confirm_a_destructive_bulk_action_before_sending_it", async () => {
    const sent: unknown[] = [];
    const archive = http.post(`${LUMEN_BASE_URL}/products/bulk-archive`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: { succeeded: [1, 2], failed: [] } });
    });
    const { screen } = await productsPage([archive]);
    await selectRows("1", "2");

    await screen.getByRole("button", { name: "Bulk archive" }).click();

    await expect.element(screen.getByRole("alertdialog")).toBeVisible();
    expect(sent).toEqual([]);
    await screen.getByRole("alertdialog").getByRole("button", { name: "Bulk archive" }).click();
    await expect.poll(() => sent).toEqual([{ ids: [1, 2] }]);
  });

  it("should_keep_failed_rows_selected_when_a_bulk_delete_is_partial", async () => {
    const remove = http.post(`${LUMEN_BASE_URL}/products/bulk-delete`, () =>
      HttpResponse.json({ succeeded: [1], failed: [{ id: 2, message: "Used by orders" }] }),
    );
    const { screen } = await productsPage([remove]);
    await selectRows("1", "2");

    await screen.getByRole("button", { name: "Delete" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

    await expect.element(screen.getByText("1 selected")).toBeVisible();
    const checked = [...document.querySelectorAll('tr[aria-selected="true"]')].map((row) =>
      row.getAttribute("data-row-id"),
    );
    expect(checked).toEqual(["2"]);
  });

  it("should_block_bulk_actions_when_the_selection_exceeds_max_selectable", async () => {
    const { screen } = await productsPage([], {
      resources: { products: { bulk: { maxSelectable: MAX_SELECTABLE } } },
    });

    await selectRows("1", "2");

    await expect.element(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });
});

describe("row selectability", () => {
  it("should_offer_selection_only_on_rows_the_rule_allows", async () => {
    await productsPage([], {
      resources: { products: { bulk: { selectableWhen: { field: "id", op: "neq", value: 2 } } } },
    });

    expect(document.querySelector('tr[data-row-id="1"] [role="checkbox"]')).not.toBeNull();
    expect(document.querySelector('tr[data-row-id="2"] [role="checkbox"]')).toBeNull();
  });
});

describe("record actions", () => {
  it("should_open_a_form_with_amount_and_reason_and_send_them_with_the_order_id", async () => {
    const sent: unknown[] = [];
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request, params }) => {
      sent.push({ id: params.id, body: await request.json() });
      return HttpResponse.json({ data: order(22) });
    });
    const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
      HttpResponse.json({ data: {} }),
    );
    const admin = createTestAdmin([
      refund,
      rules,
      lumen.record("orders", () => order(22)),
      lumen.list("orders", [order(22)]),
    ]);
    const { screen } = await renderShell("/orders/22", { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill(String(REFUND.amount));
    await dialog.getByLabelText(/^Reason/).fill(REFUND.reason);
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => sent).toEqual([{ id: "22", body: REFUND }]);
  });

  it("should_enable_the_confirm_button_only_when_the_typed_text_matches", async () => {
    const archive = http.post(`${LUMEN_BASE_URL}/products/bulk-archive`, () =>
      HttpResponse.json({ data: { succeeded: [1], failed: [] } }),
    );
    const { screen } = await productsPage([archive], {
      operations: {
        "products.bulkArchive": {
          confirm: { title: "Archive products", typeToConfirm: "archive" },
        },
      },
    });
    await selectRows("1");
    await screen.getByRole("button", { name: "Bulk archive" }).click();
    const confirm = screen.getByRole("alertdialog").getByRole("button", { name: "Bulk archive" });
    await expect.element(confirm).toBeDisabled();

    await screen.getByLabelText("Type archive to confirm").fill("archive");

    await expect.element(confirm).toBeEnabled();
  });

  it("should_show_icon_actions_and_list_labeled_actions_in_the_menu", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(22)]), lumen.list("customers", [])]);
    const { screen } = await renderShell("/orders", { admin });
    await expect.element(screen.getByText("#22")).toBeVisible();

    const group = document.querySelector('tr[data-row-id="22"] [data-slot="row-action-group"]');
    const controls = [...(group?.querySelectorAll("button, a") ?? [])];
    expect(controls.map((item) => item.getAttribute("aria-label"))).toEqual([
      "Open as page",
      "Edit",
      "Actions for #22",
    ]);
    expect(controls.map((item) => item.textContent.trim())).toEqual(["", "", ""]);
    await userEvent.hover(document.querySelector('tr[data-row-id="22"]') ?? document.body);
    await screen.getByRole("button", { name: "Actions for #22" }).click();
    await expect.element(screen.getByRole("menuitem", { name: "Refund" })).toBeVisible();
    await expect.element(screen.getByRole("menuitem", { name: "Open preview" })).toBeVisible();
  });

  it("should_overlay_row_actions_inside_the_last_cell_on_an_opaque_background", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(22)]), lumen.list("customers", [])]);
    const { screen } = await renderShell("/orders", {
      admin,
      viewport: { width: 1920, height: 900 },
    });
    await expect.element(screen.getByText("#22")).toBeVisible();
    const row = document.querySelector<HTMLElement>('tr[data-row-id="22"]');
    const headers = document.querySelectorAll("thead tr:first-child th").length;

    await userEvent.hover(row ?? document.body);

    const overlay = row?.querySelector<HTMLElement>('[data-slot="row-actions-overlay"]');
    const cells = [...(row?.querySelectorAll("td[data-col]") ?? [])];
    const last = cells.at(-1);
    expect(row?.children.length).toBe(headers);
    expect(row?.children.length).toBe(cells.length + 1);
    expect(last?.contains(row?.querySelector('[data-slot="row-action-group"]') ?? null)).toBe(true);
    expect(getComputedStyle(overlay ?? document.body).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("should_cover_the_whole_last_cell_when_only_a_sliver_of_it_would_show", async () => {
    const rows = [order(22), order(23)];
    const admin = createTestAdmin([
      lumen.list("orders", rows),
      lumen.record("orders", () => rows[0] ?? {}),
      lumen.list("customers", []),
    ]);
    const { screen } = await renderShell("/orders", {
      admin,
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("#22")).toBeVisible();
    const row = () => document.querySelector<HTMLElement>('tr[data-row-id="23"]');
    await userEvent.click(
      document.querySelector('tr[data-row-id="22"] td[data-col]') ?? document.body,
    );
    await expect.poll(() => document.querySelector('[data-slot="peek"]')).not.toBeNull();
    await settled();

    await userEvent.hover(row() ?? document.body);

    const overlay = row()?.querySelector<HTMLElement>('[data-slot="row-actions-overlay"]');
    const cell = overlay?.closest("td");
    const shown =
      (overlay?.getBoundingClientRect().left ?? 0) -
      FADE_PX -
      (cell?.getBoundingClientRect().left ?? 0);
    expect(shown <= 0 || shown >= SLIVER_PX).toBe(true);
  });

  it("should_hide_row_actions_on_the_open_row_once_the_pointer_leaves_it", async () => {
    const admin = createTestAdmin([
      lumen.list("orders", [order(22), order(23)]),
      lumen.record("orders", () => order(22)),
      lumen.list("customers", []),
    ]);
    const { screen } = await renderShell("/orders", {
      admin,
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("#22")).toBeVisible();
    const row = () => document.querySelector<HTMLElement>('tr[data-row-id="22"]');

    await userEvent.click(row()?.querySelector("td[data-col]") ?? document.body);
    await expect.poll(() => row()?.hasAttribute("data-active")).toBe(true);
    await userEvent.hover(document.querySelector("thead") ?? document.body);

    const overlay = row()?.querySelector<HTMLElement>('[data-slot="row-actions-overlay"]');
    await expect.poll(() => getComputedStyle(overlay ?? document.body).opacity).toBe("0");
  });

  it("should_reach_the_row_actions_with_tab_from_the_focused_row", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(22)]), lumen.list("customers", [])]);
    const { screen } = await renderShell("/orders", { admin });
    await expect.element(screen.getByText("#22")).toBeVisible();
    document.querySelector<HTMLElement>('tr[data-row-id="22"]')?.focus();

    await userEvent.keyboard("{Tab}");

    expect(document.activeElement?.getAttribute("aria-label")).toBe("Open as page");
  });

  it("should_confirm_before_deleting_from_the_row_menu", async () => {
    const removed: string[] = [];
    const remove = http.delete(`${LUMEN_BASE_URL}/products/:id`, ({ params }) => {
      removed.push(String(params.id));
      return new HttpResponse(null, { status: 204 });
    });
    const { screen } = await productsPage([remove]);

    await screen.getByRole("link", { name: "Product 1" }).hover();
    await screen.getByRole("button", { name: "Actions for Product 1" }).click();
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
    expect(items.at(-1)).toBe("Delete");
    await screen.getByRole("menuitem", { name: "Delete" }).click();

    await expect.element(screen.getByRole("alertdialog")).toBeVisible();
    expect(removed).toEqual([]);
    await screen.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => removed).toEqual(["1"]);
  });
});

describe("action context", () => {
  const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
    HttpResponse.json({ data: {} }),
  );

  function orderPage(handlers: readonly RequestHandler[], overrides = {}) {
    const admin = createTestAdmin(
      [
        ...handlers,
        rules,
        lumen.record("orders", () => order(22, { amount: 12, notes: "Late delivery" })),
        lumen.list("orders", [order(22)]),
      ],
      overrides,
    );
    return renderShell("/orders/22", { admin });
  }

  it("should_prefill_same_named_values_and_send_mapped_inputs_unseen", async () => {
    const sent: unknown[] = [];
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: order(22) });
    });
    const { screen } = await orderPage([refund], {
      operations: { "orders.refund": { input: { reason: "$record.notes" } } },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Amount/)).toHaveValue("12");
    expect(dialog.getByLabelText(/^Reason/).query()).toBeNull();
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => sent).toEqual([{ amount: 12, reason: "Late delivery" }]);
  });

  it("should_offer_choices_from_a_list_inside_the_record_the_action_runs_on", async () => {
    const sent: unknown[] = [];
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: order(22) });
    });
    const reasons = [
      { code: "late", name: "Late delivery" },
      { code: "broken", name: "Damaged in transit" },
    ];
    const admin = createTestAdmin(
      [
        refund,
        rules,
        lumen.record("orders", () => order(22, { amount: 12, reasons })),
        lumen.list("orders", [order(22)]),
      ],
      {
        operations: {
          "orders.refund": {
            fields: {
              reason: {
                options: {
                  kind: "record",
                  path: "reasons",
                  valueField: "code",
                  labelField: "name",
                },
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/orders/22", { admin });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("combobox", { name: /^Reason/ }).click();
    await screen.getByRole("option", { name: "Damaged in transit" }).click();
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => sent).toEqual([{ amount: 12, reason: "broken" }]);
  });

  it("should_offer_each_variant_as_its_own_action_with_its_input", async () => {
    const sent: unknown[] = [];
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: order(22) });
    });
    const { screen } = await orderPage([refund], {
      operations: {
        "orders.refund": {
          input: { amount: "1" },
          variants: [
            { label: "Refund as late", input: { reason: "late" } },
            {
              label: "Refund as broken",
              input: { reason: "broken" },
              visibleWhen: { field: "notes", op: "eq", value: "never" },
            },
          ],
        },
      },
    });

    await screen.getByRole("button", { name: "Refund as late" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund as late" }).click();

    await expect.poll(() => sent).toEqual([{ amount: "1", reason: "late" }]);
    expect(screen.getByRole("button", { name: "Refund as broken" }).query()).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Refund as broken" }).query()).toBeNull();
  });

  it("should_read_the_record_again_after_the_configured_delays", async () => {
    let reads = 0;
    const record = http.get(`${LUMEN_BASE_URL}/orders/22`, () => {
      reads += 1;
      return HttpResponse.json({ data: order(22, { amount: 12, notes: "Late delivery" }) });
    });
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json({ data: order(22) }),
    );
    const { screen } = await orderPage([record, refund], {
      operations: {
        "orders.refund": { input: { amount: "1", reason: "x" }, refetchAfter: [0, LATER_MS] },
      },
    });
    await expect.element(screen.getByRole("button", { name: "Refund" })).toBeVisible();
    const before = reads;

    await screen.getByRole("button", { name: "Refund" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => reads - before).toBeGreaterThanOrEqual(2);
  });

  it("should_send_an_update_variant_with_only_its_fixed_values", async () => {
    const sent: unknown[] = [];
    const update = http.put(`${LUMEN_BASE_URL}/products/:id`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: product(5, { status: "archived" }) });
    });
    const admin = createTestAdmin(
      [
        update,
        lumen.record("products", () => product(5)),
        lumen.list("products", [product(5)]),
        lumen.list("categories", []),
      ],
      {
        operations: {
          "products.update": {
            placement: ["detail"],
            variants: [
              {
                label: "Archive product",
                input: { status: "archived", price: 0 },
                visibleWhen: { field: "status", op: "eq", value: "active" },
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/products/5", { admin });

    await act(() => screen.getByRole("button", { name: "Archive product" }).click());

    await expect.poll(() => sent).toEqual([{ status: "archived", price: 0 }]);
  });

  it("should_mark_only_the_action_buttons_that_open_a_dialog", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("products", () => product(5)),
        lumen.list("products", [product(5)]),
        lumen.list("categories", []),
      ],
      {
        operations: {
          "products.update": {
            placement: ["detail"],
            variants: [
              { label: "Archive product", input: { status: "archived", price: 0 } },
              {
                label: "Retire product",
                input: { status: "archived", price: 0 },
                confirm: { title: "Retire it?" },
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/products/5", {
      admin,
      records: { products: { headerActions: { actions: ["Archive product", "Retire product"] } } },
    });

    await expect
      .element(screen.getByRole("button", { name: "Retire product" }))
      .toHaveAttribute("aria-haspopup", "dialog");
    expect(
      screen
        .getByRole("button", { name: "Archive product" })
        .element()
        .hasAttribute("aria-haspopup"),
    ).toBe(false);
  });

  it("should_offer_the_variants_from_one_menu_button", async () => {
    const sent: unknown[] = [];
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: order(22) });
    });
    const { screen } = await orderPage([refund], {
      operations: {
        "orders.refund": {
          menu: "Refund as",
          input: { amount: "1" },
          variants: [
            { label: "Late", input: { reason: "late" } },
            { label: "Broken", input: { reason: "broken" } },
          ],
        },
      },
    });

    await act(() => screen.getByRole("button", { name: "Refund as" }).click());
    await act(() => page.getByRole("menuitem", { name: "Broken" }).click());
    await screen.getByRole("alertdialog").getByRole("button", { name: "Broken" }).click();

    await expect.poll(() => sent).toEqual([{ amount: "1", reason: "broken" }]);
    expect(screen.getByRole("button", { name: "Late" }).query()).toBeNull();
  });

  it.each([
    ["false", false],
    ["blank", ""],
  ] as const)(
    "should_finish_without_a_success_notice_when_the_message_is_%s",
    async (_name, successMessage) => {
      await clearToasts();
      const sent: unknown[] = [];
      const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ data: { id: 7 } });
      });
      const { screen } = await orderPage([refund], {
        operations: { "orders.refund": { input: { amount: "1", reason: "x" }, successMessage } },
      });

      await screen.getByRole("button", { name: "Refund" }).click();
      await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();
      await expect.poll(() => sent).toHaveLength(1);
      await settled();

      expect(toastTitle()).toBeNull();
    },
  );

  it("should_link_the_success_notice_to_the_page_it_names", async () => {
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json({ data: { id: 7 } }),
    );
    const { screen, router } = await orderPage([refund, lumen.list("customers", [])], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          successMessage: "Refund queued",
          successLink: { label: "Open customers", href: "/customers?refund={$answer.data.id}" },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();
    await expectToast("Refund queued");
    await act(() => page.getByRole("button", { name: "Open customers" }).click());

    await expect.poll(() => router.state.location.href).toBe("/customers?refund=7");
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "vbscript:x"])(
    "should_not_follow_a_success_link_filled_with_%s",
    async (url) => {
      const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
        HttpResponse.json({ data: { url } }),
      );
      const { screen, router } = await orderPage([refund], {
        operations: {
          "orders.refund": {
            input: { amount: "1", reason: "x" },
            successMessage: "Refund queued",
            successLink: { label: "Open receipt", href: "{$answer.data.url}" },
          },
        },
      });
      const here = router.state.location.href;

      await screen.getByRole("button", { name: "Refund" }).click();
      await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();
      await expectToast("Refund queued");
      await act(() => page.getByRole("button", { name: "Open receipt" }).click());

      expect(router.state.location.href).toBe(here);
    },
  );

  it("should_place_an_action_inside_the_cell_of_its_field", async () => {
    const sent: unknown[] = [];
    const update = http.put(`${LUMEN_BASE_URL}/products/:id`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: product(1, { status: "archived" }) });
    });
    const admin = createTestAdmin(
      [update, lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [
              {
                label: "Archive",
                input: { status: "archived" },
                visibleWhen: { field: "status", op: "eq", value: "active" },
              },
              {
                label: "Restore",
                input: { status: "active" },
                visibleWhen: { field: "status", op: "eq", value: "archived" },
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { status: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    const cell = page.elementLocator(cellOf("1", "status"));

    await expect.element(cell.getByRole("button", { name: "Archive" })).toBeVisible();
    expect(cell.getByRole("button", { name: "Restore" }).query()).toBeNull();
    await act(() => screen.getByRole("button", { name: "Actions for Product 1" }).click());
    expect(page.getByRole("menuitem", { name: "Archive" }).query()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await act(() => cell.getByRole("button", { name: "Archive" }).click());

    await expect.poll(() => sent).toEqual([{ status: "archived" }]);
  });

  it("should_give_cell_actions_of_an_unknown_field_their_own_column", async () => {
    const admin = createTestAdmin(
      [
        lumen.list("products", [product(1), product(2, { status: "archived" })]),
        lumen.list("categories", []),
      ],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [
              {
                label: "Archive",
                input: { status: "archived" },
                visibleWhen: { field: "status", op: "eq", value: "active" },
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { decision: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();

    await expect.element(page.getByRole("columnheader", { name: "Decision" })).toBeVisible();
    const decision = page.elementLocator(cellOf("1", "decision"));
    await expect.element(decision.getByRole("button", { name: "Archive" })).toBeVisible();
    expect(cellOf("2", "decision").textContent).toBe("");
  });

  it("should_keep_numbers_at_the_cell_end_when_another_field_has_cell_actions", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { status: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    const cell = cellOf("1", "price");
    const text = [...cell.querySelectorAll("*")].findLast(
      (element) => element.children.length === 0 && element.textContent !== "",
    );

    const gap = cell.getBoundingClientRect().right - (text?.getBoundingClientRect().right ?? 0);

    expect(gap).toBeCloseTo(Number.parseFloat(getComputedStyle(cell).paddingInlineEnd), 0);
  });

  it("should_end_a_number_and_its_cell_actions_before_the_row_menu", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Reprice", input: { price: 1 } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { price: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    const cell = cellOf("1", "price");
    const button = page.elementLocator(cell).getByRole("button", { name: "Reprice" }).element();

    const gap = cell.getBoundingClientRect().right - button.getBoundingClientRect().right;
    const menu = cell.querySelector<HTMLElement>('[data-slot="row-actions-overlay"]');

    expect(gap).toBeCloseTo(
      Number.parseFloat(getComputedStyle(cell).paddingInlineEnd) + (menu?.offsetWidth ?? 0),
      0,
    );
  });

  it("should_hide_the_action_column_header_and_show_the_action_icon_when_asked", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: {
        products: { decision: { actions: ["products.update"], header: false, icon: "approval" } },
      },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();

    const header = page.getByRole("columnheader", { name: "Decision" });
    await expect.element(header).toBeInTheDocument();
    expect(header.element().querySelector('[data-slot="header-label"]')?.className).toContain(
      "sr-only",
    );
    const button = page.elementLocator(cellOf("1", "decision")).getByRole("button", {
      name: "Archive",
    });
    await expect.element(button).toBeVisible();
    expect(button.element().querySelector("svg")).not.toBeNull();
  });

  it("should_draw_a_cell_action_icon_on_the_icon_scale", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { decision: { actions: ["products.update"], icon: "approval" } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    const button = page.elementLocator(cellOf("1", "decision")).getByRole("button", {
      name: "Archive",
    });
    await expect.element(button).toBeVisible();

    const icon = button.element().querySelector("svg")?.getBoundingClientRect();

    expect(icon?.width).toBeGreaterThanOrEqual(ICON_MIN_PX);
    expect(icon?.height).toBeGreaterThanOrEqual(ICON_MIN_PX);
  });

  it("should_start_an_action_column_button_at_the_cell_text_inset", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { decision: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    const cell = cellOf("1", "decision");
    const button = page.elementLocator(cell).getByRole("button", { name: "Archive" }).element();

    const inset = button.getBoundingClientRect().left - cell.getBoundingClientRect().left;

    expect(inset).toBe(Number.parseFloat(getComputedStyle(cell).paddingInlineStart));
  });

  it("should_append_an_action_column_to_a_view_that_lists_its_columns", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        resources: {
          products: {
            views: [
              {
                id: "named",
                resource: "products",
                name: "Named",
                scope: "global",
                isDefault: true,
                query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 25 } },
                columns: ["name", "status"],
              },
            ],
          },
        },
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { decision: { actions: ["products.update"] } } },
    });
    await expect.element(screen.getByText("Product 1")).toBeVisible();

    await expect.element(page.getByRole("columnheader", { name: "Decision" })).toBeVisible();
    await expect
      .element(
        page.elementLocator(cellOf("1", "decision")).getByRole("button", { name: "Archive" }),
      )
      .toBeVisible();
  });

  it("should_keep_an_action_column_on_phone_cards", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      viewport: { width: 390, height: 900 },
      fields: { products: { decision: { actions: ["products.update"] } } },
    });

    await expect.element(screen.getByText("Product 1")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Archive" })).toBeVisible();
  });

  it("should_lead_a_phone_card_action_value_with_its_button", async () => {
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      viewport: { width: 390, height: 900 },
      fields: { products: { decision: { actions: ["products.update"] } } },
    });
    const button = screen.getByRole("button", { name: "Archive" });
    await expect.element(button).toBeVisible();
    const group = button.element().closest("[data-slot=cell-action-group]");
    const value = group?.parentElement;

    expect(group?.getBoundingClientRect().left).toBe(value?.getBoundingClientRect().left);
  });

  it("should_stack_a_cell_button_under_its_value_instead_of_cutting_the_value", async () => {
    const narrow = "72px";
    const admin = createTestAdmin(
      [lumen.list("products", [product(1)]), lumen.list("categories", [])],
      {
        operations: {
          "products.update": {
            placement: ["row"],
            variants: [{ label: "Archive", input: { status: "archived" } }],
          },
        },
      },
    );
    const { screen } = await renderShell("/products", {
      admin,
      fields: { products: { price: { actions: ["products.update"] } } },
    });
    const button = screen.getByRole("button", { name: "Archive" });
    await expect.element(button).toBeVisible();
    const cell = cellOf("1", "price");
    const index = [...(cell.parentElement?.children ?? [])].indexOf(cell);
    const col = cell.closest("table")?.querySelectorAll("col")[index];
    col?.style.setProperty("inline-size", narrow);
    col?.style.setProperty("width", narrow);

    const value = cell.querySelector<HTMLElement>("[data-slot=cell-actions] > :first-child");
    await expect
      .poll(() => button.element().getBoundingClientRect().top)
      .toBeGreaterThanOrEqual(value?.getBoundingClientRect().bottom ?? Infinity);
    expect(value?.scrollWidth).toBeLessThanOrEqual(value?.clientWidth ?? 0);
  });

  it("should_show_the_answer_with_a_copy_button", async () => {
    const share = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json({ data: { link: "https://shop.example.test/r/22" } }),
    );
    const { screen } = await orderPage([share], {
      operations: {
        "orders.refund": { input: { amount: "1", reason: "x" }, result: { path: "data.link" } },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();

    const result = page.getByRole("dialog");
    await expect.element(result.getByText("https://shop.example.test/r/22")).toBeVisible();
    await expect.element(result.getByRole("button", { name: "Copy" })).toBeVisible();
    await expect
      .element(result.getByRole("link", { name: "Open" }))
      .toHaveAttribute("href", "https://shop.example.test/r/22");
  });

  it("should_explain_a_conflict_with_the_configured_copy", async () => {
    const conflict = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json({ message: "Conflict" }, { status: 409 }),
    );
    const { screen } = await orderPage([conflict], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          errors: { "409": "Order {id} was already refunded. Refresh the page." },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();

    await expect
      .element(page.getByText("Order 22 was already refunded. Refresh the page.").first())
      .toBeVisible();
  });

  it("should_word_a_failure_with_the_action_label_and_the_server_message", async () => {
    const refused = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json({ message: "The order is still open." }, { status: 422 }),
    );
    const { screen } = await orderPage([refused], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          variants: [{ label: "Partial refund", input: { amount: "1" } }],
          errors: { "422": "{$label} not started: {$message}" },
        },
      },
    });

    await screen.getByRole("button", { name: "Partial refund" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Partial refund" }).click();

    await expect
      .element(page.getByText("Partial refund not started: The order is still open.").first())
      .toBeVisible();
  });

  it("should_fill_the_confirm_text_from_the_record", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          confirm: { title: "Refund order {id}?", body: "Note: {notes}" },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();

    const confirm = screen.getByRole("alertdialog");
    await expect.element(confirm.getByText("Refund order 22?")).toBeVisible();
    await expect.element(confirm.getByText("Note: Late delivery")).toBeVisible();
  });

  it("should_name_the_confirm_button_from_the_confirm_copy", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          confirm: { title: "Refund order {id}?", submit: "Refund order {id}" },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();

    await expect
      .element(screen.getByRole("alertdialog").getByRole("button", { name: "Refund order 22" }))
      .toBeVisible();
  });

  it("should_disable_an_action_whose_rule_matches_the_record", async () => {
    const { screen } = await orderPage([], {
      operations: { "orders.refund": { disabledWhen: { field: "id", op: "eq", value: 22 } } },
    });

    await expect.element(screen.getByRole("button", { name: "Refund" })).toBeDisabled();
  });

  it("should_ask_for_a_second_id_picked_from_another_resource", async () => {
    const sent: unknown[] = [];
    const refund = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, ({ params }) => {
      sent.push(params.id);
      return HttpResponse.json({ data: order(22) });
    });
    const { screen } = await orderPage([refund, lumen.list("customers", [customer(5)])], {
      operations: {
        "orders.refund": {
          input: { amount: "1", reason: "x" },
          params: { order: { resource: "customers" } },
        },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Order/)).toBeVisible();
  });
});

describe("record copy", () => {
  it("should_name_the_effects_in_the_delete_confirmation", async () => {
    const { screen } = await productsPage([], {
      resources: { products: { confirmDelete: { body: "Product {id} leaves every order view." } } },
    });
    await userEvent.hover(document.querySelector('tr[data-row-id="1"]') ?? document.body);
    await screen.getByRole("button", { name: "Actions for Product 1" }).click();

    await screen.getByRole("menuitem", { name: "Delete" }).click();

    await expect
      .element(screen.getByRole("alertdialog").getByText("Product 1 leaves every order view."))
      .toBeVisible();
  });

  it("should_name_the_delete_button_from_the_delete_copy", async () => {
    const { screen } = await productsPage([], {
      resources: { products: { confirmDelete: { submit: "Remove product" } } },
    });
    await userEvent.hover(document.querySelector('tr[data-row-id="1"]') ?? document.body);
    await screen.getByRole("button", { name: "Actions for Product 1" }).click();

    await screen.getByRole("menuitem", { name: "Delete" }).click();

    await expect
      .element(screen.getByRole("alertdialog").getByRole("button", { name: "Remove product" }))
      .toBeVisible();
  });

  it("should_offer_no_duplicate_when_the_resource_turns_it_off", async () => {
    const admin = createTestAdmin(
      [lumen.list("orders", [order(22)]), lumen.list("customers", [])],
      { resources: { orders: { operations: { duplicate: false } } } },
    );
    const { screen } = await renderShell("/orders", { admin });
    await expect.element(screen.getByText("#22")).toBeVisible();
    await userEvent.hover(document.querySelector('tr[data-row-id="22"]') ?? document.body);
    await screen.getByRole("button", { name: "Actions for #22" }).click();

    await expect.element(screen.getByRole("menuitem", { name: "Open preview" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Duplicate" }).query()).toBeNull();
  });
});

describe("reordering rows", () => {
  it("should_send_the_new_order_when_a_row_moves_down", async () => {
    const sent: unknown[] = [];
    const reorder = http.post(`${LUMEN_BASE_URL}/products/reindex`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: {} });
    });
    const { screen } = await productsPage([reorder], {
      resources: {
        products: {
          reorder: { strategy: "positions", operation: "products.reindex", param: "ids" },
        },
      },
    });
    await userEvent.hover(document.querySelector('tr[data-row-id="1"]') ?? document.body);
    await screen.getByRole("button", { name: "Actions for Product 1" }).click();

    expect(screen.getByRole("menuitem", { name: "Move up" }).query()).toBeNull();
    await screen.getByRole("menuitem", { name: "Move down" }).click();

    await expect.poll(() => sent).toEqual([{ ids: [2, 1, 3] }]);
  });

  it("should_drag_a_row_with_the_keyboard_and_send_the_order_it_was_dropped_in", async () => {
    const sent: unknown[] = [];
    const reorder = http.post(`${LUMEN_BASE_URL}/products/reindex`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: {} });
    });
    const { screen } = await productsPage([reorder], {
      resources: {
        products: {
          reorder: { strategy: "positions", operation: "products.reindex", param: "ids" },
        },
      },
    });
    await userEvent.hover(document.querySelector('tr[data-row-id="1"]') ?? document.body);
    const handle = screen.getByRole("button", { name: "Drag Product 1 to reorder" });
    await expect.element(handle).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);

    handle.element().focus();
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard(" ");

    await expect.poll(() => sent).toEqual([{ ids: [2, 1, 3] }]);
    await expect
      .poll(() =>
        [...document.querySelectorAll<HTMLElement>("tr[data-row-id]")].map(
          (row) => row.dataset.rowId,
        ),
      )
      .toEqual(["2", "1", "3"]);
  });
});

describe("embedded items", () => {
  const itemText = { nullable: false, readOnly: true, required: false } as const;

  function usagesAdmin(itemLabel: string) {
    return createTestAdmin(
      [
        lumen.record("orders", () => order(22, { usages: [{ id: 5, title: "Ads" }] })),
        lumen.list("orders", [order(22)]),
      ],
      {
        resources: {
          orders: {
            fields: {
              usages: {
                type: "list",
                label: "Service assignments & activity",
                items: {
                  ...itemText,
                  name: "usage",
                  type: "object",
                  fields: [
                    { ...itemText, name: "id", type: "integer", label: "Id" },
                    { ...itemText, name: "title", type: "string", label: "Title" },
                  ],
                  label: itemLabel,
                },
                itemOperations: { create: "orders.refund" },
              },
            },
          },
        },
      },
    );
  }

  it("should_name_the_add_button_after_the_item_when_the_items_have_a_label", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: usagesAdmin("Assignment"),
    });

    await expect.element(screen.getByRole("button", { name: "Add assignment" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Add to/ }).elements()).toHaveLength(0);
  });

  it("should_title_the_add_dialog_after_the_item", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: usagesAdmin("Assignment"),
    });
    await screen.getByRole("button", { name: "Add assignment" }).click();

    await expect
      .element(screen.getByRole("dialog").getByRole("heading", { name: "Add assignment" }))
      .toBeVisible();
  });

  it("should_offer_a_plain_add_item_when_the_items_have_no_own_label", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: usagesAdmin("Item"),
    });

    await expect.element(screen.getByRole("button", { name: "Add item" })).toBeVisible();
  });

  it("should_remove_an_item_of_the_record_through_its_own_operation", async () => {
    const sent: string[] = [];
    const remove = http.delete(`${LUMEN_BASE_URL}/products/:product/tags/:tag`, ({ params }) => {
      sent.push(`${String(params.product)}/${String(params.tag)}`);
      return new HttpResponse(null, { status: 204 });
    });
    const tasks = [{ id: 5, title: "Call the courier" }];
    const text = { nullable: false, readOnly: true, required: false } as const;
    const admin = createTestAdmin(
      [
        remove,
        lumen.record("orders", () => order(22, { tasks })),
        lumen.list("orders", [order(22)]),
      ],
      {
        resources: {
          orders: {
            fields: {
              tasks: {
                type: "list",
                label: "Tasks",
                items: {
                  ...text,
                  name: "tasks",
                  type: "object",
                  label: "Task",
                  fields: [
                    { ...text, name: "id", type: "integer", label: "Id" },
                    { ...text, name: "title", type: "string", label: "Title" },
                  ],
                },
                itemOperations: { delete: "products.tags.destroy" },
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/orders/22", { admin });

    await expect.poll(() => document.querySelector('[data-slot="item-actions"]')).not.toBeNull();
    await act(() =>
      userEvent.click(
        document.querySelector('[data-slot="item-actions"] button[aria-label="Delete"]') ??
          document.body,
      ),
    );
    await screen.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

    await expect.poll(() => sent).toEqual(["22/5"]);
  });
});
