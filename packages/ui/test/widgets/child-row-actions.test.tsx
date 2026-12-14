import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import type { FieldSettings, FormSettings } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const NOTE_ID = 5;
const NOTE = { id: NOTE_ID, body: "Leave at the door", pinned: false };
const READER = { id: 9, name: "Ann", email: "ann@example.test", vip: true };
const NOTE_MENU = `Actions for #${String(NOTE_ID)}`;
const PLAN = { id: "3f2b9c1e-8a4d-4e6f-9b2a-1c5d7e9f0a3b", name: "Gift wrap" };

type Spec = typeof lumenStoreSpec;

function ok(schema: Readonly<Record<string, unknown>>) {
  return { "200": { description: "OK", content: { "application/json": { schema } } } };
}

function notesSpec(): Spec {
  const spec = structuredClone(lumenStoreSpec) as unknown as { paths: Record<string, unknown> };
  const note = {
    type: "object",
    properties: { id: { type: "integer" }, body: { type: "string" }, pinned: { type: "boolean" } },
    required: ["id", "body"],
  };
  const reader = {
    type: "object",
    properties: {
      id: { type: "integer" },
      name: { type: "string" },
      email: { type: "string" },
      vip: { type: "boolean" },
    },
    required: ["id", "name"],
  };
  const orderParam = { name: "order", in: "path", required: true, schema: { type: "integer" } };
  const noteParam = { name: "note", in: "path", required: true, schema: { type: "integer" } };
  const list = (items: unknown) =>
    ok({ type: "object", properties: { data: { type: "array", items } } });
  spec.paths["/orders/{order}/notes"] = {
    get: { operationId: "orders.notes.index", parameters: [orderParam], responses: list(note) },
  };
  spec.paths["/orders/{order}/notes/{note}"] = {
    patch: {
      operationId: "orders.notes.update",
      parameters: [orderParam, noteParam],
      requestBody: {
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { body: { type: "string" } },
              required: ["body"],
            },
          },
        },
      },
      responses: ok({ type: "object", properties: { data: note } }),
    },
  };
  spec.paths["/orders/{order}/notes/clear"] = {
    post: {
      operationId: "orders.notes.clear",
      parameters: [orderParam],
      responses: ok({ type: "object", properties: { cleared: { type: "integer" } } }),
    },
  };
  spec.paths["/orders/{order}/notes/{note}/pin"] = {
    post: {
      operationId: "orders.notes.pin",
      parameters: [orderParam, noteParam],
      responses: ok({ type: "object", properties: { data: note } }),
    },
  };
  spec.paths["/orders/{order}/notes/{note}/readers"] = {
    get: {
      operationId: "orders.notes.readers",
      parameters: [orderParam, noteParam],
      responses: list(reader),
    },
  };
  return spec as unknown as Spec;
}

function plansSpec(): Spec {
  const spec = structuredClone(lumenStoreSpec) as unknown as { paths: Record<string, unknown> };
  const plan = {
    type: "object",
    properties: { id: { type: "string", format: "uuid" }, name: { type: "string" } },
    required: ["id", "name"],
  };
  const orderParam = { name: "order", in: "path", required: true, schema: { type: "integer" } };
  const planParam = { name: "plan", in: "path", required: true, schema: { type: "string" } };
  spec.paths["/orders/{order}/plans"] = {
    get: {
      operationId: "orders.plans.index",
      parameters: [orderParam],
      responses: ok({ type: "object", properties: { data: { type: "array", items: plan } } }),
    },
  };
  spec.paths["/orders/{order}/plans/{plan}/renew"] = {
    post: {
      operationId: "orders.plans.renew",
      parameters: [orderParam, planParam],
      responses: ok({ type: "object", properties: { data: plan } }),
    },
  };
  return spec as unknown as Spec;
}

const PRODUCT = { id: 4, slug: "harbor-shelf", name: "Harbor shelf" };
const BUYER = { member_id: 3, name: "Bo" };

