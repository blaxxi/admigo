import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { RecordLayout } from "../../src";
import { createTestAdmin, customer, order, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { toastTitle } from "../toast";
import { tokenColor } from "../tokens";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const REASON = "Page 3 is wrong";
const PAGE = 3;
const PRODUCT_ID = 5;
const IMAGE_ID = 41;
const PHONE = { width: 390, height: 800 } as const;
const CONFLICT = 409;
const ALREADY = "Already refunded. Reload the order.";
const REFUNDS = {
  "orders.refund": {
    input: { amount: "1" },
    variants: [
      { label: "Refund as late", input: { reason: "late" } },
      { label: "Refund as broken", input: { reason: "broken" } },
      { label: "Refund page {$page.page}", input: { reason: "page" } },
    ],
  },
};

const QUEUED = "Refund of page 3 queued.";

function OutcomeHere({ actions }: { readonly actions?: readonly string[] }) {
  const target = useRef<HTMLDivElement>(null);
  return (
    <>
      <RecordLayout
        resource="orders"
        id={String(ORDER_ID)}
        actionInput={{ page: PAGE }}
        feedback={{ target, ...(actions === undefined ? {} : { actions }) }}
      />
      <div ref={target} data-testid="outcome" />
    </>
  );
}

function barButtons(): readonly string[] {
  return [
    ...document.querySelectorAll('[data-slot="record-action-bar"] [data-slot="button"]'),
  ].flatMap((button) => (button.textContent === "" ? [] : [button.textContent ?? ""]));
}

function handlers(sent: unknown[]): RequestHandler[] {
  return [
    http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
    http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: order(ORDER_ID) });
    }),
    lumen.record("orders", () => order(ORDER_ID)),
    lumen.list("orders", [order(ORDER_ID)]),
  ];
}

