import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { useRecordHref } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { teamflowAdmin } from "../msw/teamflow";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORG = "00000000-0000-4000-8000-000000000001";
const TASK = "00000000-0000-4000-8000-0000000000b1";
const MAYA = "00000000-0000-4000-8000-0000000000a1";
const ORDER_ID = 22;
const REFUND = { amount: 12.5, reason: "Damaged in transit" };
const WIDE = { width: 1440, height: 900 } as const;

function profiles() {
  const own = { organization_id: ORG, created_at: "2026-11-01T09:00:00Z" };
  return teamflowAdmin({
    profiles: [{ id: MAYA, name: "Maya Chen", created_at: "2026-01-04T09:00:00Z" }],
    activity_log: [{ id: "a1", ...own, actor_id: MAYA, action: "created" }],
    comments: [{ id: "c1", ...own, task_id: TASK, author_id: MAYA, body: "Looks good" }],
    memberships: [{ id: "m1", ...own, user_id: MAYA, role: "owner" }],
    tasks: [{ id: TASK, ...own, title: "Export", status: "todo", created_by: MAYA }],
  });
}

function tabs(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="tabs-trigger"]')];
}

function selected(): string | undefined {
  return tabs()
    .find((tab) => tab.getAttribute("aria-selected") === "true")
    ?.textContent?.trim();
}

afterEach(() => cleanup());

describe("record tab in the url", () => {
  it("should_write_the_picked_tab_and_open_a_record_on_it", async () => {
    const first = await renderShell(`/profiles/${MAYA}`, { admin: profiles(), viewport: WIDE });
    await expect.poll(() => tabs().length).toBeGreaterThan(2);
    const target = tabs()[2];
    const name = target?.textContent?.trim();

    target?.click();

    await expect
      .poll(() => new URLSearchParams(first.router.state.location.searchStr).get("tab"))
      .not.toBeNull();
    const tab = new URLSearchParams(first.router.state.location.searchStr).get("tab") ?? "";
    await cleanup();

    await renderShell(`/profiles/${MAYA}?tab=${tab}`, { admin: profiles(), viewport: WIDE });

    await expect.poll(() => selected()).toBe(name);
  });
});

describe("record action in the url", () => {
  it("should_open_the_action_dialog_and_drop_the_param", async () => {
    const sent: unknown[] = [];
    const admin = createTestAdmin([
      http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request, params }) => {
        sent.push({ id: params.id, body: await request.json() });
        return HttpResponse.json({ data: order(ORDER_ID) });
      }),
      http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
      lumen.record("orders", () => order(ORDER_ID)),
      lumen.list("orders", [order(ORDER_ID)]),
      ...emptyLists(),
    ]);

    const { screen, router } = await renderShell(
      `/orders/${String(ORDER_ID)}?action=orders.refund`,
      {
        admin,
      },
    );

    const dialog = screen.getByRole("dialog");
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeVisible();
    expect(new URLSearchParams(router.state.location.searchStr).get("action")).toBeNull();
    await dialog.getByLabelText(/^Amount/).fill(String(REFUND.amount));
    await dialog.getByLabelText(/^Reason/).fill(REFUND.reason);
    await dialog.getByRole("button", { name: "Refund" }).click();
    await expect.poll(() => sent).toEqual([{ id: String(ORDER_ID), body: REFUND }]);
  });
});

describe("useRecordHref", () => {
  it("should_build_a_record_link_with_tab_action_and_query_under_the_base_path", async () => {
    function Links() {
      const href = useRecordHref();
      return (
        <a
          href={href("orders", ORDER_ID, {
            tab: "items",
            action: "orders.refund",
            query: { from: "mail" },
          })}
        >
          Open order
        </a>
      );
    }

    const { screen } = await renderShell("/admin/links", {
      basePath: "/admin",
      pages: [{ path: "/links", element: <Links /> }],
    });

    await expect
      .element(screen.getByRole("link", { name: "Open order" }))
      .toHaveAttribute("href", "/admin/orders/22?tab=items&action=orders.refund&from=mail");
  });
});