function shelvesSpec(): Spec {
  const spec = structuredClone(lumenStoreSpec) as unknown as { paths: Record<string, unknown> };
  const orderParam = { name: "order", in: "path", required: true, schema: { type: "integer" } };
  const productParam = {
    name: "product",
    in: "path",
    required: true,
    description: "The product slug",
    schema: { type: "string" },
  };
  const list = (items: unknown) =>
    ok({ type: "object", properties: { data: { type: "array", items } } });
  const summary = {
    type: "object",
    properties: { id: { type: "integer" }, slug: { type: "string" }, name: { type: "string" } },
    required: ["id", "slug", "name"],
  };
  spec.paths["/orders/{order}/shelves"] = {
    get: {
      operationId: "orders.shelves.index",
      parameters: [orderParam],
      responses: list({
        type: "object",
        properties: { product_summary: summary, sales: { type: "integer" } },
        required: ["product_summary"],
      }),
    },
  };
  spec.paths["/orders/{order}/shelves/{product}/buyers"] = {
    get: {
      operationId: "orders.shelves.buyers",
      parameters: [orderParam, productParam],
      responses: list({
        type: "object",
        properties: { member_id: { type: "integer" }, name: { type: "string" } },
        required: ["member_id", "name"],
      }),
    },
  };
  return spec as unknown as Spec;
}

function orderPage(
  sent: string[],
  overrides: ConfigOverrides = {},
  fields: FieldSettings | undefined = undefined,
  forms: Readonly<Record<string, FormSettings>> | undefined = undefined,
  note: typeof NOTE = NOTE,
) {
  const admin = createTestAdmin(
    [
      lumen.record("orders", () => order(ORDER_ID)),
      lumen.list("orders", [order(ORDER_ID)]),
      http.get(`${LUMEN_BASE_URL}/orders/:order/notes`, () => HttpResponse.json({ data: [note] })),
      http.get(`${LUMEN_BASE_URL}/orders/:order/notes/:note/readers`, ({ params }) => {
        sent.push(`GET readers ${String(params.order)}/${String(params.note)}`);
        return HttpResponse.json({ data: [READER] });
      }),
      http.post(`${LUMEN_BASE_URL}/orders/:order/notes/clear`, ({ params }) => {
        sent.push(`POST clear ${String(params.order)}`);
        return HttpResponse.json({ cleared: 1 });
      }),
      http.post(`${LUMEN_BASE_URL}/orders/:order/notes/:note/pin`, ({ params }) => {
        sent.push(`POST pin ${String(params.order)}/${String(params.note)}`);
        return HttpResponse.json({ data: { ...NOTE, pinned: true } });
      }),
      http.patch(`${LUMEN_BASE_URL}/orders/:order/notes/:note`, async ({ params, request }) => {
        sent.push(
          `PATCH ${String(params.order)}/${String(params.note)} ${JSON.stringify(await request.json())}`,
        );
        return HttpResponse.json({ data: NOTE });
      }),
    ],
    overrides,
    {},
    notesSpec(),
  );
  return renderShell(`/orders/${ORDER_ID}`, {
    admin,
    ...(fields === undefined ? {} : { fields }),
    ...(forms === undefined ? {} : { forms }),
  });
}

afterEach(clearToasts);

describe("list actions of a related list", () => {
  it("should_offer_the_child_list_action_and_run_it_for_the_parent", async () => {
    const sent: string[] = [];
    const { screen } = await orderPage(sent, {
      operations: {
        "orders.notes.clear": {
          label: "Clear notes",
          resource: "orders-notes",
          placement: ["list"],
        },
      },
    });
    const button = screen.getByRole("button", { name: "Clear notes" });
    await expect.element(button).toBeVisible();
    expect(button.element().closest('[data-slot="related-list"]')).not.toBeNull();
    await button.click();
    const confirm = screen.getByRole("dialog").getByRole("button", { name: "Clear notes" });
    if (confirm.query() !== null) await confirm.click();

    await expect.poll(() => sent).toEqual([`POST clear ${String(ORDER_ID)}`]);
  });
});

