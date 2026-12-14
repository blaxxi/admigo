import { afterEach, describe, expect, it, vi } from "vitest";
import { signedInAuth } from "../msw/auth";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

vi.mock(import("@admigo/core"), async (importOriginal) => ({
  ...(await importOriginal()),
  VERSION: "1.0.0-beta.42",
}));

const VERSION = "1.0.0-beta.42";
const ATTRIBUTION = "About Admigo 1.0.0-beta.42";
const ABOUT = "Admigo 1.0.0-beta.42";
const ADMIGO_SITE = "https://admigo.dev";
const USER = { id: 1, name: "Ada Admin", email: "ada@example.test" };

afterEach(() => {
  document.cookie = "admigo_sidebar=; path=/; max-age=0";
});

describe("app shell released version", () => {
  it("should_show_the_version_badge_beside_the_wordmark", async () => {
    const { screen } = await renderShell("/orders");

    const link = screen.getByRole("button", { name: ATTRIBUTION, exact: true });
    expect(link.element().querySelector("svg")).not.toBeNull();
    expect(link.element().textContent).toBe(VERSION);
    await expect.element(link.getByText(VERSION, { exact: true })).toBeVisible();
  });

  it("should_show_the_mark_and_version_in_the_about_dialog", async () => {
    const { screen } = await renderShell("/orders", { auth: signedInAuth(USER) });

    await screen.getByRole("button", { name: ATTRIBUTION, exact: true }).click();

    const dialog = screen.getByRole("dialog", { name: ABOUT, exact: true });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole("heading", { name: ABOUT, exact: true })).toBeVisible();
    expect(dialog.element().querySelector("svg")).not.toBeNull();
    await expect
      .element(dialog.getByRole("button", { name: "Visit admigo.dev", exact: true }))
      .toHaveAttribute("href", ADMIGO_SITE);
  });

  it("should_keep_the_version_in_the_rail_label_and_tooltip", async () => {
    const { screen } = await renderShell("/orders");
    await screen.getByRole("button", { name: "Toggle sidebar", exact: true }).click();

    const link = screen.getByRole("button", { name: ATTRIBUTION, exact: true });
    expect(link.element().querySelector("svg")).not.toBeNull();
    expect(link.element().textContent).toBe("");
    expect(screen.getByText(ABOUT, { exact: true }).query()).toBeNull();
    await link.hover();
    await expect.element(screen.getByText(ABOUT, { exact: true })).toBeVisible();
  });
});
