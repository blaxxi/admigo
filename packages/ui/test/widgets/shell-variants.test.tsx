import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  Crumbs,
  Header,
  HeaderActions,
  IconRail,
  Main,
  NavTrigger,
  SectionPanel,
  Shell,
  Sidebar,
  TopBar,
} from "../../src";
import type { AdmigoLayoutProps } from "../../src";
import en from "../../src/shared/i18n/locales/en/admigo";
import { act } from "../act";
import { axeViolations } from "../axe";
import { createTenant } from "../../src/shared/tenancy";
import { signedInAuth } from "../msw/auth";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const USER = { id: 1, name: "Ada Admin", email: "ada@example.test" };
const SIDEBAR_COOKIE = "admigo_sidebar";
const PHONE = { width: 390, height: 800 };
const SALES = "Sales";
const CATALOG = "Catalog";
const TOOLTIP_DELAY_MS = 500;

function SidebarLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <Sidebar />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}

function RailLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <IconRail />
      <SectionPanel />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}

function TopLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <TopBar />
      <Main>
        <Header>
          <NavTrigger />
          <Crumbs />
          <HeaderActions />
        </Header>
        {children}
      </Main>
    </Shell>
  );
}

const LAYOUTS = [
  ["sidebar", SidebarLayout],
  ["rail", RailLayout],
  ["top", TopLayout],
] as const;

