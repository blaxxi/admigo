import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import en from "../../src/shared/i18n/locales/en/admigo";
import { keys } from "../../src/shared/api";
import { DefaultLayout } from "../../src/widgets/app-shell";
import { Crumbs } from "../../src/widgets/app-shell/ui/crumbs";
import { createTestAdmin, product } from "../factories";
import { focusClipFindings, scaleFindings } from "../gates";
import { allowMotion } from "../motion";
import { signedInAuth } from "../msw/auth";
import { renderWithProviders } from "../render";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

vi.mock(import("@admigo/core"), async (importOriginal) => ({
  ...(await importOriginal()),
  VERSION: "0.0.0",
}));

const ORDERED_LABELS = ["Orders", "Customers", "Products", "Tags", "Users", "API keys"];
const PRODUCT_ID = 7;
const PRODUCT_NAME = "Halo desk lamp";
const COLLAPSED = "collapsed";
const SIDEBAR_COOKIE = "admigo_sidebar";
const TOGGLE = "Toggle sidebar";
const SHORTCUTS_TITLE = "Keyboard shortcuts";
const SKIP_LINK = "Skip to content";
const MAIN_ID = "admigo-main";
const ADMIGO_SITE = "https://admigo.dev";
const USER_CARD_PX = 44;
const USER_AVATAR_PX = 28;
const NAME_CARD_PX = 32;
const NAME_AVATAR_PX = 20;
const ATTRIBUTION = "About Admigo";
const USER = { id: 1, name: "Ada Admin", email: "ada@example.test" };
const ACCOUNT = new RegExp(`^${USER.name}`);
const EXPANDED_PX = 240;
const RAIL_PX = 48;
const HEADER_PX = 44;
const NAV_ITEM_PX = 28;
const RAIL_BUTTON_PX = 32;
const RAIL_GAP_PX = 4;
const TRIGGER = { width: 240, height: 28 };

function sidebarState(): string | undefined {
  return document.querySelector<HTMLElement>('[data-slot="sidebar"]')?.dataset.state;
}

function box(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) throw new Error(`No ${selector}.`);
  return element.getBoundingClientRect();
}

function sidebarBox(): DOMRect {
  return box('[data-slot="sidebar-container"]');
}

async function focus(element: HTMLElement): Promise<void> {
  element.focus({ focusVisible: true } as FocusOptions);
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

afterEach(() => {
  document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

describe("app shell attribution", () => {
  it("should_open_about_from_the_wordmark", async () => {
    const { screen } = await renderShell("/orders");

    const mark = screen.getByRole("button", { name: ATTRIBUTION });
    expect(mark.element().querySelector("svg")).not.toBeNull();
    await mark.click();

    await expect.element(screen.getByRole("dialog", { name: "Admigo", exact: true })).toBeVisible();
  });

  it("should_keep_about_in_the_command_palette_when_attribution_is_off", async () => {
    const { screen } = await renderShell("/orders", { attribution: false });
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();

    await screen.getByRole("button", { name: "Search…" }).click();
    await screen.getByRole("option", { name: /About Admigo/ }).click();

    await expect.element(screen.getByRole("dialog", { name: "Admigo", exact: true })).toBeVisible();
  });

  it("should_hide_every_attribution_when_attribution_is_off", async () => {
    const { screen } = await renderShell("/orders", { attribution: false });
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();

    expect(document.querySelector(`a[href="${ADMIGO_SITE}"]`)).toBeNull();
  });

  it("should_show_the_mark_without_the_unreleased_version_in_the_about_dialog", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });

    await screen.getByRole("button", { name: ATTRIBUTION }).click();

    const dialog = screen.getByRole("dialog", { name: "Admigo", exact: true });
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().querySelector("svg")).not.toBeNull();
    expect(dialog.element().textContent).not.toContain("0.0.0");
  });
});