describe("record action bar", () => {
  it("should_move_the_record_actions_to_a_bar_with_the_record_status", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([])),
      records: { orders: { actionBar: { status: "Total {total} · {status}" } } },
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await expect.element(bar.getByText("Total $184.50 · Paid")).toBeVisible();
    await expect.element(bar.getByRole("button", { name: "Refund" })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="record-actions"]').length).toBe(1);
    expect(bar.element().querySelector('[data-slot="record-actions"]')).not.toBeNull();
  });

  it("should_send_values_of_the_page_to_a_placed_action", async () => {
    const sent: unknown[] = [];
    const admin = createTestAdmin(handlers(sent), {
      operations: { "orders.refund": { input: { reason: "$page.reason" } } },
    });
    const { screen } = await renderShell("/review", {
      admin,
      pages: [
        {
          path: "/review",
          element: (
            <RecordLayout
              resource="orders"
              id={String(ORDER_ID)}
              actionInput={{ reason: REASON }}
            />
          ),
        },
      ],
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => sent).toEqual([{ amount: 5, reason: REASON }]);
  });

  it("should_show_the_listed_actions_in_order_with_the_named_primary", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: {
        orders: {
          actionBar: {
            actions: ["Refund as broken", "Refund as late"],
            primary: "Refund as broken",
          },
        },
      },
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await expect.element(bar.getByRole("button", { name: "Refund as late" })).toBeVisible();
    expect(barButtons()).toEqual(["Refund as broken", "Refund as late"]);
    expect(
      getComputedStyle(bar.getByRole("button", { name: "Refund as broken" }).element())
        .backgroundColor,
    ).toBe(tokenColor("--primary"));
    await bar.getByRole("button", { name: "More actions" }).click();
    await expect.element(screen.getByRole("menuitem", { name: /^Refund page/ })).toBeVisible();
  });

  it("should_keep_resource_links_in_the_header", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), {
        resources: {
          orders: { links: [{ label: "Open customer", href: "/customers/{customer_id}" }] },
        },
      }),
      records: { orders: { actionBar: {} } },
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await expect.element(bar.getByRole("button", { name: "Refund" })).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Open customer" })).toBeVisible();
    expect(bar.element().textContent).not.toContain("Open customer");
  });

  it("should_fill_page_values_in_action_labels", async () => {
    const { screen } = await renderShell("/review", {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: { orders: { actionBar: { actions: ["Refund page {$page.page}"] } } },
      pages: [
        {
          path: "/review",
          element: (
            <RecordLayout resource="orders" id={String(ORDER_ID)} actionInput={{ page: PAGE }} />
          ),
        },
      ],
    });

    await expect.element(screen.getByRole("button", { name: "Refund page 3" })).toBeVisible();
  });

  it("should_order_the_more_menu_in_labeled_groups_without_copy_items", async () => {
    const { screen } = await renderShell("/review", {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: {
        orders: {
          actionBar: {
            actions: ["Refund as late"],
            menu: [
              { label: "Processing", items: ["Refund page {$page.page}", "Refund as broken"] },
            ],
            copyItems: false,
          },
        },
      },
      pages: [
        {
          path: "/review",
          element: (
            <RecordLayout resource="orders" id={String(ORDER_ID)} actionInput={{ page: PAGE }} />
          ),
        },
      ],
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "More actions" }).click();
    const menu = screen.getByRole("menu");
    await expect.element(menu.getByText("Processing", { exact: true })).toBeVisible();
    const items = [...menu.element().querySelectorAll('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
    expect(items.slice(0, 2)).toEqual(["Refund page 3", "Refund as broken"]);
    expect(items).not.toContain("Copy link");
    expect(items).not.toContain("Copy ID");
    const heading = menu.getByText("Processing", { exact: true }).element();
    const separators = [...menu.element().querySelectorAll('[role="separator"]')];
    expect(
      separators.some(
        (line) => line.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(false);
  });

  it("should_fill_a_path_param_of_another_resource_from_the_page", async () => {
    const removed: string[] = [];
    const admin = createTestAdmin(
      [
        http.delete(`${LUMEN_BASE_URL}/products/:product/images/:image`, ({ params }) => {
          removed.push(`${String(params.product)}/${String(params.image)}`);
          return new HttpResponse(null, { status: 204 });
        }),
        lumen.record("products", () => product(PRODUCT_ID)),
        lumen.list("categories", []),
        lumen.list("tags", []),
      ],
      {
        operations: {
          "products.images.destroy": {
            resource: "products",
            scope: "member",
            placement: ["menu"],
            label: "Remove image {$page.image}",
            input: { product: "$record.id", image: "$page.image" },
            confirm: { title: "Remove the image?" },
          },
        },
      },
    );
    const { screen } = await renderShell("/review", {
      admin,
      records: { products: { actionBar: {} } },
      pages: [
        {
          path: "/review",
          element: (
            <RecordLayout
              resource="products"
              id={String(PRODUCT_ID)}
              actionInput={{ image: IMAGE_ID }}
            />
          ),
        },
      ],
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "More actions" }).click();
    await screen.getByRole("menuitem", { name: `Remove image ${String(IMAGE_ID)}` }).click();
    await screen
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Remove image/ })
      .click();

    await expect.poll(() => removed).toEqual([`${String(PRODUCT_ID)}/${String(IMAGE_ID)}`]);
  });

  it("should_offer_an_operation_on_a_second_resource_with_its_own_input", async () => {
    const removed: string[] = [];
    const admin = createTestAdmin(
      [
        http.delete(`${LUMEN_BASE_URL}/products/:product/images/:image`, ({ params }) => {
          removed.push(`${String(params.product)}/${String(params.image)}`);
          return new HttpResponse(null, { status: 204 });
        }),
        ...handlers([]),
      ],
      {
        operations: {
          "products.images.destroy": {
            resource: "products",
            scope: "member",
            placement: ["menu"],
            placements: [
              {
                resource: "orders",
                input: { product: String(PRODUCT_ID), image: "$page.image" },
                variants: [
                  { label: "Remove the order image", confirm: { title: "Remove the image?" } },
                ],
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell("/review", {
      admin,
      records: { orders: { actionBar: { actions: ["Remove the order image"] } } },
      pages: [
        {
          path: "/review",
          element: (
            <RecordLayout
              resource="orders"
              id={String(ORDER_ID)}
              actionInput={{ image: IMAGE_ID }}
            />
          ),
        },
      ],
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "Remove the order image" }).click();
    await screen
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Remove the order image/ })
      .click();

    await expect.poll(() => removed).toEqual([`${String(PRODUCT_ID)}/${String(IMAGE_ID)}`]);
  });

  it("should_read_a_variant_rule_through_a_relation_the_record_embeds_in_part", async () => {
    const VIP = "vip@example.test";
    const admin = createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
          HttpResponse.json({ data: {} }),
        ),
        lumen.record("orders", () => order(ORDER_ID, { customer: { id: 1, name: "Customer 1" } })),
        lumen.record("customers", () => customer(1, { email: VIP })),
        lumen.list("customers", [customer(1, { email: VIP })]),
      ],
      {
        operations: {
          "orders.refund": {
            placement: ["menu"],
            variants: [
              {
                label: "Refund the VIP",
                visibleWhen: { field: "customer.email", op: "eq", value: VIP },
              },
              {
                label: "Refund the guest",
                visibleWhen: { field: "customer.email", op: "neq", value: VIP },
              },
            ],
          },
        },
      },
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin,
      records: { orders: { actionBar: {} } },
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "More actions" }).click();

    await expect.element(screen.getByRole("menuitem", { name: "Refund the VIP" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Refund the guest" }).query()).toBeNull();
  });

  it("should_show_short_labels_in_the_bar_on_phones", async () => {
    const records = {
      orders: {
        actionBar: {
          actions: [{ action: "Refund as late", shortLabel: "Late" }, "Refund as broken"],
        },
      },
    };
    const phone = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records,
      viewport: PHONE,
    });

    const bar = phone.screen.getByRole("region", { name: "Actions" });
    await expect.element(bar.getByRole("button", { name: "Late", exact: true })).toBeVisible();
    expect(barButtons()).toContain("Refund as broken");
    phone.screen.unmount();

    const desktop = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records,
    });
    await expect
      .element(
        desktop.screen
          .getByRole("region", { name: "Actions" })
          .getByRole("button", { name: "Refund as late" }),
      )
      .toBeVisible();
  });

  it("should_show_a_failed_confirmed_action_in_the_bar_when_feedback_is_bar", async () => {
    const admin = createTestAdmin(
      [
        http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
          HttpResponse.json({ message: "Conflict" }, { status: CONFLICT }),
        ),
        ...handlers([]),
      ],
      {
        operations: {
          "orders.refund": {
            ...REFUNDS["orders.refund"],
            confirm: { title: "Refund this order?" },
            errors: { [String(CONFLICT)]: ALREADY },
          },
        },
      },
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin,
      records: { orders: { actionBar: { actions: ["Refund as late"], feedback: "bar" } } },
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "Refund as late" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund as late" }).click();

    await expect.element(bar.getByRole("alert")).toHaveTextContent(ALREADY);
    await expect.element(screen.getByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("should_show_a_failed_direct_action_in_the_bar_when_feedback_is_bar", async () => {
    const admin = createTestAdmin(
      [
        http.patch(`${LUMEN_BASE_URL}/orders/:id`, () =>
          HttpResponse.json({ message: "Conflict" }, { status: CONFLICT }),
        ),
        lumen.rejectUpdate("orders", CONFLICT, { message: "Conflict" }),
        ...handlers([]),
      ],
      {
        operations: {
          "orders.update": {
            variants: [{ label: "Mark shipped", input: { status: "shipped" } }],
            errors: { [String(CONFLICT)]: ALREADY },
          },
        },
      },
    );
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin,
      records: { orders: { actionBar: { actions: ["Mark shipped"], feedback: "bar" } } },
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "Mark shipped" }).click();

    await expect.element(bar.getByRole("alert")).toHaveTextContent(ALREADY);
  });

  it.each([
    ["header", undefined],
    ["bar", { orders: { actionBar: {} } }],
  ])("should_put_page_actions_beside_the_title_with_the_%s_actions", async (_kind, records) => {
    const { screen } = await renderShell("/review", {
      admin: createTestAdmin(handlers([])),
      ...(records === undefined ? {} : { records }),
      pages: [
        {
          path: "/review",
          element: (
            <RecordLayout
              resource="orders"
              id={String(ORDER_ID)}
              actions={<a href="/original.pdf">Open original PDF</a>}
            />
          ),
        },
      ],
    });

    const link = screen.getByRole("link", { name: "Open original PDF" });
    await expect.element(link).toBeVisible();
    expect(link.element().closest("header")).not.toBeNull();
    expect(link.element().closest('[data-slot="record-action-bar"]')).toBeNull();
  });

  it.each([
    ["header", undefined],
    ["bar", { orders: { actionBar: {} } }],
  ])(
    "should_put_page_actions_after_the_links_when_asked_with_the_%s_actions",
    async (_kind, records) => {
      const { screen } = await renderShell("/review", {
        admin: createTestAdmin(handlers([]), {
          resources: { orders: { links: [{ label: "All revisions", href: "/orders" }] } },
        }),
        ...(records === undefined ? {} : { records }),
        pages: [
          {
            path: "/review",
            element: (
              <RecordLayout
                resource="orders"
                id={String(ORDER_ID)}
                actions={<a href="/original.pdf">Open original PDF</a>}
                actionsPlacement="after-links"
              />
            ),
          },
        ],
      });

      const pdf = screen.getByRole("link", { name: "Open original PDF" });
      await expect.element(pdf).toBeVisible();
      const all = screen.getByRole("link", { name: "All revisions" }).element();
      expect(
        all.compareDocumentPosition(pdf.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  it("should_show_the_success_of_a_named_menu_action_in_the_page_target_instead_of_a_toast", async () => {
    const admin = createTestAdmin(handlers([]), {
      operations: {
        "orders.refund": {
          input: { amount: "1" },
          variants: [
            { label: "Refund as late", input: { reason: "late" } },
            {
              label: "Refund page {$page.page}",
              input: { reason: "page" },
              successMessage: "Refund of page {$page.page} queued.",
            },
          ],
        },
      },
    });
    const { screen } = await renderShell("/review", {
      admin,
      records: { orders: { actionBar: { actions: ["Refund as late"] } } },
      pages: [
        {
          path: "/review",
          element: <OutcomeHere actions={["Refund page {$page.page}"]} />,
        },
      ],
    });

    const bar = screen.getByRole("region", { name: "Actions" });
    await bar.getByRole("button", { name: "More actions" }).click();
    await screen.getByRole("menuitem", { name: "Refund page 3" }).click();

    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund page 3" }).click();

    const outcome = screen.getByTestId("outcome");
    await expect.element(outcome.getByRole("status")).toHaveTextContent(QUEUED);
    expect(toastTitle()?.textContent ?? "").not.toContain(QUEUED);
  });

  it("should_show_the_failure_of_a_named_action_in_the_page_target", async () => {
    const admin = createTestAdmin(
      [
        http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
          HttpResponse.json({ message: "Conflict" }, { status: CONFLICT }),
        ),
        ...handlers([]),
      ],
      {
        operations: {
          "orders.refund": {
            input: { amount: "1", reason: "late" },
            errors: { [String(CONFLICT)]: ALREADY },
          },
        },
      },
    );
    const { screen } = await renderShell("/review", {
      admin,
      records: { orders: { actionBar: { feedback: "bar" } } },
      pages: [{ path: "/review", element: <OutcomeHere actions={["orders.refund"]} /> }],
    });

    await screen
      .getByRole("region", { name: "Actions" })
      .getByRole("button", { name: "Refund" })
      .click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();

    await expect
      .element(screen.getByTestId("outcome").getByRole("alert"))
      .toHaveTextContent(ALREADY);
  });
});

describe("record header actions", () => {
  function headerButtons(): readonly string[] {
    return [
      ...document.querySelectorAll('[data-slot="record-actions"] > [data-slot="button"]'),
    ].flatMap((button) => (button.textContent === "" ? [] : [button.textContent ?? ""]));
  }

  it("should_show_the_chosen_detail_actions_as_header_buttons_in_order", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: {
        orders: { headerActions: { actions: ["Refund as broken", "Refund as late"] } },
      },
    });

    await expect.element(screen.getByRole("button", { name: "Refund as broken" })).toBeVisible();
    expect(headerButtons().slice(0, 2)).toEqual(["Refund as broken", "Refund as late"]);
    await screen.getByRole("button", { name: "More actions" }).click();
    const items = [...screen.getByRole("menu").element().querySelectorAll('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
    expect(items).toContain("Refund page ");
    expect(items).not.toContain("Refund as broken");
    expect(items).not.toContain("Refund as late");
    expect(items).toContain("Copy ID");
  });

  it("should_show_a_header_action_in_the_danger_tone_it_is_given", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: {
        orders: {
          headerActions: {
            actions: [{ action: "Refund as broken", tone: "danger" }, "Refund as late"],
          },
        },
      },
    });

    const danger = screen.getByRole("button", { name: "Refund as broken" });
    await expect.element(danger).toBeVisible();
    await expect.element(danger).toHaveAttribute("data-tone", "danger");
    const plain = screen.getByRole("button", { name: "Refund as late" }).element();
    expect(plain.hasAttribute("data-tone")).toBe(false);
    expect(getComputedStyle(danger.element()).color).not.toBe(getComputedStyle(plain).color);
  });

  it("should_drop_the_copy_items_from_the_header_more_menu", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: { orders: { headerActions: { copyItems: false } } },
    });

    await screen.getByRole("button", { name: "More actions" }).click();
    const items = [...screen.getByRole("menu").element().querySelectorAll('[role="menuitem"]')].map(
      (item) => item.textContent,
    );
    expect(items).not.toContain("Copy link");
    expect(items).not.toContain("Copy ID");
  });

  it("should_leave_out_the_more_menu_when_nothing_is_left_in_it", async () => {
    const { screen } = await renderShell(`/orders/${ORDER_ID}`, {
      admin: createTestAdmin(handlers([]), { operations: REFUNDS }),
      records: {
        orders: {
          headerActions: {
            actions: ["Refund as late", "Refund as broken", "Refund page {$page.page}"],
            copyItems: false,
          },
        },
      },
    });

    await expect.element(screen.getByRole("button", { name: "Refund as late" })).toBeVisible();
    expect(screen.getByRole("button", { name: "More actions" }).query()).toBeNull();
  });
});
