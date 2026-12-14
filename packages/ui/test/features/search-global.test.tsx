import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { act } from "../act";
import { createTestAdmin, customer, product } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const SEARCH_PARAM = "filter[search]";
const SEARCH = { name: "Search" } as const;
const PRODUCT_NAME = "Halo desk lamp";
const CUSTOMER_NAME = "Amara Okafor";
const ONE_CHAR = "h";
const FIRST_TERM = "ha";
const NEXT_TERM = "hal";
const QUIET_MS = 400;
const OVERRIDES = {
  order: ["products", "customers"],
  resources: {
    products: { globalSearch: { title: "name" } },
    customers: { globalSearch: { title: "name", subtitle: "email" } },
  },
};

type Recorder = { readonly terms: string[]; readonly aborted: string[] };

function searchHandlers(
  recorder: Recorder,
  { failProducts = false, holdFirst = false, name = PRODUCT_NAME as unknown } = {},
) {
  let first = true;
  const answer = (resource: string, body: object) =>
    http.get(`${LUMEN_BASE_URL}/${resource}`, async ({ request }) => {
      const term = new URL(request.url).searchParams.get(SEARCH_PARAM);
      if (term === null) return HttpResponse.json({ data: [], meta: { total: 0 } });
      recorder.terms.push(term);
      request.signal.addEventListener("abort", () => recorder.aborted.push(term));
      if (holdFirst && first) {
        first = false;
        await new Promise<void>((resolve) =>
          request.signal.addEventListener("abort", () => resolve()),
        );
      }
      return resource === "products" && failProducts
        ? HttpResponse.json({ message: "Down" }, { status: 500 })
        : HttpResponse.json(body);
    });
  return [
    http.get(`${LUMEN_BASE_URL}/products`, ({ request }) =>
      new URL(request.url).searchParams.has(SEARCH_PARAM)
        ? undefined
        : HttpResponse.json({ data: [product(1, { name })], meta: { total: 1 } }),
    ),
    answer("products", { data: [product(1, { name })], meta: { total: 1 } }),
    http.get(`${LUMEN_BASE_URL}/products/1`, () =>
      HttpResponse.json({ data: product(1, { name }) }),
    ),
    answer("customers", { data: [customer(2, { name: CUSTOMER_NAME })], meta: { total: 1 } }),
  ];
}

async function openPalette(
  recorder: Recorder,
  options = {},
  overrides: ConfigOverrides = OVERRIDES,
) {
  const admin = createTestAdmin([...searchHandlers(recorder, options), ...emptyLists()], overrides);
  const shell = await renderShell("/orders", { admin });
  await expect.element(shell.screen.getByRole("navigation", { name: "Main" })).toBeVisible();
  await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
  await expect.element(shell.screen.getByRole("dialog", SEARCH)).toBeVisible();
  await expect.element(shell.screen.getByRole("combobox")).toHaveFocus();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  return shell;
}

async function typeSearch(text: string): Promise<void> {
  await act(() => userEvent.keyboard(text));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(QUIET_MS);
  });
}

afterEach(async () => {
  try {
    await cleanup();
  } finally {
    vi.useRealTimers();
    localStorage.clear();
  }
});

