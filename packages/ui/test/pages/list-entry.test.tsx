import { describe, expect, it } from "vitest";
import { act } from "../act";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PAGE = { kind: "offset" as const, page: 1, perPage: 50 };
const PENDING = {
  id: "pending",
  resource: "orders",
  name: "Pending",
  scope: "global" as const,
  query: {
    filters: [{ field: "status", op: "eq" as const, value: "pending" }],
    sort: [],
    page: PAGE,
  },
};

function ordersAdmin() {
  return createTestAdmin(
    [lumen.list("orders", [order(1, { customer: customer(2) })]), lumen.list("customers", [])],
    { resources: { orders: { views: [PENDING] } } },
  );
}

function tabCurrent(name: string): string | null {
  const nav = document.querySelector('main nav[aria-label="Views"]');
  const link = [...(nav?.querySelectorAll("a") ?? [])].find((a) => a.textContent.startsWith(name));
  return link?.getAttribute("aria-current") ?? null;
}

describe("list entry", () => {
  it("should_open_a_saved_view_named_in_the_link", async () => {
    const { router } = await renderShell("/orders?view=pending", { admin: ordersAdmin() });

    await expect.poll(() => router.state.location.searchStr).toContain("status");
    expect(router.state.location.searchStr).not.toContain("view=");
    await expect.poll(() => tabCurrent("Pending")).toBe("page");
  });

  it("should_bring_back_the_last_filters_and_forget_them_on_reset", async () => {
    localStorage.removeItem("admigo:list:orders");
    const first = await renderShell("/orders?f.status.eq=pending", {
      admin: ordersAdmin(),
      remember: { orders: true },
    });
    await expect.element(first.screen.getByText("#1")).toBeVisible();
    first.screen.unmount();

    const { screen, router } = await renderShell("/orders", {
      admin: ordersAdmin(),
      remember: { orders: true },
    });

    await expect.poll(() => router.state.location.searchStr).toContain("status");
    await act(() => screen.getByRole("button", { name: "Reset" }).click());
    await expect.poll(() => router.state.location.searchStr).not.toContain("status");
    expect(localStorage.getItem("admigo:list:orders")).toBe("");
  });
});

describe("plain filter links", () => {
  it("should_read_a_field_named_in_the_link_as_a_filter", async () => {
    const { router } = await renderShell("/orders?status=pending", { admin: ordersAdmin() });

    await expect.poll(() => router.state.location.searchStr).toContain("f.status.eq=pending");
    expect(new URLSearchParams(router.state.location.searchStr).has("status")).toBe(false);
  });

  it("should_read_the_backend_name_of_a_filter_in_the_link", async () => {
    const admin = createTestAdmin([lumen.list("orders", [order(1)]), lumen.list("customers", [])], {
      resources: { orders: { fields: { status: { filterParams: { eq: "state" } } } } },
    });

    const { router } = await renderShell("/orders?state=pending", { admin });

    await expect.poll(() => router.state.location.searchStr).toContain("f.status.eq=pending");
    expect(new URLSearchParams(router.state.location.searchStr).has("state")).toBe(false);
  });
});

describe("tabs from other lists", () => {
  it("should_show_a_queue_backed_by_its_own_endpoint_as_a_tab_with_its_count", async () => {
    const admin = createTestAdmin([
      lumen.list("orders", [order(1, { customer: customer(2) })]),
      lumen.list("customers", [customer(2), customer(3)]),
    ]);
    await renderShell("/orders", { admin, tabs: { orders: ["customers"] } });

    const tab = () =>
      [...document.querySelectorAll('main nav[aria-label="Views"] a')].find((link) =>
        link.textContent.startsWith("Customers"),
      );
    await expect.poll(() => tab()?.textContent).toBe("Customers2");
    expect(tab()?.getAttribute("href")).toContain("/customers");
  });
});
