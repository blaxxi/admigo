import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { ConfigOverrides } from "@admigo/core";
import { OperationSection } from "../../src";
import type { OperationSectionSource } from "../../src";
import { createTestAdmin, customer, lumenSpecWith, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const CUSTOMER = 4;
const MANY = 130;
const DEFAULT_PER_PAGE = 15;
const NESTED = "customers-purchases";

afterEach(() => cleanup());

function spec() {
  const base = lumenSpecWith({});
  const list: unknown = structuredClone(Reflect.get(Reflect.get(base.paths, "/orders"), "get"));
  if (typeof list !== "object" || list === null) throw new Error("No orders list.");
  Reflect.set(list, "operationId", "customers.orders");
  const parameters: unknown = Reflect.get(list, "parameters");
  Reflect.set(list, "parameters", [
    { name: "customer", in: "path", required: true, schema: { type: "integer" } },
    ...(Array.isArray(parameters) ? parameters : []),
  ]);
  Reflect.set(base.paths, "/customers/{customer}/purchases", { get: list });
  return base;
}

interface Traffic {
  readonly pages: string[];
}

function admin(count: number, traffic: Traffic = { pages: [] }, overrides: ConfigOverrides = {}) {
  const orders = Array.from({ length: count }, (_, index) =>
    order(index + 1, {
      customer_id: CUSTOMER,
      status: index === 0 ? "pending" : "paid",
      total: index + 1,
    }),
  );
  return createTestAdmin(
    [
      lumen.record("customers", () => customer(CUSTOMER, { name: "Ada Park" })),
      lumen.list("customers", [customer(CUSTOMER)]),
      http.get(`${LUMEN_BASE_URL}/customers/:customer/purchases`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        const at = Number(params.get("page") ?? 1);
        const size = Number(params.get("per_page") ?? DEFAULT_PER_PAGE);
        traffic.pages.push(String(at));
        return HttpResponse.json({
          data: orders.slice((at - 1) * size, at * size),
          meta: { total: orders.length, current_page: at, last_page: Math.ceil(count / size) },
        });
      }),
      lumen.list("orders", orders),
    ],
    {
      ...overrides,
      resources: {
        [NESTED]: {
          fields: {
            status: { label: "State", enumLabels: { pending: "Awaiting payment" } },
            customer_id: { filterOps: [] },
          },
          empty: { title: "No orders yet" },
        },
        ...overrides.resources,
      },
    },
    {},
    spec(),
  );
}

const READ: OperationSectionSource = { operation: "customers.orders", label: "Orders placed" };

function section(): HTMLElement | null {
  return document.querySelector(`[data-slot="related-list"][data-relation="${NESTED}"]`);
}

describe("member reads of a related list", () => {
  it("should_render_a_read_of_a_relation_list_with_the_child_field_metadata", async () => {
    await renderShell(`/customers/${String(CUSTOMER)}`, {
      admin: admin(3),
      sections: { customers: { reads: [READ] } },
    });

    await expect.poll(() => section()?.textContent ?? "").toContain("Awaiting payment");
    await expect
      .poll(() => section()?.querySelector('[role="grid"]')?.getAttribute("aria-busy"))
      .toBeNull();
    const list = page.elementLocator(section() ?? document.body);
    await expect.element(list.getByRole("heading", { name: "Orders placed" })).toBeVisible();
    await expect.element(list.getByRole("columnheader", { name: /State/ })).toBeVisible();
    expect(section()?.textContent).not.toContain("pending");
    expect(document.querySelectorAll(`[data-relation="${NESTED}"]`)).toHaveLength(1);
  });

  it("should_page_through_server_pages_of_a_long_read", async () => {
    const traffic: Traffic = { pages: [] };
    await renderShell(`/customers/${String(CUSTOMER)}`, {
      admin: admin(MANY, traffic),
      sections: { customers: { reads: [READ] } },
    });

    await expect.poll(() => section()?.textContent ?? "").toContain("Page 1 of");
    await page.getByRole("button", { name: "Next page" }).click();
    await expect.poll(() => section()?.textContent ?? "").toContain("Page 2 of");
    expect(traffic.pages).toContain("2");
  });

  it("should_show_the_child_empty_copy_for_an_empty_read_when_show_empty_is_set", async () => {
    await renderShell(`/customers/${String(CUSTOMER)}`, {
      admin: admin(0),
      sections: { customers: { reads: [{ ...READ, showEmpty: true }] } },
    });

    await expect.poll(() => section()?.textContent ?? "").toContain("No orders yet");
  });

  it("should_place_a_relation_read_in_a_user_page", async () => {
    await renderShell("/history", {
      admin: admin(3),
      pages: [
        {
          path: "/history",
          label: "History",
          element: <OperationSection resource="customers" id={CUSTOMER} {...READ} />,
        },
      ],
    });

    await expect.poll(() => section()?.textContent ?? "").toContain("Awaiting payment");
  });

  it("should_read_a_relation_of_a_parent_without_a_record_page_by_the_shared_id", async () => {
    await renderShell("/history", {
      admin: admin(
        3,
        { pages: [] },
        {
          resources: {
            customers: { operations: { get: false } },
            [NESTED]: {
              fields: {
                status: { enumLabels: { pending: "Awaiting payment" } },
                customer_id: {
                  relation: { resource: "customers", kind: "belongsTo", key: "email" },
                },
              },
            },
          },
        },
      ),
      pages: [
        {
          path: "/history",
          label: "History",
          element: <OperationSection resource="users" id={CUSTOMER} {...READ} />,
        },
      ],
    });

    await expect.poll(() => section()?.textContent ?? "").toContain("Awaiting payment");
  });

  it("should_show_a_derived_child_field_named_in_the_read_columns", async () => {
    await renderShell(`/customers/${String(CUSTOMER)}`, {
      admin: admin(
        3,
        { pages: [] },
        {
          resources: {
            [NESTED]: {
              fields: {
                customer_id: { filterOps: [] },
                stage: {
                  type: "enum",
                  label: "Stage",
                  enumValues: ["open", "settled"],
                  enumLabels: { open: "Still open", settled: "Settled" },
                  derive: {
                    cases: [
                      { when: { field: "status", op: "eq", value: "pending" }, value: "open" },
                    ],
                    otherwise: "settled",
                  },
                },
              },
            },
          },
        },
      ),
      sections: { customers: { reads: [{ ...READ, columns: ["number", "stage"] }] } },
    });

    await expect.poll(() => section()?.textContent ?? "").toContain("Still open");
    expect(section()?.textContent).toContain("Settled");
  });
});