describe("command palette", () => {
  it("should_open_when_pressing_mod_k", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };

    const { screen } = await openPalette(recorder);

    await expect.element(screen.getByRole("combobox")).toHaveFocus();
  });

  it("should_take_typing_from_the_moment_it_appears", async () => {
    const shell = await renderShell("/orders", { admin: createTestAdmin(emptyLists()) });
    await expect.element(shell.screen.getByRole("navigation", { name: "Main" })).toBeVisible();
    const focusedOnArrival = new Promise<boolean>((resolve) => {
      const observer = new MutationObserver(() => {
        const field = document.querySelector('[role="combobox"]');
        if (field === null) return;
        observer.disconnect();
        resolve(document.activeElement === field);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));

    expect(await focusedOnArrival).toBe(true);
  });

  it("should_not_request_when_term_is_one_char", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(recorder);

    await typeSearch(ONE_CHAR);

    await expect.element(screen.getByText(/two or more characters/)).toBeVisible();
    expect(recorder.terms).toEqual([]);
  });

  it("should_abort_previous_search_when_term_changes", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    await openPalette(recorder, { holdFirst: true });

    await typeSearch(FIRST_TERM);
    await expect.poll(() => recorder.terms).toContain(FIRST_TERM);
    await typeSearch(NEXT_TERM.slice(FIRST_TERM.length));

    await expect.poll(() => recorder.aborted).toContain(FIRST_TERM);
    await expect.poll(() => recorder.terms).toContain(NEXT_TERM);
  });

  it("should_offer_home_first_when_the_palette_opens_empty", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(recorder);

    const options = screen
      .getByRole("option")
      .elements()
      .map((option) => option.textContent);

    expect(options[0]).toBe("Home");
  });

  it("should_list_destinations_in_the_order_of_the_sidebar", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(recorder);

    const options = screen
      .getByRole("option")
      .elements()
      .map((option) => option.textContent ?? "");
    const sidebar = [...document.querySelectorAll('nav[aria-label="Main"] a')]
      .map((link) => link.textContent ?? "")
      .map((text) => options.find((option) => option.length > 0 && text.startsWith(option)))
      .filter((option): option is string => option !== undefined && option !== "Home");
    const listed = options.filter((option) => sidebar.includes(option));
    expect(sidebar.length).toBeGreaterThan(2);
    expect(listed).toEqual([...new Set(sidebar)]);
  });

  it("should_list_recently_opened_records_before_anything_is_typed", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const admin = createTestAdmin([...searchHandlers(recorder), ...emptyLists()], OVERRIDES);
    const { screen } = await renderShell("/products/1", { admin });
    await expect
      .element(screen.getByRole("heading", { level: 1, name: PRODUCT_NAME }))
      .toBeVisible();

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));

    const recent = screen.getByRole("group", { name: "Recent" });
    await expect.element(recent.getByRole("option", { name: PRODUCT_NAME })).toBeVisible();
    const options = screen
      .getByRole("option")
      .elements()
      .map((option) => option.textContent);
    expect(options[0]).toContain(PRODUCT_NAME);
  });

  it("should_offer_to_add_a_record_when_the_term_names_its_resource", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen, router } = await openPalette(recorder);

    await typeSearch("add to prod");
    const create = screen.getByRole("option", { name: "Add to products" });
    await expect.element(create).toBeVisible();
    await act(() => create.click());

    await expect.poll(() => router.state.location.pathname).toBe("/products/new");
  });

  it("should_group_hits_by_resource_in_config_order", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(recorder);

    await typeSearch(FIRST_TERM);

    await expect.element(screen.getByRole("option", { name: PRODUCT_NAME })).toBeVisible();
    const headings = [...document.querySelectorAll("[cmdk-group-heading]")].map(
      (node) => node.textContent,
    );
    expect(headings.slice(0, 2)).toEqual(["Products", "Customers"]);
  });

  it("should_head_a_resource_group_with_its_search_group_name", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(
      recorder,
      {},
      {
        ...OVERRIDES,
        resources: {
          ...OVERRIDES.resources,
          customers: { globalSearch: { title: "name", subtitle: "email", group: "People" } },
        },
      },
    );

    await typeSearch(FIRST_TERM);

    await expect.element(screen.getByRole("group", { name: "People" })).toBeVisible();
    const headings = [...document.querySelectorAll("[cmdk-group-heading]")].map(
      (node) => node.textContent,
    );
    expect(headings.slice(0, 2)).toEqual(["Products", "People"]);
  });

  it("should_lead_a_hit_with_the_resource_icon_and_end_it_with_a_mono_hint", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(
      recorder,
      {},
      {
        ...OVERRIDES,
        resources: {
          ...OVERRIDES.resources,
          customers: {
            globalSearch: {
              title: "name",
              subtitle: "email",
              icon: "resource",
              subtitleStyle: "mono-end",
            },
          },
        },
      },
    );

    await typeSearch(FIRST_TERM);

    const hit = screen.getByRole("option", { name: new RegExp(CUSTOMER_NAME) });
    await expect.element(hit).toBeVisible();
    const row = hit.element();
    expect(row.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    const hint = row.querySelector<HTMLElement>('[data-slot="hit-hint"]');
    const rowStyle = getComputedStyle(row);
    const contentEnd = row.getBoundingClientRect().right - parseFloat(rowStyle.paddingRight);
    expect(getComputedStyle(hint ?? row).fontFamily).toMatch(/mono/i);
    expect(Math.abs((hint?.getBoundingClientRect().right ?? 0) - contentEnd)).toBeLessThan(1);
  });

  it("should_show_which_language_matched_when_the_shown_one_did_not", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(recorder, {
      name: { en: PRODUCT_NAME, de: "Halo Tischleuchte" },
    });

    await typeSearch("tisch");

    const hit = screen.getByRole("option", { name: /Halo desk lamp/ });
    await expect.element(hit).toBeVisible();
    await expect.element(hit.getByText("Halo Tischleuchte")).toBeVisible();
    await expect.element(hit.getByText("DE", { exact: true })).toBeVisible();
  });

  it("should_show_failed_resource_when_search_partially_fails", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen } = await openPalette(recorder, { failProducts: true });

    await typeSearch(FIRST_TERM);

    await expect
      .element(screen.getByRole("option", { name: new RegExp(CUSTOMER_NAME) }))
      .toBeVisible();
    await expect.element(screen.getByText("Couldn’t search products")).toBeVisible();
  });

  it("should_navigate_to_record_when_hit_is_chosen", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen, router } = await openPalette(recorder);
    await typeSearch(FIRST_TERM);

    await screen.getByRole("option", { name: PRODUCT_NAME }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/products/1");
  });

  it("should_open_first_hit_when_pressing_enter_after_results_arrive", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen, router } = await openPalette(recorder);
    await typeSearch(FIRST_TERM);
    await expect.element(screen.getByRole("option", { name: PRODUCT_NAME })).toBeVisible();

    await userEvent.keyboard("{Enter}");

    await expect.poll(() => router.state.location.pathname).toBe("/products/1");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("should_open_next_hit_when_pressing_arrow_down_then_enter", async () => {
    const recorder: Recorder = { terms: [], aborted: [] };
    const { screen, router } = await openPalette(recorder);
    await typeSearch(FIRST_TERM);
    await expect.element(screen.getByRole("option", { name: PRODUCT_NAME })).toBeVisible();

    await userEvent.keyboard("{ArrowDown}{Enter}");

    await expect.poll(() => router.state.location.pathname).toBe("/customers/2");
  });
});
