import { useMutation } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { IconRail, Main, SectionPanel, Shell } from "../../src";
import type { AdmigoLayoutProps } from "../../src";
import { act } from "../act";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const COUNTERS = `${LUMEN_BASE_URL}/me`;
const BADGE_MAX = 99;
const OPEN_ORDERS = 3;
const HELD_ORDERS = 2;
const TODO = 120;

function nav(): HTMLElement {
  const element = document.querySelector<HTMLElement>('nav[aria-label="Main"]');
  if (element === null) throw new Error("No navigation.");
  return element;
}

function navLink(name: string): HTMLAnchorElement | undefined {
  return [...nav().querySelectorAll("a")].find((link) => link.textContent?.includes(name));
}

function Save() {
  const save = useMutation({ mutationFn: () => Promise.resolve("ok") });
  return (
    <button type="button" onClick={() => save.mutate()}>
      Save
    </button>
  );
}

function counters(answer: (calls: number) => Readonly<Record<string, number>>) {
  let calls = 0;
  return {
    calls: () => calls,
    handler: http.get(COUNTERS, () => {
      calls += 1;
      return HttpResponse.json({ data: answer(calls) });
    }),
  };
}

const PULSE = { path: "/pulse", element: <p>Pulse body</p>, label: "Pulse" } as const;

function RailLayout({ children }: AdmigoLayoutProps) {
  return (
    <Shell>
      <IconRail />
      <SectionPanel />
      <Main>{children}</Main>
    </Shell>
  );
}

describe("custom pages in navigation", () => {
  it("should_list_a_labeled_page_in_the_sidebar_crumbs_and_title", async () => {
    const { screen } = await renderShell("/pulse", {
      pages: [PULSE, { path: "/hidden", element: <p>Hidden</p> }],
    });

    await expect.element(screen.getByText("Pulse body")).toBeVisible();
    const link = navLink("Pulse");
    expect(link?.getAttribute("aria-current")).toBe("page");
    expect(navLink("Hidden")).toBeUndefined();
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    await expect.element(crumbs.getByRole("listitem").getByText("Pulse")).toBeVisible();
    await expect.poll(() => document.title).toContain("Pulse");
  });

  it("should_put_a_labeled_page_in_the_icon_rail_and_mark_only_it_current", async () => {
    const { screen } = await renderShell("/pulse", {
      pages: [PULSE],
      layout: RailLayout,
      viewport: { width: 1440, height: 900 },
    });
    await expect.element(screen.getByText("Pulse body")).toBeVisible();

    const rail = screen.getByRole("navigation", { name: "Sections" });
    await expect
      .element(rail.getByRole("link", { name: "Pulse" }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(rail.getByRole("link", { name: "Home" }))
      .not.toHaveAttribute("aria-current");
  });

  it("should_place_a_page_inside_a_configured_navigation_group", async () => {
    await renderShell("/", {
      pages: [PULSE],
      navigation: [{ label: "Insights", items: ["/pulse", "orders"] }],
    });

    await expect.poll(() => navLink("Pulse")).toBeDefined();
    const group = [...nav().querySelectorAll('[data-slot="nav-section"]')].find((section) =>
      section.textContent?.includes("Insights"),
    );
    expect(group?.textContent).toContain("Pulse");
    expect(group?.textContent).toContain("Orders");
  });

  it("should_keep_the_listed_order_of_pages_and_resources_in_a_group", async () => {
    await renderShell("/", {
      pages: [PULSE],
      navigation: [{ label: "Insights", items: ["orders", "/pulse", "products"] }],
    });

    await expect.poll(() => navLink("Pulse")).toBeDefined();
    const group = [...nav().querySelectorAll('[data-slot="nav-section"]')].find((section) =>
      section.textContent?.includes("Insights"),
    );
    const names = [...(group?.querySelectorAll("li > a, li > div > a") ?? [])].map(
      (link) => link.textContent,
    );
    expect(names).toEqual(["Orders", "Pulse", "Products"]);
  });

  it("should_leave_unlisted_resources_and_pages_out_of_the_sidebar_but_keep_them_routable", async () => {
    const { screen } = await renderShell("/pulse", {
      pages: [PULSE],
      navigation: [{ label: "Shop", items: ["orders"] }],
      unlisted: ["tags", "/pulse"],
    });

    await expect.element(screen.getByText("Pulse body")).toBeVisible();
    await expect.poll(() => navLink("Orders")).toBeDefined();
    expect(navLink("Pulse")).toBeUndefined();
    expect(navLink("Tags")).toBeUndefined();
    expect(navLink("Products")).toBeDefined();
  });

  it("should_draw_a_custom_icon_element_for_a_resource", async () => {
    await renderShell("/", {
      icons: { orders: <svg data-testid="orders-mark" /> },
    });

    await expect
      .poll(() => navLink("Orders")?.querySelector('[data-testid="orders-mark"]'))
      .not.toBeNull();
  });

  it("should_offer_the_page_in_the_command_palette", async () => {
    const { screen } = await renderShell("/", { pages: [PULSE] });

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
    await screen.getByRole("combobox").fill("Pul");
    await screen.getByRole("option", { name: "Pulse" }).click();

    await expect.element(screen.getByText("Pulse body")).toBeVisible();
  });
});

describe("navigation badges", () => {
  it("should_sum_counts_cap_them_and_hide_zero", async () => {
    const source = counters(() => ({
      open: OPEN_ORDERS,
      held: HELD_ORDERS,
      todo: TODO,
      tags: 0,
    }));
    await renderShell("/", {
      admin: createTestAdmin([source.handler, ...emptyLists()]),
      pages: [PULSE],
      badges: [
        {
          operation: "me",
          counts: { orders: ["data.open", "data.held"], "/pulse": "data.todo", tags: "data.tags" },
          describe: { orders: (count) => `${String(count)} orders to ship` },
        },
      ],
    });

    await expect
      .poll(() => navLink("Orders")?.querySelector('[data-slot="nav-badge"]')?.textContent)
      .toContain(String(OPEN_ORDERS + HELD_ORDERS));
    expect(navLink("Orders")?.textContent).toContain("5 orders to ship");
    expect(navLink("Pulse")?.querySelector('[data-slot="nav-badge"]')?.textContent).toContain(
      `${String(BADGE_MAX)}+`,
    );
    expect(navLink("Tags")?.querySelector('[data-slot="nav-badge"]')).toBeNull();
  });

  it("should_refresh_badges_after_a_mutation_and_on_the_interval", async () => {
    const source = counters((calls) => ({ open: calls }));
    const { screen } = await renderShell("/save", {
      admin: createTestAdmin([source.handler, ...emptyLists()]),
      pages: [{ path: "/save", element: <Save /> }],
      badges: [{ operation: "me", interval: false, counts: { orders: "data.open" } }],
    });
    await expect.poll(() => source.calls()).toBe(1);

    await act(() => userEvent.click(screen.getByRole("button", { name: "Save" })));

    await expect.poll(() => source.calls()).toBe(2);
    await expect
      .poll(() => navLink("Orders")?.querySelector('[data-slot="nav-badge"]')?.textContent)
      .toContain("2");
  });

  it("should_poll_badges_on_the_given_interval", async () => {
    const source = counters((calls) => ({ open: calls }));
    const POLL_MS = 80;
    await renderShell("/", {
      admin: createTestAdmin([source.handler, ...emptyLists()]),
      badges: [{ operation: "me", interval: POLL_MS, counts: { orders: "data.open" } }],
    });

    await expect.poll(() => source.calls(), { timeout: 2000 }).toBeGreaterThanOrEqual(3);
  });
});