describe("names of child row menus", () => {
  it("should_name_the_row_menu_by_the_child_title", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => order(ORDER_ID)),
        lumen.list("orders", [order(ORDER_ID)]),
        http.get(`${LUMEN_BASE_URL}/orders/:order/plans`, () =>
          HttpResponse.json({ data: [PLAN] }),
        ),
      ],
      {},
      {},
      plansSpec(),
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await expect
      .element(screen.getByRole("button", { name: `Actions for ${PLAN.name}` }))
      .toBeVisible();
  });

  it("should_name_the_row_menu_by_the_id_name_without_a_title", async () => {
    const { screen } = await orderPage([]);

    await expect.element(screen.getByRole("button", { name: NOTE_MENU })).toBeVisible();
  });
});

describe("actions on child rows with two ids", () => {
  it("should_run_a_child_action_with_the_parent_and_row_ids", async () => {
    const sent: string[] = [];
    const { screen } = await orderPage(sent);

    await screen.getByRole("button", { name: NOTE_MENU }).click();
    await screen.getByRole("menuitem", { name: /Pin/ }).click();

    await expect.poll(() => sent).toEqual([`POST pin ${String(ORDER_ID)}/${String(NOTE_ID)}`]);
  });

  it("should_edit_a_child_without_its_own_read_in_a_prefilled_dialog", async () => {
    const sent: string[] = [];
    const { screen } = await orderPage(sent);

    await screen.getByRole("button", { name: NOTE_MENU }).click();
    await screen.getByRole("menuitem", { name: "Edit" }).click();
    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Body/)).toHaveValue(NOTE.body);
    await dialog.getByLabelText(/^Body/).fill("Ring twice");
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect
      .poll(() => sent)
      .toEqual([`PATCH ${String(ORDER_ID)}/${String(NOTE_ID)} {"body":"Ring twice"}`]);
  });

  it("should_show_a_nested_list_of_a_child_row_as_a_list", async () => {
    const sent: string[] = [];
    const { screen } = await orderPage(sent);

    await screen.getByRole("button", { name: NOTE_MENU }).click();
    await screen.getByRole("menuitem", { name: /Readers/ }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByText(READER.name)).toBeVisible();
    expect(sent).toEqual([`GET readers ${String(ORDER_ID)}/${String(NOTE_ID)}`]);
  });
});

describe("nested lists opened from a cell", () => {
  it("should_open_the_nested_list_named_by_a_field_from_its_cell", async () => {
    const sent: string[] = [];
    const { screen } = await orderPage(
      sent,
      {},
      { "orders-notes": { body: { opens: "readers" } } },
    );

    await screen.getByRole("button", { name: NOTE.body }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByText(READER.name)).toBeVisible();
    expect(sent).toEqual([`GET readers ${String(ORDER_ID)}/${String(NOTE_ID)}`]);
  });

  it("should_show_the_columns_the_nested_relation_names_in_its_dialog", async () => {
    const sent: string[] = [];
    const { screen } = await orderPage(
      sent,
      { resources: { "orders-notes": { relations: { readers: { columns: ["name", "vip"] } } } } },
      { "orders-notes": { body: { opens: "readers" } } },
    );

    await screen.getByRole("button", { name: NOTE.body }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByRole("columnheader", { name: "Vip" })).toBeVisible();
    expect(dialog.getByRole("columnheader", { name: "Email" }).query()).toBeNull();
  });

  it("should_draw_an_opening_cell_as_a_button_sized_to_its_text", async () => {
    const { screen } = await orderPage([], {}, { "orders-notes": { body: { opens: "readers" } } });

    const button = screen.getByRole("button", { name: NOTE.body });
    await expect.element(button).toBeVisible();
    const label = button.element();
    expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    expect(label.className).toContain("border");
  });
});

