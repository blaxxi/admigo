import { http, HttpResponse } from "msw";
import { useState } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dashboard, DashboardRow, SettingsView } from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ROWS = {
  active: [product(1, { name: { en: "Lamp" } }), product(2, { name: { en: "Desk" } })],
  draft: [product(3, { name: { en: "Chair" }, status: "draft" })],
  archived: [],
} as const;
const NEW_PRICE = 42;

type Sent = { readonly method: string; readonly url: string; readonly body: unknown };

function handlers(sent: Sent[]) {
  return [
    http.get(`${LUMEN_BASE_URL}/products`, ({ request }) => {
      const status = new URL(request.url).searchParams.get("filter[status]") ?? "";
      sent.push({ method: "GET", url: decodeURIComponent(request.url), body: undefined });
      const data = Object.hasOwn(ROWS, status) ? ROWS[status as keyof typeof ROWS] : [];
      return HttpResponse.json({ data, meta: { total: data.length } });
    }),
    http.put(`${LUMEN_BASE_URL}/products/:id`, async ({ request, params }) => {
      const body = await request.json();
      sent.push({ method: "PUT", url: String(params.id), body });
      return HttpResponse.json({ data: product(Number(params.id), { price: NEW_PRICE }) });
    }),
    http.post(`${LUMEN_BASE_URL}/products`, async ({ request }) => {
      const body = await request.json();
      sent.push({ method: "POST", url: "", body });
      return HttpResponse.json({ data: product(9, { status: "draft" }) }, { status: 201 });
    }),
  ];
}

function onPage(
  element: ReactNode,
  sent: Sent[],
  viewport?: { readonly width: number; readonly height: number },
) {
  return renderShell("/prices", {
    admin: createTestAdmin([...handlers(sent), ...emptyLists()]),
    pages: [{ path: "/prices", element }],
    ...(viewport === undefined ? {} : { viewport }),
  });
}

const VIEW = (
  <SettingsView
    resource="products"
    scope={{ field: "status", default: "active" }}
    fields={["price"]}
  />
);

function isolateStorage(): void {
  const own = new Map<string, string>();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key) => own.get(key) ?? null);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation((key, value) => {
    own.set(key, value);
  });
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation((key) => {
    own.delete(key);
  });
}

beforeEach(isolateStorage);
afterEach(() => vi.restoreAllMocks());

const CARD_PADDING_MIN = 12;
const CARD_PADDING_MAX = 16;
const PHONE = { width: 390, height: 844 } as const;

function lineBoxes(element: Element): DOMRect[] {
  if (element.matches("input, button")) return [element.getBoundingClientRect()];
  const range = document.createRange();
  range.selectNodeContents(element);
  return [...range.getClientRects()];
}

function contentInsets(card: Element): readonly [number, number] {
  const box = card.getBoundingClientRect();
  const parts = [...card.querySelectorAll("input, button, h3, label")]
    .filter((element) => element.closest(".sr-only") === null && !element.matches(".sr-only"))
    .flatMap(lineBoxes)
    .filter((rect) => rect.height > 0);
  const top = Math.min(...parts.map((rect) => rect.top));
  const bottom = Math.max(...parts.map((rect) => rect.bottom));
  return [top - box.top - 1, box.bottom - 1 - bottom];
}