afterEach(() => {
  vi.useRealTimers();
  document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

describe.each(LAYOUTS)("%s shell", (_name, layout) => {
  it("should_open_search_from_the_button_and_the_shortcut", async () => {
    const { screen } = await renderShell("/orders", { layout });
    const palette = screen.getByRole("dialog", { name: en.search.title });

    await screen.getByRole("button", { name: en.shell.searchHint }).click();
    await expect.element(palette).toBeVisible();
    await userEvent.keyboard("{Escape}");
    const modifier = navigator.platform.startsWith("Mac") ? "Meta" : "Control";
    await userEvent.keyboard(`{${modifier}>}k{/${modifier}}`);

    await expect.element(palette).toBeVisible();
  });

  it("should_open_shortcuts_from_question_mark_and_the_button", async () => {
    const { screen } = await renderShell("/orders", { layout });
    const sheet = screen.getByRole("dialog", { name: en.shortcuts.title });

    await userEvent.keyboard("?");
    await expect.element(sheet).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await screen.getByRole("button", { name: en.shell.shortcutsButton }).click();

    await expect.element(sheet).toBeVisible();
  });

  it("should_switch_the_theme_from_the_header_tools", async () => {
    const { screen } = await renderShell("/orders", { layout });

    await screen.getByRole("button", { name: new RegExp(en.appearance.theme) }).click();
    await screen.getByRole("menuitemradio", { name: en.appearance.dark }).click();

    await expect.poll(() => document.documentElement.classList.contains("dark")).toBe(true);
    document.documentElement.classList.remove("dark");
    localStorage.clear();
  });

  it("should_open_about_from_the_admigo_mark", async () => {
    const { screen } = await renderShell("/orders", { layout });

    await screen.getByRole("button", { name: new RegExp(`^${en.appearance.about}`) }).click();

    await expect
      .element(screen.getByRole("dialog").getByRole("heading", { name: /^Admigo/ }))
      .toBeVisible();
  });

  it("should_offer_sign_out_in_the_account_menu", async () => {
    const { screen } = await renderShell("/orders", { layout, auth: signedInAuth(USER) });

    await screen.getByRole("button", { name: new RegExp(USER.name) }).click();

    await expect.element(screen.getByRole("menuitem", { name: en.shell.signOut })).toBeVisible();
  });

  it("should_go_to_a_resource_with_the_navigation_hotkeys", async () => {
    const { router, screen } = await renderShell("/", { layout });
    await expect.element(screen.getByRole("link", { name: /^Home/ }).first()).toBeVisible();

    await userEvent.keyboard("go");

    await expect.poll(() => router.state.location.pathname).toBe("/orders");
  });

  it("should_pass_axe_when_rendering_the_shell", async () => {
    await renderShell("/orders", { layout, auth: signedInAuth(USER) });

    const violations = await axeViolations();

    expect(violations).toEqual([]);
  });

  it("should_open_navigation_from_the_trigger_on_phones", async () => {
    const { screen } = await renderShell("/orders", { layout, viewport: PHONE });

    await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();

    await expect.element(page.getByRole("navigation", { name: en.shell.navigation })).toBeVisible();
  });
});

describe("rail shell sections", () => {
  it("should_show_the_current_section_in_the_panel_and_switch_on_click", async () => {
    const { screen } = await renderShell("/orders", { layout: RailLayout });
    const panel = screen.getByRole("heading", { level: 2, name: SALES });
    await expect.element(panel).toBeVisible();

    await screen.getByRole("button", { name: CATALOG }).click();

    await expect.element(screen.getByRole("heading", { level: 2, name: CATALOG })).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Products" })).toBeVisible();
  });

  it.each([
    ["/", "Home"],
    ["/orders", SALES],
  ])("should_fill_only_the_rail_item_of_the_current_place_on_%s", async (path, place) => {
    const { screen } = await renderShell(path, { layout: RailLayout });
    const catalog = screen.getByRole("button", { name: CATALOG });
    await catalog.click();
    await userEvent.unhover(catalog);
    await expect.element(screen.getByRole("heading", { level: 2, name: CATALOG })).toBeVisible();

    const filled = [...document.querySelectorAll<HTMLElement>('[data-slot="rail-item"]')]
      .filter((item) => getComputedStyle(item).backgroundColor !== "rgba(0, 0, 0, 0)")
      .map((item) => item.querySelector('[data-slot="rail-caption"]')?.textContent);
    expect(filled).toEqual([place]);
  });

  it("should_collapse_the_panel_from_the_header_trigger", async () => {
    const { screen } = await renderShell("/orders", { layout: RailLayout });

    await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();

    await expect
      .poll(() => document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state"))
      .toBe("collapsed");
  });
});

function QuietRailLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <IconRail captions={false} />
      <SectionPanel />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}

describe("account menu from an avatar", () => {
  it.each([
    ["rail", RailLayout],
    ["top", TopLayout],
  ] as const)(
    "should_name_the_account_and_sign_out_quietly_in_the_%s_shell",
    async (_name, layout) => {
      const { screen } = await renderShell("/orders", { layout, auth: signedInAuth(USER) });

      await screen.getByRole("button", { name: new RegExp(USER.name) }).click();

      const identity = () => document.querySelector('[data-slot="account-identity"]')?.textContent;
      await expect.poll(identity).toContain(USER.name);
      expect(identity()).toContain(USER.email);
      const signOut = screen.getByRole("menuitem", { name: en.shell.signOut });
      expect(signOut.element().getAttribute("data-variant")).toBe("default");
    },
  );
});

describe("account role", () => {
  it("should_show_the_role_when_the_membership_hides_its_workspace_key", async () => {
    const org = "10000000-0000-4000-8000-000000000005";
    const person = "20000000-0000-4000-8000-000000000049";
    const { screen } = await renderShell("/tasks", {
      layout: RailLayout,
      auth: signedInAuth({ id: person, name: "Lucia Moreno", email: "lucia@cedar.test" }),
      admin: teamflowAdmin(
        {
          organizations: [{ id: org, name: "Cedar Learning" }],
          memberships: [{ organization_id: org, user_id: person, role: "owner" }],
          profiles: [{ id: person, name: "Lucia Moreno" }],
          tasks: [],
        },
        [],
        {},
        {},
        { memberships: ["organization_id"] },
      ),
      tenant: createTenant({ resource: "organizations" }),
    });

    await screen.getByRole("button", { name: /Lucia Moreno/ }).click();

    await expect
      .poll(() => document.querySelector('[data-slot="account-identity"]')?.textContent)
      .toContain("Owner");
  });

  it("should_show_the_role_in_the_current_workspace", async () => {
    const org = "10000000-0000-4000-8000-000000000005";
    const person = "20000000-0000-4000-8000-000000000049";
    const { screen } = await renderShell("/tasks", {
      layout: RailLayout,
      auth: signedInAuth({ id: person, name: "Lucia Moreno", email: "lucia@cedar.test" }),
      admin: teamflowAdmin({
        organizations: [{ id: org, name: "Cedar Learning" }],
        memberships: [{ organization_id: org, user_id: person, role: "owner" }],
        profiles: [{ id: person, name: "Lucia Moreno" }],
        tasks: [],
      }),
      tenant: createTenant({ resource: "organizations" }),
    });

    await screen.getByRole("button", { name: /Lucia Moreno/ }).click();

    await expect
      .poll(() => document.querySelector('[data-slot="account-identity"]')?.textContent)
      .toContain("Owner");
  });
});

describe("rail captions", () => {
  const tooltip = () => document.querySelector('[data-slot="tooltip-content"]');
  const captions = () =>
    [...document.querySelectorAll('[data-slot="icon-rail"] [data-slot="rail-caption"]')].map(
      (node) => node.textContent,
    );

  it("should_name_every_rail_item_under_its_icon_by_default", async () => {
    const { screen } = await renderShell("/orders", { layout: RailLayout });
    await expect.element(screen.getByRole("heading", { level: 2, name: SALES })).toBeVisible();

    expect(captions()).toEqual(expect.arrayContaining([en.shell.home, SALES, CATALOG, "Admigo"]));
  });

  it("should_open_a_section_when_its_caption_is_clicked", async () => {
    const { screen } = await renderShell("/orders", { layout: RailLayout });

    const caption = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="icon-rail"] [data-slot="rail-caption"]',
      ),
    ].find((node) => node.textContent === CATALOG);
    const box = caption?.getBoundingClientRect();
    await userEvent.click(document.body, {
      position: {
        x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
        y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
      },
    });

    await expect.element(screen.getByRole("heading", { level: 2, name: CATALOG })).toBeVisible();
  });

  it("should_show_no_tooltip_over_the_open_panel_when_captions_are_hidden", async () => {
    const { screen } = await renderShell("/orders", { layout: QuietRailLayout });
    await expect.element(screen.getByRole("heading", { level: 2, name: SALES })).toBeVisible();

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      await userEvent.hover(screen.getByRole("link", { name: en.shell.home }));
      await vi.advanceTimersByTimeAsync(TOOLTIP_DELAY_MS);
    });

    expect(captions()).toEqual([]);
    expect(tooltip()).toBeNull();
  });

  it("should_name_a_rail_button_in_a_tooltip_when_captions_are_hidden_and_the_panel_is_collapsed", async () => {
    const { screen } = await renderShell("/orders", { layout: QuietRailLayout });
    await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();

    await userEvent.hover(screen.getByRole("link", { name: en.shell.home }));

    await expect.poll(() => tooltip()?.textContent).toBe(en.shell.home);
  });
});

describe("top bar shell", () => {
  it("should_list_a_section_in_its_menu_and_navigate", async () => {
    const { screen, router } = await renderShell("/", { layout: TopLayout });

    await screen.getByRole("button", { name: CATALOG }).click();
    await screen.getByRole("link", { name: "Products" }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/products");
  });

  it("should_hide_the_navigation_trigger_on_desktop", async () => {
    const { screen } = await renderShell("/orders", { layout: TopLayout });
    await expect
      .element(screen.getByRole("navigation", { name: en.shell.navigation }))
      .toBeVisible();

    const trigger = document.querySelector('[data-slot="nav-trigger"]');

    expect(trigger === null ? "none" : getComputedStyle(trigger).display).toBe("none");
  });
});