describe("app shell frame", () => {
  it("should_draw_no_sidebar_edge_when_the_content_panel_is_inset", async () => {
    document.documentElement.style.setProperty("--admigo-surface-inset", "1");
    try {
      const { screen } = await renderShell("/orders");
      await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();

      const container = document.querySelector('[data-slot="sidebar-container"]');
      if (container === null) throw new Error("No sidebar container.");
      expect(getComputedStyle(container).borderInlineEndWidth).toBe("0px");
    } finally {
      document.documentElement.style.removeProperty("--admigo-surface-inset");
    }
  });

  it("should_size_the_sidebar_header_and_nav_rows_to_the_spec", async () => {
    const { screen } = await renderShell("/orders");
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();

    expect(sidebarBox().width).toBe(EXPANDED_PX);
    const header = box('[data-slot="app-header"]');
    expect(header.height).toBe(HEADER_PX);
    expect(header.left).toBe(EXPANDED_PX);
    expect(header.top).toBe(0);
    const main = document.getElementById(MAIN_ID);
    expect(main?.getBoundingClientRect().left).toBe(EXPANDED_PX);
    expect(getComputedStyle(main ?? document.body).borderTopLeftRadius).toBe("0px");
    const paddings = getComputedStyle(
      document.querySelector('[data-slot="app-header"]') ?? document.body,
    );
    expect([paddings.paddingInlineStart, paddings.paddingInlineEnd]).toEqual(["12px", "12px"]);
    for (const link of screen
      .getByRole("navigation", { name: "Main" })
      .getByRole("link")
      .elements()) {
      expect(link.getBoundingClientRect().height).toBe(NAV_ITEM_PX);
    }
    const trigger = screen
      .getByRole("button", { name: en.shell.searchHint })
      .element()
      .getBoundingClientRect();
    expect({ width: trigger.width, height: trigger.height }).toEqual(TRIGGER);
  });

  it("should_put_search_and_breadcrumbs_in_the_app_header_only", async () => {
    const { screen } = await renderShell("/orders");
    await expect
      .element(screen.getByRole("navigation", { name: en.shell.breadcrumbs }))
      .toBeVisible();

    const header = document.querySelector('[data-slot="app-header"]');
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(header?.querySelector(`nav[aria-label="${en.shell.breadcrumbs}"]`)).not.toBeNull();
    expect(sidebar?.querySelector("input")).toBeNull();
    expect(document.querySelectorAll(`nav[aria-label="${en.shell.breadcrumbs}"]`)).toHaveLength(1);
  });

  it("should_open_the_palette_from_the_trigger", async () => {
    const { screen } = await renderShell("/orders");

    const palette = screen.getByRole("dialog", { name: en.search.title });
    await screen.getByRole("button", { name: en.shell.searchHint }).click();

    await expect.element(palette).toBeVisible();
  });

  it("should_open_the_palette_with_the_shortcut", async () => {
    const screen = await renderWithProviders(<DefaultLayout>{null}</DefaultLayout>, {
      admin: createTestAdmin(emptyLists()),
      path: "/orders",
    });
    await expect.element(screen.getByRole("button", { name: en.shell.searchHint })).toBeVisible();

    const modifier = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
    await userEvent.keyboard(`{${modifier}>}k{/${modifier}}`);

    await expect
      .element(screen.getByRole("dialog", { name: en.search.title }), { timeout: 1_000 })
      .toBeVisible();
    await expect.element(screen.getByRole("combobox")).toHaveFocus();
  }, 2_000);

  it("should_stay_on_the_scale_and_unclipped_when_focus_moves_through_the_shell", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
    const shell = document.querySelector('[data-slot="sidebar-wrapper"]') ?? document.body;
    const chrome = [
      '[data-slot="sidebar"]',
      '[data-slot="app-header"]',
      '[data-slot="list-header"]',
    ];

    for (const selector of chrome) {
      const region = document.querySelector(selector) ?? document.body;
      expect(
        scaleFindings(region).map((finding) => `${finding.element} ${finding.detail}`),
      ).toEqual([]);
    }
    for (const selector of chrome) {
      const region = document.querySelector(selector) ?? shell;
      const clipped = await focusClipFindings(region, focus);
      expect(clipped.map((finding) => `${finding.element} ${finding.detail}`)).toEqual([]);
    }
  });
});