describe("SettingsView", () => {
  it("should_show_each_row_of_the_scope_as_its_own_inline_form", async () => {
    const sent: Sent[] = [];
    const { screen } = await onPage(VIEW, sent);

    const tabs = screen.getByRole("tablist");
    await expect
      .element(tabs.getByRole("tab", { name: "Active" }))
      .toHaveAttribute("aria-selected", "true");
    expect(tabs.getByRole("tab", { name: "All" }).query()).toBeNull();
    await expect.element(screen.getByRole("form", { name: "Lamp" })).toBeVisible();
    await expect.element(screen.getByRole("form", { name: "Desk" })).toBeVisible();
    expect(sent.some((call) => call.url.includes("filter[status]=active"))).toBe(true);
    for (const card of document.querySelectorAll('[data-slot="settings-row"]')) {
      const [top, bottom] = contentInsets(card);
      expect(top).toBeGreaterThanOrEqual(CARD_PADDING_MIN);
      expect(top).toBeLessThanOrEqual(CARD_PADDING_MAX);
      expect(bottom).toBeGreaterThanOrEqual(CARD_PADDING_MIN);
    }
    expect(await axeViolations()).toEqual([]);
  });

  it("should_keep_the_card_padding_on_a_phone", async () => {
    const { screen } = await onPage(VIEW, [], PHONE);
    await expect.element(screen.getByRole("form", { name: "Desk" })).toBeVisible();

    for (const card of document.querySelectorAll('[data-slot="settings-row"]')) {
      const [top, bottom] = contentInsets(card);
      expect(top).toBeGreaterThanOrEqual(CARD_PADDING_MIN);
      expect(top).toBeLessThanOrEqual(CARD_PADDING_MAX);
      expect(bottom).toBeGreaterThanOrEqual(CARD_PADDING_MIN);
    }
  });

  it("should_save_only_the_row_whose_save_was_pressed", async () => {
    const sent: Sent[] = [];
    const { screen } = await onPage(VIEW, sent);
    const desk = screen.getByRole("form", { name: "Desk" });
    await expect.element(desk).toBeVisible();

    await desk.getByLabelText("Price").fill(String(NEW_PRICE));
    await desk.getByRole("button", { name: "Save", exact: true }).click();

    await expect
      .poll(() => sent.filter((call) => call.method === "PUT"))
      .toEqual([{ method: "PUT", url: "2", body: expect.objectContaining({ price: NEW_PRICE }) }]);
  });

  it("should_switch_scope_from_the_tabs_and_remember_it", async () => {
    const sent: Sent[] = [];
    const first = await onPage(VIEW, sent);
    await first.screen.getByRole("tab", { name: "Draft" }).click();
    await expect.element(first.screen.getByRole("form", { name: "Chair" })).toBeVisible();
    await first.screen.unmount();

    const again = await onPage(VIEW, sent);

    await expect
      .element(again.screen.getByRole("tab", { name: "Draft" }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(again.screen.getByRole("form", { name: "Chair" })).toBeVisible();
  });

  it("should_follow_a_scope_owned_by_the_page_without_its_own_tabs", async () => {
    const sent: Sent[] = [];
    function Shared() {
      const [status, setStatus] = useState<string | number | boolean>("active");
      return (
        <>
          <SettingsView
            resource="products"
            scope={{ field: "status" }}
            scopeValue={status}
            onScopeChange={setStatus}
            fields={["price"]}
          />
          <SettingsView
            resource="products"
            scope={{ field: "status" }}
            scopeValue={status}
            tabs={false}
            fields={["price"]}
          />
        </>
      );
    }
    const { screen } = await onPage(<Shared />, sent);
    await expect.poll(() => document.querySelectorAll('[role="tablist"]').length).toBe(1);

    await screen.getByRole("tab", { name: "Draft" }).click();

    await expect.poll(() => screen.getByRole("form", { name: "Chair" }).all().length).toBe(2);
  });

  it("should_line_up_with_the_page_title_inside_a_dashboard", async () => {
    const sent: Sent[] = [];
    await onPage(
      <Dashboard title="Prices">
        <DashboardRow columns={1}>{VIEW}</DashboardRow>
      </Dashboard>,
      sent,
    );
    const tabs = () => document.querySelector('[data-slot="settings-view"] [role="tablist"]');
    await expect.poll(() => tabs()).not.toBeNull();
    const title = document.querySelector("h1")?.getBoundingClientRect().left ?? -1;

    expect(Math.round(tabs()?.getBoundingClientRect().left ?? 0)).toBe(Math.round(title));
  });

  it("should_leave_scrolling_to_the_page_inside_a_dashboard", async () => {
    const sent: Sent[] = [];
    await onPage(
      <Dashboard title="Prices">
        <DashboardRow columns={1}>{VIEW}</DashboardRow>
      </Dashboard>,
      sent,
    );
    const view = () => document.querySelector<HTMLElement>('[data-slot="settings-view"]');
    await expect.poll(() => view()).not.toBeNull();

    expect(getComputedStyle(view() ?? document.body).overflowY).toBe("visible");
  });

  it("should_add_a_row_in_the_current_scope", async () => {
    const sent: Sent[] = [];
    const { screen } = await onPage(
      <SettingsView
        resource="products"
        scope={{ field: "status", default: "archived" }}
        fields={["price"]}
      />,
      sent,
    );
    await screen.getByRole("button", { name: "Add" }).click();
    await screen.getByLabelText("Price").fill(String(NEW_PRICE));
    await screen.getByRole("button", { name: "Create" }).click();

    await expect
      .poll(() => sent.find((call) => call.method === "POST")?.body)
      .toEqual(expect.objectContaining({ status: "archived", price: NEW_PRICE }));
  });

  it("should_open_as_the_list_page_when_the_resource_view_is_settings", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell("/products", {
      admin: createTestAdmin([...handlers(sent), ...emptyLists()]),
      views: { products: "settings" },
      scopes: { products: { field: "status", default: "draft" } },
    });

    await expect.element(screen.getByRole("form", { name: "Chair" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Draft" }).query()).not.toBeNull();
  });
});
