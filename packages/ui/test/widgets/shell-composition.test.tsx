import { useState } from "react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  AccountMenu,
  Header,
  Main,
  Navigation,
  Shell,
  Sidebar,
  TopBar,
  useNavigation,
  useShell,
  useTheme,
  useWorkspace,
} from "../../src";
import type { AdmigoLayoutProps } from "../../src";
import en from "../../src/shared/i18n/locales/en/admigo";
import { signedInAuth } from "../msw/auth";
import { axeViolations } from "../axe";
import { BRAND, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const USER = { id: 1, name: "Ada Admin", email: "ada@example.test" };
const HELP = { label: "Help center", href: "https://help.example.test" };
const BILLING = { label: "Billing portal", href: "https://billing.example.test" };
const SCRIPTED = { label: "Scripted link", href: "javascript:alert(1)" };
const LOGO = "Acme";
const FOOTER = "Support line";

function ToolsProbe(): ReactElement {
  const { openSearch, collapsed, setCollapsed } = useShell();
  const sections = useNavigation();
  const { setScheme } = useTheme();
  const { name } = useWorkspace();
  return (
    <div data-testid="probe">
      <span>{`${name} has ${String(sections.length)} sections`}</span>
      <span>{collapsed ? "collapsed" : "expanded"}</span>
      <button type="button" onClick={openSearch}>
        Find
      </button>
      <button type="button" onClick={() => setCollapsed(!collapsed)}>
        Fold
      </button>
      <button type="button" onClick={() => setScheme("dark")}>
        Night
      </button>
    </div>
  );
}

function SlottedLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell className="custom-shell">
      <Sidebar
        header={<strong data-testid="logo">{LOGO}</strong>}
        footer={
          <>
            <AccountMenu items={[BILLING, SCRIPTED]} />
            <span>{FOOTER}</span>
          </>
        }
      >
        <Navigation links={[{ label: HELP.label, href: HELP.href }]} />
      </Sidebar>
      <Main className="custom-main">
        <Header>
          <ToolsProbe />
        </Header>
        {children}
      </Main>
    </Shell>
  );
}

const changes = vi.fn<(collapsed: boolean) => void>();