describe("app shell navigation", () => {
  it("should_draw_monochrome_nav_icons_without_object_tiles", async () => {
    const { screen } = await renderShell("/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await expect.element(nav.getByRole("link", { name: "Orders" })).toBeVisible();

    const element = nav.element();
    expect(element.querySelectorAll('[data-slot="object-tile"], [data-hue]')).toHaveLength(0);
    const orders = nav.getByRole("link", { name: "Orders" }).element();
    expect(getComputedStyle(orders).fontWeight).toBe("500");
    expect(orders.getBoundingClientRect().height).toBe(NAV_ITEM_PX);
  });

  it("should_put_home_above_the_resource_groups", async () => {
    const { screen } = await renderShell("/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await expect.element(nav.getByRole("button", { name: "Hide Catalog" })).toBeVisible();

    const home = nav.getByRole("link", { name: "Home" }).element().getBoundingClientRect();
    const label = nav
      .getByRole("button", { name: "Hide Catalog" })
      .element()
      .getBoundingClientRect();
    expect(home.bottom).toBeLessThanOrEqual(label.top);
    expect(
      [...document.querySelectorAll('[data-slot="nav-group"]')].map((group) => group.textContent),
    ).toEqual(["Catalog", "Sales", "Team", "Developers"]);
  });

  it("should_collapse_a_group_and_remember_it", async () => {
    const first = await renderShell("/");
    const nav = first.screen.getByRole("navigation", { name: "Main" });
    await nav.getByRole("button", { name: "Hide Sales" }).click();

    expect(nav.getByRole("link", { name: "Orders" }).query()).toBeNull();
    await first.screen.unmount();
    const second = await renderShell("/");
    const again = second.screen.getByRole("navigation", { name: "Main" });
    await expect.element(again.getByRole("button", { name: "Show Sales" })).toBeVisible();
    await again.getByRole("button", { name: "Show Sales" }).click();
    await expect.element(again.getByRole("link", { name: "Orders" })).toBeVisible();
  });

  it("should_list_listable_resources_by_group_in_config_order", async () => {
    const admin = createTestAdmin(emptyLists(), {
      order: ["orders", "products", "customers", "categories"],
      resources: { categories: { operations: { list: false } } },
    });
    const { screen } = await renderShell("/", { admin });

    const nav = screen.getByRole("navigation", { name: "Main" });
    await expect.element(nav.getByRole("link").first()).toBeVisible();

    const names = nav
      .getByRole("link")
      .elements()
      .map((link) => link.textContent);
    expect(names).toEqual([en.shell.home, ...ORDERED_LABELS]);
  });

  it("should_mark_home_and_the_current_resource_with_aria_current", async () => {
    const { screen, router } = await renderShell("/");
    const nav = screen.getByRole("navigation", { name: "Main" });

    await expect
      .element(nav.getByRole("link", { name: en.shell.home }))
      .toHaveAttribute("aria-current", "page");
    await router.navigate({ to: "/products" });
    await expect
      .element(nav.getByRole("link", { name: "Products" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("should_name_the_create_crumb_after_the_item_being_created", async () => {
    const { screen } = await renderShell("/products/new");
    const crumbs = screen.getByRole("navigation", { name: en.shell.breadcrumbs });

    await expect.element(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();

    const heading = screen.getByRole("heading", { level: 1 }).element().textContent ?? "";
    const items = crumbs.element().querySelectorAll("li");
    expect(heading).not.toBe("");
    expect(items[items.length - 1]?.textContent).toBe(heading);
  });

  it("should_slide_one_shared_highlight_to_the_current_nav_item", async () => {
    await allowMotion();
    const { screen, router } = await renderShell("/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await router.navigate({ to: "/products" });
    const link = nav.getByRole("link", { name: "Products" });
    await expect.element(link).toHaveAttribute("aria-current", "page");

    const highlight = document.querySelector<HTMLElement>('[data-slot="nav-highlight"]');
    const target = link.element().getBoundingClientRect();
    await expect
      .poll(() => Math.round(highlight?.getBoundingClientRect().top ?? -1))
      .toBe(Math.round(target.top));
    expect(Math.round(highlight?.getBoundingClientRect().height ?? 0)).toBe(
      Math.round(target.height),
    );
    expect(getComputedStyle(highlight ?? document.body).transitionProperty).toContain("transform");
    expect(getComputedStyle(link.element()).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("should_tint_the_current_nav_item_with_the_accent_when_the_theme_asks", async () => {
    const { screen } = await renderShell("/products");
    const link = screen.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: "Products",
    });
    await expect.element(link).toHaveAttribute("aria-current", "page");
    const highlight = () =>
      getComputedStyle(
        document.querySelector<HTMLElement>('[data-slot="nav-highlight"]') ?? document.body,
      ).backgroundColor;
    const neutral = { text: getComputedStyle(link.element()).color, fill: highlight() };

    document.documentElement.style.setProperty("--admigo-nav-accent", "1");
    try {
      await expect.poll(() => getComputedStyle(link.element()).color).not.toBe(neutral.text);
      expect(highlight()).not.toBe(neutral.fill);
    } finally {
      document.documentElement.style.removeProperty("--admigo-nav-accent");
    }
  });

  it("should_compose_the_footer_as_a_two_line_user_card_above_a_quiet_attribution", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });

    const card = screen.getByRole("button", { name: ACCOUNT }).element();
    const avatar = card.querySelector('[data-slot="avatar"]')?.getBoundingClientRect();
    expect(card.getBoundingClientRect().height).toBe(USER_CARD_PX);
    expect(avatar?.width).toBe(USER_AVATAR_PX);
    expect(card.textContent).toContain(USER.email);
    const link = screen.getByRole("button", { name: ATTRIBUTION }).element();
    const mark = link.querySelector("svg")?.getBoundingClientRect();
    expect(Math.abs((mark?.left ?? 0) - (avatar?.left ?? -1))).toBeLessThanOrEqual(1);
    expect(link.textContent).toBe("");
    expect(link.getBoundingClientRect().top).toBeGreaterThan(card.getBoundingClientRect().bottom);
  });

  it("should_mark_a_user_card_whose_session_knows_only_a_name", async () => {
    const login = { id: 2, name: "admin" };
    const { screen } = await renderShell("/orders", { auth: signedInAuth(login) });

    const card = screen.getByRole("button", { name: /^admin/ }).element();

    expect(card.hasAttribute("data-name-only")).toBe(true);
  });

  it("should_size_a_name_only_user_card_as_a_one_line_row", async () => {
    const login = { id: 2, name: "admin" };
    const { screen } = await renderShell("/orders", { auth: signedInAuth(login) });

    const card = screen.getByRole("button", { name: /^admin/ }).element();
    const avatar = card.querySelector('[data-slot="avatar"]')?.getBoundingClientRect();

    expect(card.getBoundingClientRect().height).toBe(NAME_CARD_PX);
    expect(avatar?.width).toBe(NAME_AVATAR_PX);
  });

  it("should_not_mark_a_user_card_that_shows_an_email", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });

    const card = screen.getByRole("button", { name: ACCOUNT }).element();

    expect(card.hasAttribute("data-name-only")).toBe(false);
  });

  it("should_not_repeat_a_role_that_reads_the_same_as_the_name", async () => {
    const admin = { ...USER, name: "Admin", role: "admin" };
    const { screen } = await renderShell("/orders", { auth: signedInAuth(admin) });

    await screen.getByRole("button", { name: /^Admin/ }).click();

    const identity = () =>
      document.querySelector('[role="menu"] [data-slot="account-identity"]')?.textContent;
    await expect.poll(identity).toContain("Admin");
    expect(identity()?.match(/admin/giu)).toHaveLength(1);
  });

  it("should_keep_only_account_items_in_the_user_menu", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });

    await screen.getByRole("button", { name: ACCOUNT }).click();

    await expect.element(screen.getByRole("menuitem", { name: en.shell.signOut })).toBeVisible();
    expect(screen.getByRole("menu").element().textContent).not.toContain(USER.email);
    const identity = document.querySelector('[role="menu"] [data-slot="account-identity"]');
    expect(identity?.textContent).toContain(USER.name);
    expect(identity?.querySelector('[data-slot="avatar"]')).not.toBeNull();
    expect(screen.getByRole("menuitem", { name: /About Admigo/ }).query()).toBeNull();
    expect(screen.getByRole("menuitemradio").query()).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Keyboard shortcuts/ }).query()).toBeNull();
    expect(screen.getByRole("menu").getByRole("link", { name: ATTRIBUTION }).query()).toBeNull();
    expect(screen.getByRole("menu").element().textContent).not.toMatch(/v\d+\.\d+\.\d+/u);
    expect(document.body.textContent).not.toMatch(/Density|Comfortable|Compact/);
  });

  it("should_link_the_brand_home_without_a_menu_when_there_are_no_workspaces", async () => {
    const { screen } = await renderShell("/orders");

    const brand = document.querySelector('[data-slot="workspace-switcher"]');
    expect(brand?.tagName).toBe("A");
    expect(brand?.getAttribute("aria-haspopup")).toBeNull();
    expect(brand?.querySelector('[data-slot="chevron"]')).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Keyboard shortcuts/ }).query()).toBeNull();
  });

  it("should_switch_the_theme_from_the_header", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });
    const header = screen.getByRole("button", { name: en.appearance.theme });

    await header.click();
    await expect
      .element(screen.getByRole("menuitemradio", { name: en.appearance.system }))
      .toHaveAttribute("aria-checked", "true");
    await screen.getByRole("menuitemradio", { name: en.appearance.dark }).click();

    try {
      await expect.poll(() => document.documentElement.classList.contains("dark")).toBe(true);
    } finally {
      localStorage.removeItem("admigo.color-scheme");
    }
  });

  it("should_collapse_to_a_rail_of_32px_buttons_and_remember_it", async () => {
    const first = await renderShell("/orders");
    await first.screen.getByRole("button", { name: TOGGLE }).click();
    await expect.poll(sidebarState).toBe(COLLAPSED);
    await expect.poll(() => sidebarBox().width).toBe(RAIL_PX);

    const links = first.screen
      .getByRole("navigation", { name: "Main" })
      .getByRole("link")
      .elements();
    const rects = links.map((link) => link.getBoundingClientRect());
    for (const rect of rects)
      expect([rect.width, rect.height]).toEqual([RAIL_BUTTON_PX, RAIL_BUTTON_PX]);
    for (const list of document.querySelectorAll('[data-slot="nav-section"] ul')) {
      const items = [...list.querySelectorAll("a")].map((link) => link.getBoundingClientRect());
      for (let index = 1; index < items.length; index += 1)
        expect((items[index]?.top ?? 0) - (items[index - 1]?.bottom ?? 0)).toBe(RAIL_GAP_PX);
    }
    for (const avatar of document.querySelectorAll('[data-slot="sidebar"] [data-slot="avatar"]')) {
      expect(avatar.getBoundingClientRect().width).toBeLessThanOrEqual(USER_AVATAR_PX);
    }
    await first.screen.unmount();

    const second = await renderShell("/orders");
    await expect.element(second.screen.getByRole("button", { name: TOGGLE })).toBeInTheDocument();
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE}=false`);
    expect(sidebarState()).toBe(COLLAPSED);
  });

  it("should_open_shortcuts_when_pressing_question_mark", async () => {
    const { screen } = await renderShell("/orders");
    await expect.element(screen.getByRole("navigation", { name: "Main" })).toBeVisible();

    await userEvent.keyboard("?");

    await expect.element(screen.getByRole("dialog", { name: SHORTCUTS_TITLE })).toBeVisible();
  });

  it("should_move_focus_to_main_when_skip_link_is_used", async () => {
    const { screen } = await renderShell("/orders");
    await expect.element(screen.getByRole("link", { name: SKIP_LINK })).toBeInTheDocument();

    await userEvent.tab();
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => document.activeElement?.id).toBe(MAIN_ID);
  });
});

describe("breadcrumbs", () => {
  it("should_show_record_title_in_crumbs_when_record_is_cached", async () => {
    const client = new QueryClient();
    client.setQueryData(
      keys.record("products", String(PRODUCT_ID)),
      product(PRODUCT_ID, { name: PRODUCT_NAME }),
    );

    const screen = await renderWithProviders(<Crumbs />, {
      client,
      path: `/products/${PRODUCT_ID}`,
    });

    await expect.element(screen.getByText(PRODUCT_NAME)).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Products" })).toBeVisible();
  });

  it.each([1440, 1100])("should_show_the_workspace_crumb_at_%ipx", async (width) => {
    const { screen } = await renderShell("/orders", { viewport: { width, height: 800 } });

    const crumbs = screen.getByRole("navigation", { name: en.shell.breadcrumbs });
    await expect.element(crumbs.getByRole("link", { name: "Lumen Store" })).toBeVisible();
    await expect.element(crumbs.getByRole("list").getByText("Orders")).toBeVisible();
  });

  it.each([900, 640])("should_drop_the_workspace_crumb_at_%ipx", async (width) => {
    const { screen } = await renderShell("/orders", { viewport: { width, height: 800 } });

    const crumbs = screen.getByRole("navigation", { name: en.shell.breadcrumbs });
    await expect.element(crumbs.getByRole("list").getByText("Orders")).toBeVisible();
    expect(crumbs.getByRole("link", { name: "Lumen Store" }).elements()).toHaveLength(0);
  });

  it("should_show_only_a_back_link_at_390px", async () => {
    const { screen } = await renderShell("/orders/22", { viewport: { width: 390, height: 800 } });

    const crumbs = screen.getByRole("navigation", { name: en.shell.breadcrumbs });
    await expect.element(crumbs.getByRole("link", { name: "Orders" })).toBeVisible();
    const visible = crumbs
      .getByRole("link")
      .elements()
      .filter((link) => link.checkVisibility());
    expect(visible.map((link) => link.textContent)).toEqual(["Orders"]);
  });

  it("should_fold_middle_crumbs_into_a_menu_when_they_overflow", async () => {
    const { screen } = await renderShell("/orders/22/edit", {
      viewport: { width: 1100, height: 800 },
    });
    await page.viewport(1040, 800);
    const header = document.querySelector<HTMLElement>('[data-slot="app-header"] nav');
    if (header !== null) header.style.maxWidth = "120px";

    await expect.element(screen.getByRole("button", { name: en.shell.hiddenCrumbs })).toBeVisible();
  });
});

describe("mobile navigation", () => {
  it("should_close_the_off_canvas_sidebar_after_navigating_at_390px", async () => {
    const { screen, router } = await renderShell("/orders", {
      viewport: { width: 390, height: 800 },
    });
    await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();
    const sheet = screen.getByRole("dialog");
    await expect.element(sheet).toBeVisible();

    await sheet.getByRole("link", { name: "Products" }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/products");
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("should_close_the_off_canvas_sidebar_when_choosing_the_current_page_below_1024px", async () => {
    const { screen, router } = await renderShell("/orders", {
      viewport: { width: 900, height: 800 },
    });
    await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();
    const sheet = screen.getByRole("dialog");
    await expect.element(sheet).toBeVisible();

    await sheet.getByRole("link", { name: "Orders" }).click();

    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    expect(router.state.location.pathname).toBe("/orders");
  });
});