const GRANT = { id: 31, entitlement: "Pro", active: true };

function grantsSpec() {
  const base = lumenSpecWith({});
  const ok = (schema: unknown) => ({
    "200": { description: "OK", content: { "application/json": { schema } } },
  });
  const customerParam = {
    name: "customer",
    in: "path",
    required: true,
    schema: { type: "integer" },
  };
  const grant = {
    type: "object",
    properties: {
      id: { type: "integer" },
      entitlement: { type: "string" },
      active: { type: "boolean" },
    },
    required: ["id", "entitlement", "active"],
  };
  const account = {
    type: "object",
    properties: { id: { type: "integer" }, plan: { type: "string" } },
    required: ["id", "plan"],
  };
  const list = (items: unknown) =>
    ok({ type: "object", properties: { data: { type: "array", items } } });
  Reflect.set(base.paths, "/accounts", {
    get: { operationId: "accounts.index", responses: list(account) },
  });
  Reflect.set(base.paths, "/accounts/{customer}", {
    get: { operationId: "accounts.show", parameters: [customerParam], responses: ok(account) },
  });
  Reflect.set(base.paths, "/accounts/{customer}/grants", {
    get: {
      operationId: "accounts.grants.index",
      parameters: [customerParam],
      responses: list(grant),
    },
  });
  Reflect.set(base.paths, "/accounts/{customer}/grants/{grant}/revoke", {
    post: {
      operationId: "accounts.grants.revoke",
      parameters: [
        customerParam,
        { name: "grant", in: "path", required: true, schema: { type: "integer" } },
      ],
      responses: ok({ type: "object", properties: { data: grant } }),
    },
  });
  return base;
}

describe("row actions on a member read of another resource's relation", () => {
  it("should_head_an_action_column_without_an_empty_column_menu", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(CUSTOMER, { name: "Ada Park" })),
        lumen.list("customers", [customer(CUSTOMER)]),
        http.get(`${LUMEN_BASE_URL}/accounts/:customer/grants`, () =>
          HttpResponse.json({ data: [GRANT] }),
        ),
      ],
      { operations: { "accounts.grants.revoke": { label: "Revoke", placement: ["row"] } } },
      {},
      grantsSpec(),
    );
    await renderShell(`/customers/${String(CUSTOMER)}`, {
      admin,
      sections: { customers: { reads: [{ operation: "accounts.grants.index", label: "Grants" }] } },
      fields: { "accounts-grants": { revoke: { actions: ["accounts.grants.revoke"] } } },
    });

    const list = () =>
      document.querySelector('[data-slot="related-list"][data-relation="grants"]') ?? document.body;
    await expect.poll(() => list().textContent ?? "").toContain("Pro");
    const header = page.elementLocator(list()).getByRole("columnheader", { name: "Revoke" });
    await expect.element(header).toBeVisible();
    expect(header.getByRole("button").query()).toBeNull();
  });

  it("should_offer_and_run_a_row_action_with_both_ids", async () => {
    const sent: string[] = [];
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(CUSTOMER, { name: "Ada Park" })),
        lumen.list("customers", [customer(CUSTOMER)]),
        http.get(`${LUMEN_BASE_URL}/accounts/:customer/grants`, () =>
          HttpResponse.json({ data: [GRANT] }),
        ),
        http.post(`${LUMEN_BASE_URL}/accounts/:customer/grants/:grant/revoke`, ({ params }) => {
          sent.push(`${String(params.customer)}/${String(params.grant)}`);
          return HttpResponse.json({ data: { ...GRANT, active: false } });
        }),
      ],
      {
        operations: {
          "accounts.grants.revoke": { label: "Revoke", placement: ["row"] },
        },
      },
      {},
      grantsSpec(),
    );
    await renderShell(`/customers/${String(CUSTOMER)}`, {
      admin,
      sections: { customers: { reads: [{ operation: "accounts.grants.index", label: "Grants" }] } },
      fields: { "accounts-grants": { revoke: { actions: ["accounts.grants.revoke"] } } },
    });

    const list = () =>
      document.querySelector('[data-slot="related-list"][data-relation="grants"]') ?? document.body;
    await expect.poll(() => list().textContent ?? "").toContain("Pro");
    await page
      .elementLocator(list())
      .getByRole("row", { name: /Pro/ })
      .getByRole("button", { name: "Revoke" })
      .click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();

    await expect.poll(() => sent).toEqual([`${String(CUSTOMER)}/${String(GRANT.id)}`]);
  });
});
