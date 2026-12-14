import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { lintRendered } from "../visual-lint";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

type Spec = typeof lumenStoreSpec;

const ORDER_ID = 22;
const OPEN = { id: 1, label: "Front door", allowlist: [], revoked: false };
const CLOSED = { id: 2, label: "Back door", allowlist: ["203.0.113.7"], revoked: true };

function passesSpec(): Spec {
  const spec = structuredClone(lumenStoreSpec) as unknown as { paths: Record<string, unknown> };
  const pass = {
    type: "object",
    properties: {
      id: { type: "integer" },
      label: { type: "string" },
      allowlist: { type: "array", items: { type: "string" } },
      revoked: { type: "boolean" },
    },
    required: ["id", "label", "allowlist", "revoked"],
  };
  spec.paths["/orders/{order}/passes"] = {
    get: {
      operationId: "orders.passes.index",
      parameters: [{ name: "order", in: "path", required: true, schema: { type: "integer" } }],
      responses: {
        "200": {
          description: "OK",
          content: {
            "application/json": {
              schema: { type: "object", properties: { data: { type: "array", items: pass } } },
            },
          },
        },
      },
    },
  };
  return spec as unknown as Spec;
}

function rowOf(label: string): HTMLElement {
  const cell = [...document.querySelectorAll<HTMLElement>("tr[data-row-id]")].find((row) =>
    row.textContent.includes(label),
  );
  if (cell === undefined) throw new Error(`No row for ${label}.`);
  return cell;
}

describe("related lists render like resource lists", () => {
  it("should_show_the_empty_text_of_an_empty_list_and_tone_matching_rows", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => order(ORDER_ID)),
        lumen.list("orders", [order(ORDER_ID)]),
        http.get(`${LUMEN_BASE_URL}/orders/:order/passes`, () =>
          HttpResponse.json({ data: [OPEN, CLOSED] }),
        ),
      ],
      { resources: { "orders-passes": { fields: { allowlist: { emptyText: "Any IP" } } } } },
      {},
      passesSpec(),
    );
    await renderShell(`/orders/${String(ORDER_ID)}`, {
      admin,
      lists: {
        "orders-passes": {
          rowTones: [{ when: { field: "revoked", op: "eq", value: true }, tone: "muted" }],
        },
      },
    });

    await expect.poll(() => document.querySelectorAll("tr[data-row-id]").length).toBe(2);
    expect(rowOf(OPEN.label).textContent).toContain("Any IP");
    expect(rowOf(CLOSED.label).dataset["tone"]).toBe("muted");
    expect(rowOf(OPEN.label).dataset["tone"]).toBeUndefined();
  });
});

const SCROLLS = new Set(["auto", "scroll"]);

function scrollersOf(element: Element): readonly Element[] {
  const found: Element[] = [];
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement)
    if (SCROLLS.has(getComputedStyle(parent).overflowY)) found.push(parent);
  return found;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

async function headerShownAtTheEnd(row: Element): Promise<boolean> {
  await expect
    .poll(() =>
      document.querySelector('[data-slot="related-list"] [role="grid"]')?.getAttribute("aria-busy"),
    )
    .toBeNull();
  for (const scroller of scrollersOf(row)) scroller.scrollTop = scroller.scrollHeight;
  await nextFrame();
  await nextFrame();
  const head = document.querySelector('[data-slot="related-list"] thead th');
  const box = head?.getBoundingClientRect();
  const hit =
    box === undefined
      ? null
      : document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return box !== undefined && box.top >= 0 && hit !== null && head?.contains(hit) === true;
}

describe("a long related list on a record page", () => {
  const MANY_ORDERS = 30;
  const LAPTOP = { width: 1280, height: 800 };

  it("should_keep_the_header_in_view_when_scrolled_to_the_last_row", async () => {
    const orders = Array.from({ length: MANY_ORDERS }, (_, index) =>
      order(index + 1, { customer_id: 4 }),
    );
    await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", orders),
          lumen.list("customers", [customer(4)]),
        ],
        { resources: { customers: { relations: { orders: { pageSize: MANY_ORDERS } } } } },
      ),
      viewport: LAPTOP,
    });
    const rows = () => document.querySelectorAll('[data-slot="related-list"] tbody tr');
    await expect.poll(() => rows().length).toBe(MANY_ORDERS);
    const last = rows()[MANY_ORDERS - 1];
    if (last === undefined) throw new Error("No last row.");

    expect(await headerShownAtTheEnd(last)).toBe(true);
  });
});

describe("a long related list in a record tab", () => {
  const PAGE_SIZE = 30;
  const DESKTOP = { width: 1440, height: 900 };
  const NEXT = "after-30";
  const TABS = {
    customers: {
      shape: "standard" as const,
      tabs: [
        { id: "about", label: "About" },
        { id: "orders", label: "Purchases", items: ["orders"], count: false as const },
      ],
    },
  };

  function ordersOf(count: number) {
    return Array.from({ length: count }, (_, index) => order(index + 1, { customer_id: 4 }));
  }

  async function headerFindings(): Promise<string[]> {
    const rows = () => document.querySelectorAll('[data-slot="related-list"] tbody tr');
    await expect.poll(() => rows().length).toBe(PAGE_SIZE);
    await document.fonts.ready;
    const found = await lintRendered("record", ["scroll.list"]);
    const last = rows()[PAGE_SIZE - 1];
    if (last === undefined) throw new Error("No last row.");
    const atTheEnd = await headerShownAtTheEnd(last);
    return [
      ...found.map((violation) => violation.message),
      ...(atTheEnd ? [] : ["The header is hidden at the end of the page"]),
    ];
  }

  it("should_keep_the_header_in_view_when_the_list_has_numbered_pages", async () => {
    await renderShell("/customers/4?tab=orders", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", ordersOf(PAGE_SIZE * 2)),
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: {
              relations: { orders: { pageSize: PAGE_SIZE, url: { page: "ordersPage" } } },
            },
          },
        },
      ),
      records: TABS,
      viewport: DESKTOP,
    });

    expect(await headerFindings()).toEqual([]);
    expect(document.querySelector('[data-slot="related-pager"]')).not.toBeNull();
  });

  it("should_keep_the_header_in_view_when_the_list_loads_more", async () => {
    const orders = http.get(`${LUMEN_BASE_URL}/orders`, () =>
      HttpResponse.json({ data: ordersOf(PAGE_SIZE), next_cursor: NEXT }),
    );
    const { screen } = await renderShell("/customers/4?tab=orders", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          orders,
          lumen.list("customers", [customer(4)]),
        ],
        {
          resources: {
            customers: { relations: { orders: { pageSize: PAGE_SIZE } } },
            orders: {
              listing: {
                page: { kind: "cursor", afterParam: "cursor", firstParam: "limit" },
                nextCursor: "next_cursor",
              },
            },
          },
        },
      ),
      lists: { orders: { paging: "more" } },
      records: TABS,
      viewport: DESKTOP,
    });

    expect(await headerFindings()).toEqual([]);
    expect(screen.getByRole("button", { name: "Load more" }).query()).not.toBeNull();
  });
});
