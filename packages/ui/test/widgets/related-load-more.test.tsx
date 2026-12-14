import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PAGE_SIZE = 2;
const NEXT = "after-2";
const FAILED = 500;

function customerPage(fail: () => boolean, end?: string) {
  const orders = http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    if (params.get("cursor") !== NEXT)
      return HttpResponse.json({
        data: [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })],
        next_cursor: NEXT,
      });
    return fail()
      ? HttpResponse.json({ message: "Down" }, { status: FAILED })
      : HttpResponse.json({ data: [order(3, { customer_id: 4 })], next_cursor: null });
  });
  return renderShell("/customers/4?tab=orders", {
    admin: createTestAdmin(
      [
        lumen.record("customers", () => customer(4)),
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
    lists: { orders: { paging: "more", ...(end === undefined ? {} : { end }) } },
    records: {
      customers: {
        shape: "standard",
        tabs: [
          { id: "about", label: "About" },
          { id: "orders", label: "Purchases", items: ["orders"] },
        ],
      },
    },
  });
}

const rows = () =>
  document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length;

describe("a related cursor list that loads more", () => {
  it("should_append_the_next_page_and_then_say_the_end", async () => {
    const { screen } = await customerPage(() => false, "End of the log");
    await expect.poll(rows).toBe(PAGE_SIZE);
    expect(document.querySelector('[data-slot="related-pager"]')).toBeNull();

    await screen.getByRole("button", { name: "Load more" }).click();

    await expect.poll(rows).toBe(PAGE_SIZE + 1);
    await expect.element(screen.getByText("End of the log")).toBeVisible();
    expect(screen.getByRole("button", { name: "Load more" }).query()).toBeNull();
  });

  it("should_keep_the_loaded_rows_and_offer_a_retry_when_the_next_page_fails", async () => {
    let failing = true;
    const { screen } = await customerPage(() => failing);
    await expect.poll(rows).toBe(PAGE_SIZE);

    await screen.getByRole("button", { name: "Load more" }).click();

    await expect.element(screen.getByText("Couldn’t load more")).toBeVisible();
    expect(rows()).toBe(PAGE_SIZE);
    failing = false;
    await screen.getByRole("button", { name: "Try again" }).click();
    await expect.poll(rows).toBe(PAGE_SIZE + 1);
    await expect.element(screen.getByText("End of the list")).toBeVisible();
  });
});

function ordersPage(fail: () => boolean) {
  const orders = http.get(`${LUMEN_BASE_URL}/orders`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    if (params.get("cursor") !== NEXT)
      return HttpResponse.json({ data: [order(1), order(2)], next_cursor: NEXT });
    return fail()
      ? HttpResponse.json({ message: "Down" }, { status: FAILED })
      : HttpResponse.json({ data: [order(3)], next_cursor: null });
  });
  return renderShell("/orders", {
    admin: createTestAdmin([orders, lumen.list("customers", [customer(1)])], {
      resources: {
        orders: {
          listing: {
            page: { kind: "cursor", afterParam: "cursor", firstParam: "limit" },
            nextCursor: "next_cursor",
          },
        },
      },
    }),
    lists: { orders: { paging: "more", end: "End of the log" } },
  });
}

const listRows = () => document.querySelectorAll('tr[data-slot="row"]').length;

describe("a cursor list page that loads more", () => {
  it("should_say_the_end_and_retry_a_failed_next_page", async () => {
    let failing = true;
    const { screen } = await ordersPage(() => failing);
    await expect.poll(listRows).toBe(PAGE_SIZE);

    await screen.getByRole("button", { name: "Load more" }).click();

    await expect.element(screen.getByText("Couldn’t load more")).toBeVisible();
    expect(listRows()).toBe(PAGE_SIZE);
    failing = false;
    await screen.getByRole("button", { name: "Try again" }).click();
    await expect.poll(listRows).toBe(PAGE_SIZE + 1);
    await expect.element(screen.getByText("End of the log")).toBeVisible();
  });
});