function ControlledLayout({ children }: AdmigoLayoutProps): ReactElement {
  const [collapsed, setCollapsed] = useState(true);
  return (
    <Shell
      collapsed={collapsed}
      onCollapsedChange={(next) => {
        changes(next);
        setCollapsed(next);
      }}
    >
      <Sidebar />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}

function TopSlotsLayout({ children }: AdmigoLayoutProps): ReactElement {
  return (
    <Shell>
      <TopBar start={<strong>{LOGO}</strong>} end={<span>{FOOTER}</span>} />
      <Main>{children}</Main>
    </Shell>
  );
}

function sidebarState(): string | null | undefined {
  return document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state");
}

describe("composing the shell", () => {
  it("should_render_header_footer_and_custom_links_when_slots_are_given", async () => {
    const { screen } = await renderShell("/orders", {
      layout: SlottedLayout,
      auth: signedInAuth(USER),
    });

    await expect.element(screen.getByTestId("logo")).toHaveTextContent(LOGO);
    await expect.element(screen.getByText(FOOTER)).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: new RegExp(HELP.label) }))
      .toHaveAttribute("href", HELP.href);
    expect(document.querySelector(".custom-shell")).not.toBeNull();
    expect(document.querySelector("main.custom-main")).not.toBeNull();
  });

  it("should_give_an_external_link_an_icon_and_open_it_in_a_new_tab", async () => {
    const { screen } = await renderShell("/orders", {
      layout: SlottedLayout,
      auth: signedInAuth(USER),
    });

    const link = screen.getByRole("link", { name: new RegExp(HELP.label) });
    await expect.element(link).toHaveAttribute("target", "_blank");
    await expect.element(link).toHaveAttribute("rel", "noopener");
    const icon = link.element().querySelector('[data-slot="nav-link-icon"] svg');
    expect(icon).not.toBeNull();
    expect(link.element().querySelector('[data-slot="nav-link-external"]')).not.toBeNull();
  });

  it("should_add_custom_items_to_the_account_menu", async () => {
    const { screen } = await renderShell("/orders", {
      layout: SlottedLayout,
      auth: signedInAuth(USER),
    });

    await screen.getByRole("button", { name: new RegExp(USER.name) }).click();

    await expect.element(screen.getByRole("menuitem", { name: BILLING.label })).toBeVisible();
    await expect.element(screen.getByRole("menuitem", { name: en.shell.signOut })).toBeVisible();
  });

  it("should_drop_a_script_href_from_an_account_menu_item", async () => {
    const { screen } = await renderShell("/orders", {
      layout: SlottedLayout,
      auth: signedInAuth(USER),
    });

    await screen.getByRole("button", { name: new RegExp(USER.name) }).click();

    const scripted = screen.getByRole("menuitem", { name: SCRIPTED.label });
    await expect.element(scripted).toBeVisible();
    await expect.element(scripted).not.toHaveAttribute("href");
    await expect
      .element(screen.getByRole("menuitem", { name: BILLING.label }))
      .toHaveAttribute("href", BILLING.href);
  });

  it("should_drive_search_collapse_theme_and_workspace_from_hooks", async () => {
    const { screen } = await renderShell("/orders", { layout: SlottedLayout });
    await expect
      .element(screen.getByText(new RegExp(`^${BRAND} has \\d+ sections$`)))
      .toBeVisible();

    await screen.getByRole("button", { name: "Fold" }).click();
    await expect.poll(sidebarState).toBe("collapsed");
    await screen.getByRole("button", { name: "Night" }).click();
    await expect.poll(() => document.documentElement.classList.contains("dark")).toBe(true);
    await screen.getByRole("button", { name: "Find" }).click();

    await expect.element(screen.getByRole("dialog", { name: en.search.title })).toBeVisible();
    document.documentElement.classList.remove("dark");
    localStorage.clear();
  });

  it("should_follow_the_controlled_collapsed_state", async () => {
    const { screen } = await renderShell("/orders", { layout: ControlledLayout });
    await expect.poll(sidebarState).toBe("collapsed");

    await screen.getByRole("button", { name: en.shell.toggleSidebar }).click();

    expect(changes).toHaveBeenCalledWith(false);
    await expect.poll(sidebarState).toBe("expanded");
  });

  it("should_replace_the_top_bar_ends_when_slots_are_given", async () => {
    const { screen } = await renderShell("/orders", { layout: TopSlotsLayout });

    await expect.element(screen.getByText(LOGO)).toBeVisible();
    await expect.element(screen.getByText(FOOTER)).toBeVisible();
    await expect
      .element(screen.getByRole("navigation", { name: en.shell.navigation }))
      .toBeVisible();
  });

  it("should_leave_the_theme_switch_out_when_the_header_turns_it_off", async () => {
    function NoSwitch({ children }: AdmigoLayoutProps): ReactElement {
      return (
        <Shell>
          <Sidebar />
          <Main>
            <Header themeSwitch={false} />
            {children}
          </Main>
        </Shell>
      );
    }
    const { screen } = await renderShell("/orders", { layout: NoSwitch });

    await expect.element(screen.getByRole("button", { name: /Search/ }).first()).toBeVisible();
    expect(document.querySelector('[data-slot="theme-switch"]')).toBeNull();
  });

  it("should_hide_every_theme_control_when_the_app_pins_a_scheme", async () => {
    const { screen } = await renderShell("/orders", { colorScheme: "light" });
    await expect.element(screen.getByRole("button", { name: /Search/ }).first()).toBeVisible();

    expect(document.querySelector('[data-slot="theme-switch"]')).toBeNull();
    await screen
      .getByRole("button", { name: /Search/ })
      .first()
      .click();
    await expect.element(screen.getByRole("dialog")).toBeVisible();
    expect(screen.getByRole("option", { name: en.search.darkTheme }).query()).toBeNull();
    expect(screen.getByRole("option", { name: en.search.lightTheme }).query()).toBeNull();
  });

  it("should_offer_the_theme_switch_by_default", async () => {
    await renderShell("/orders");

    await expect.poll(() => document.querySelector('[data-slot="theme-switch"]')).not.toBeNull();
  });

  it.each(["light", "dark"] as const)(
    "should_have_no_axe_violations_in_a_shell_pinned_to_%s",
    async (scheme) => {
      const { screen } = await renderShell("/orders", { colorScheme: scheme });
      await expect.element(screen.getByRole("button", { name: /Search/ }).first()).toBeVisible();
      expect(document.documentElement.classList.contains("dark")).toBe(scheme === "dark");

      expect(await axeViolations()).toEqual([]);
    },
  );
});