describe("nested lists of rows keyed by an embedded record", () => {
  it("should_fill_the_row_param_from_the_row_field_and_not_its_key", async () => {
    const sent: string[] = [];
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => order(ORDER_ID)),
        lumen.list("orders", [order(ORDER_ID)]),
        http.get(`${LUMEN_BASE_URL}/orders/:order/shelves`, () =>
          HttpResponse.json({ data: [{ product_summary: PRODUCT, sales: 2 }] }),
        ),
        http.get(`${LUMEN_BASE_URL}/orders/:order/shelves/:product/buyers`, ({ params }) => {
          sent.push(`GET buyers ${String(params.order)}/${String(params.product)}`);
          return HttpResponse.json({ data: [BUYER] });
        }),
      ],
      {},
      {},
      shelvesSpec(),
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, { admin });

    await screen.getByRole("button", { name: /^Actions for/ }).click();
    await screen.getByRole("menuitem", { name: /Buyers/ }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByText(BUYER.name)).toBeVisible();
    expect(sent).toEqual([`GET buyers ${String(ORDER_ID)}/${PRODUCT.slug}`]);
  });
});

describe("child rows that open their edit form", () => {
  const FORMS: Readonly<Record<string, FormSettings>> = {
    "orders-notes": {
      open: "edit",
      copy: { edit: { title: "Edit {body}", description: "{order_line}" } },
    },
  };

  it("should_open_the_edit_dialog_with_its_copy_when_a_row_is_opened", async () => {
    const sent: string[] = [];
    const { screen, router } = await orderPage(
      sent,
      {
        resources: {
          "orders-notes": {
            fields: {
              order_line: {
                type: "string",
                label: "Order line",
                readOnly: true,
                derive: { template: "Note on order {$parent.id}" },
              },
            },
          },
        },
      },
      undefined,
      FORMS,
    );
    const path = router.state.location.pathname;

    await screen.getByText(NOTE.body, { exact: true }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByRole("heading", { name: `Edit ${NOTE.body}` })).toBeVisible();
    await expect.element(dialog.getByText(`Note on order ${String(ORDER_ID)}`)).toBeVisible();
    await expect.element(dialog.getByLabelText(/^Body/)).toHaveValue(NOTE.body);
    expect(router.state.location.pathname).toBe(path);
  });

  it("should_word_the_menu_edit_dialog_with_the_edit_copy", async () => {
    const { screen } = await orderPage([], {}, undefined, FORMS);

    await screen.getByRole("button", { name: NOTE_MENU }).click();
    await screen.getByRole("menuitem", { name: "Edit" }).click();

    await expect
      .element(screen.getByRole("dialog").getByRole("heading", { name: `Edit ${NOTE.body}` }))
      .toBeVisible();
  });

  it("should_show_a_stored_template_in_the_edit_copy_as_typed", async () => {
    const typed = "{secret}";
    const { screen } = await orderPage(
      [],
      {
        resources: {
          "orders-notes": {
            fields: {
              secret: {
                type: "string",
                label: "Secret",
                readOnly: true,
                derive: { template: "classified {id}" },
              },
            },
          },
        },
      },
      undefined,
      {
        "orders-notes": {
          open: "edit",
          copy: { edit: { title: "{body}", description: "{body}", submit: "{body}" } },
        },
      },
      { ...NOTE, body: typed },
    );

    await screen.getByText(typed, { exact: true }).click();

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByRole("heading", { name: typed })).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: typed })).toBeVisible();
    expect(dialog.element().textContent).not.toContain("classified");
  });
});

describe("child row actions beside a trailing cell action", () => {
  it("should_keep_the_row_menu_clear_of_an_action_in_the_last_column", async () => {
    const long = {
      ...NOTE,
      body: "Leave the parcel with the neighbor at number twelve ".repeat(6),
    };
    await orderPage(
      [],
      {},
      { "orders-notes": { pinned: { actions: ["orders.notes.pin"] } } },
      undefined,
      long,
    );
    const button = page.getByRole("button", { name: "Pin" });
    await expect.element(button).toBeVisible();
    const overlay = () =>
      button.element().closest("tr")?.querySelector('[data-slot="row-actions-overlay"]');

    await userEvent.hover(page.getByText(long.body.trim()));
    await expect.poll(() => getComputedStyle(overlay() ?? document.body).opacity).toBe("1");

    const box = button.element().getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect(button.element().contains(hit)).toBe(true);
  });
});
