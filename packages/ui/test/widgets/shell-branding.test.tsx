import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { IconRail, Main, SectionPanel, Shell, SignInScreen } from "../../src";
import type { AdmigoLayoutProps } from "../../src";
import { act } from "../act";
import { fakeSanctum, sanctumAuth } from "../msw/auth";
import { BRAND, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const INBOX = "Inbox";
const CAPTION = "Admin";

function InboxGlyph() {
  return <svg data-testid="inbox-glyph" viewBox="0 0 16 16" />;
}

const HOME_LINK = { label: INBOX, icon: <InboxGlyph /> };

function SplitSignIn() {
  return <SignInScreen layout="split" />;
}

function CenteredSignIn() {
  return <SignInScreen layout="centered" />;
}

function InlineSignIn() {
  return <SignInScreen layout="centered" lockup="inline" />;
}

function PickerSignIn() {
  return <SignInScreen layout="picker" />;
}

function RailLayout({ children }: AdmigoLayoutProps) {
  return (
    <Shell>
      <IconRail />
      <SectionPanel />
      <Main>{children}</Main>
    </Shell>
  );
}

function crumbTexts(): readonly string[] {
  const crumbs = document.querySelector('nav[aria-label="Breadcrumb"] ol');
  return [...(crumbs?.querySelectorAll(":scope > li:not([role=presentation])") ?? [])].map((item) =>
    item.textContent.trim(),
  );
}

describe("home link", () => {
  it("should_name_and_draw_the_home_row_from_the_home_link", async () => {
    const { screen } = await renderShell("/", { homeLink: HOME_LINK });

    const main = screen.getByRole("navigation", { name: "Main" });
    const home = main.getByRole("link", { name: INBOX });
    await expect.element(home).toHaveAttribute("aria-current", "page");
    expect(home.element().querySelector('[data-testid="inbox-glyph"]')).not.toBeNull();
    await expect.poll(crumbTexts).toEqual([BRAND, INBOX]);
    await expect.poll(() => document.title).toBe(`${INBOX} · ${BRAND}`);
  });

  it("should_name_the_home_button_in_the_icon_rail", async () => {
    const { screen } = await renderShell("/", { homeLink: HOME_LINK, layout: RailLayout });

    const rail = screen.getByRole("navigation", { name: "Sections" });
    const home = rail.getByRole("link", { name: INBOX });
    await expect.element(home).toHaveAttribute("aria-current", "page");
    expect(
      home.element().closest('[data-slot="rail-item"]')?.querySelector("svg")?.dataset["testid"],
    ).toBe("inbox-glyph");
  });

  it("should_offer_the_home_link_in_the_palette", async () => {
    const { screen } = await renderShell("/products", { homeLink: HOME_LINK });

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
    await act(() => userEvent.keyboard("inb"));

    await expect
      .element(screen.getByRole("dialog").getByRole("option", { name: INBOX }))
      .toBeVisible();
  });
});

describe("brand caption", () => {
  it("should_show_the_caption_under_the_name_in_the_sidebar", async () => {
    await renderShell("/products", { brand: { name: BRAND, caption: CAPTION } });

    await expect
      .poll(
        () =>
          document
            .querySelector('[data-slot="workspace-switcher"]')
            ?.querySelector('[data-slot="brand-caption"]')?.textContent,
      )
      .toBe(CAPTION);
    expect(document.querySelector('[data-slot="workspace-switcher"]')?.textContent).toContain(
      BRAND,
    );
  });

  it("should_show_the_caption_in_the_sign_in_lockup", async () => {
    const backend = fakeSanctum();
    await renderShell("/products", {
      auth: sanctumAuth(backend),
      brand: { name: BRAND, caption: CAPTION },
      signIn: SplitSignIn,
    });

    await expect
      .poll(
        () =>
          document
            .querySelector('[data-slot="sign-in-lockup"]')
            ?.querySelector('[data-slot="brand-caption"]')?.textContent,
      )
      .toBe(CAPTION);
  });

  it.each([
    ["centered", CenteredSignIn],
    ["picker", PickerSignIn],
  ])("should_show_the_name_and_caption_on_the_%s_sign_in", async (_, SignIn) => {
    const backend = fakeSanctum();
    await renderShell("/products", {
      auth: sanctumAuth(backend),
      brand: { name: BRAND, caption: CAPTION },
      signIn: SignIn,
    });

    const lockup = () =>
      document.querySelector('[data-slot="sign-in-header"] [data-slot="sign-in-lockup"]');
    await expect
      .poll(() => lockup()?.querySelector('[data-slot="brand-caption"]')?.textContent)
      .toBe(CAPTION);
    expect(lockup()?.textContent).toContain(BRAND);
  });

  it("should_write_the_name_and_caption_on_one_line_in_an_inline_lockup", async () => {
    const backend = fakeSanctum();
    await renderShell("/products", {
      auth: sanctumAuth(backend),
      brand: { name: BRAND, caption: CAPTION },
      signIn: InlineSignIn,
    });

    const lockup = () =>
      document.querySelector('[data-slot="sign-in-header"] [data-slot="sign-in-lockup"]');
    await expect.poll(() => lockup()?.textContent).toMatch(new RegExp(`${BRAND}/${CAPTION}$`, "u"));
    const name = [...(lockup()?.querySelectorAll("span") ?? [])].find(
      (part) => part.textContent === BRAND,
    );
    const caption = lockup()?.querySelector('[data-slot="brand-caption"]');
    expect(
      Math.abs(
        (name?.getBoundingClientRect().top ?? 0) - (caption?.getBoundingClientRect().top ?? 0),
      ),
    ).toBeLessThanOrEqual(2);
  });

  it("should_keep_only_the_logo_on_the_centered_sign_in_without_a_caption", async () => {
    const backend = fakeSanctum();
    const { screen } = await renderShell("/products", {
      auth: sanctumAuth(backend),
      brand: { name: BRAND },
      signIn: CenteredSignIn,
    });

    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelector('[data-slot="sign-in-lockup"]')).toBeNull();
  });
});
