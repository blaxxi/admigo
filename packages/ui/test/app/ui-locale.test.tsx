import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AdmigoApp } from "../../src";
import "../../src/app/styles/styles.css";
import { createTestAdmin } from "../factories";
import { DESKTOP, emptyLists } from "../shell";

const CHOICE_KEY = "admigo:ui-locale";
const POLISH_LANGUAGE = "Język";
const I18N = {
  defaultLocale: "en",
  locales: ["en", "pl"],
  overrides: { pl: { admigo: { shell: { language: POLISH_LANGUAGE } } } },
};

async function renderApp() {
  await page.viewport(DESKTOP.width, DESKTOP.height);
  return render(
    <AdmigoApp
      admin={createTestAdmin(emptyLists())}
      history={{ memory: "/products" }}
      i18n={I18N}
    />,
  );
}

async function openLanguages(screen: Awaited<ReturnType<typeof renderApp>>, label: string) {
  await screen.getByRole("button", { name: /account/i }).click();
  await screen.getByRole("menuitem", { name: new RegExp(label) }).click();
}

describe("interface language", () => {
  afterEach(() => {
    localStorage.removeItem(CHOICE_KEY);
  });

  it("should_switch_the_interface_language_from_the_account_menu_and_remember_it", async () => {
    const screen = await renderApp();

    await openLanguages(screen, "Language");
    await screen.getByRole("menuitemradio", { name: "Polski" }).click();

    await expect.poll(() => localStorage.getItem(CHOICE_KEY)).toBe("pl");
    await expect.poll(() => document.documentElement.lang).toBe("pl");
    await expect.element(screen.getByRole("menuitem", { name: /Język/ })).toBeVisible();
  });

  it("should_start_in_the_remembered_language", async () => {
    localStorage.setItem(CHOICE_KEY, "pl");
    const screen = await renderApp();

    await screen.getByRole("button", { name: /account/i }).click();

    await expect.element(screen.getByRole("menuitem", { name: /Język/ })).toBeVisible();
  });

  it("should_hide_the_switch_when_only_one_language_is_configured", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const screen = await render(
      <AdmigoApp admin={createTestAdmin(emptyLists())} history={{ memory: "/products" }} />,
    );

    await screen.getByRole("button", { name: /account/i }).click();

    await expect
      .element(screen.getByRole("menuitem", { name: /Language/ }))
      .not.toBeInTheDocument();
  });
});
