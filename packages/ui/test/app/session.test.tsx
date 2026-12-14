import { AdminError } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import en from "../../src/shared/i18n/locales/en/admigo";
import { axeViolations } from "../axe";
import { createTestAdmin, customer, product } from "../factories";
import {
  at,
  customAuth,
  EXPECTED_USER,
  fakeSanctum,
  LUMEN_LOGIN,
  sanctumAuth,
  signedInAuth,
} from "../msw/auth";
import { lumen } from "../msw/lumen";
import { clearToasts, expectToast } from "../toast";
import { emptyLists, renderShell, SIGN_IN_TITLE } from "../shell";
import type { AuthMechanism } from "../../src/shared/auth";
import "../../src/app/styles/styles.css";

const UNAUTHORIZED = 401;
const SERVER_ERROR = 500;
const ACCOUNT = /, Account/;
const NEW_NAME = "Unsaved Name";
const NEW_EMAIL = "unsaved@example.test";

async function expireOnSave(screen: Awaited<ReturnType<typeof renderShell>>["screen"]) {
  await screen.getByLabelText("Name", { exact: true }).fill(NEW_NAME);
  await screen.getByLabelText("Email", { exact: true }).fill(NEW_EMAIL);
  await screen.getByRole("button", { name: "Create" }).click();
}

async function signedInShell(path: string, onList: () => void = () => undefined) {
  const backend = fakeSanctum(true);
  const auth = sanctumAuth(backend);
  const admin = createTestAdmin(
    [
      ...backend.handlers,
      lumen.list("products", [product(1)], async () => {
        onList();
      }),
      lumen.create("customers", customer(9, { name: NEW_NAME })),
      ...emptyLists(),
    ],
    {},
    { headers: auth.headers, query: auth.query, recover: auth.refresh },
  );
  const shell = await renderShell(path, { admin, auth });
  return { ...shell, backend, auth };
}

describe("session lifecycle", () => {
  afterEach(async () => {
    await commands.emulateColorScheme("light");
  });

  it("should_show_the_signed_in_user_from_the_mechanism", async () => {
    const { screen } = await signedInShell("/products");

    await expect
      .poll(() => screen.getByRole("button", { name: ACCOUNT }).element().textContent)
      .toContain(EXPECTED_USER.name);
  });

  it("should_ask_to_sign_in_again_over_the_page_and_keep_unsaved_input", async () => {
    const { screen, backend } = await signedInShell("/customers/new");
    const name = screen.getByLabelText("Name", { exact: true });
    await name.fill(NEW_NAME);
    await screen.getByLabelText("Email", { exact: true }).fill(NEW_EMAIL);
    backend.endSession();

    await screen.getByRole("button", { name: "Create" }).click();

    const dialog = screen.getByRole("dialog", { name: en.auth.reauth.title });
    await expect.element(dialog).toBeVisible();
    expect(document.body.textContent).not.toContain(en.notifications.create.error);
    const identifier = dialog.getByLabelText(en.auth.signIn.email);
    await expect.element(identifier).toHaveValue(EXPECTED_USER.email);
    await expect.element(identifier).toHaveAttribute("readonly");
    await expect
      .element(dialog.getByLabelText(en.auth.signIn.password, { exact: true }))
      .toHaveFocus();
    await dialog
      .getByLabelText(en.auth.signIn.password, { exact: true })
      .fill(LUMEN_LOGIN.password);
    await dialog.getByRole("button", { name: en.auth.signIn.submit }).click();

    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(name).toHaveValue(NEW_NAME);
    expect(backend.signedIn()).toBe(true);
  });

  it("should_keep_the_dialog_open_and_explain_when_the_password_is_wrong", async () => {
    const { screen, backend } = await signedInShell("/customers/new");
    backend.endSession();
    await expireOnSave(screen);
    const dialog = screen.getByRole("dialog", { name: en.auth.reauth.title });

    await dialog.getByLabelText(en.auth.signIn.password, { exact: true }).fill("wrong");
    await dialog.getByRole("button", { name: en.auth.signIn.submit }).click();

    await expect
      .element(dialog.getByRole("alert").filter({ hasText: en.auth.failure.invalid }))
      .toBeVisible();
    await expect.element(dialog).toBeVisible();
  });

  it("should_sign_out_from_the_re_auth_dialog", async () => {
    const { router, screen, backend } = await signedInShell("/customers/new");
    backend.endSession();
    await expireOnSave(screen);

    await screen
      .getByRole("dialog", { name: en.auth.reauth.title })
      .getByRole("button", { name: en.auth.reauth.signOut })
      .click();

    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
    expect(router.state.location.search).toEqual({ redirect: "/customers/new" });
  });

  it("should_stay_signed_in_and_offer_a_retry_when_sign_out_fails", async () => {
    const backend = fakeSanctum(true);
    let failing = true;
    const auth = sanctumAuth({
      ...backend,
      handlers: [
        http.post(at("/logout"), () =>
          failing ? HttpResponse.json({}, { status: SERVER_ERROR }) : undefined,
        ),
        ...backend.handlers,
      ],
    });
    const admin = createTestAdmin(
      [...backend.handlers, lumen.list("products", [product(1)]), ...emptyLists()],
      {},
      { headers: auth.headers, query: auth.query, recover: auth.refresh },
    );
    const { screen } = await renderShell("/products", { admin, auth });
    await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();

    await screen.getByRole("button", { name: ACCOUNT }).click();
    await screen.getByRole("menuitem", { name: en.shell.signOut }).click();

    await expectToast(en.shell.signOutFailed);
    await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();
    expect(backend.signedIn()).toBe(true);
    failing = false;
    await screen.getByRole("button", { name: en.shell.retrySignOut }).click();
    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
    expect(backend.signedIn()).toBe(false);
    await clearToasts();
  });

  it("should_sign_out_from_the_user_menu_and_drop_cached_data", async () => {
    const onList = vi.fn();
    const { router, screen, backend } = await signedInShell("/products", onList);
    await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();
    const fetched = onList.mock.calls.length;

    await screen.getByRole("button", { name: ACCOUNT }).click();
    await screen.getByRole("menuitem", { name: en.shell.signOut }).click();
    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
    expect(backend.signedIn()).toBe(false);
    expect(router.state.location.pathname).toBe("/sign-in");
    await screen.getByLabelText(en.auth.signIn.email).fill(LUMEN_LOGIN.email);
    await screen
      .getByLabelText(en.auth.signIn.password, { exact: true })
      .fill(LUMEN_LOGIN.password);
    await screen.getByRole("button", { name: en.auth.signIn.submit }).click();

    await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();
    expect(onList.mock.calls.length).toBeGreaterThan(fetched);
  });

  it("should_show_the_session_ended_screen_when_auth_lives_outside_the_app", async () => {
    const admin = createTestAdmin([lumen.failList("products", UNAUTHORIZED), ...emptyLists()]);
    const { screen } = await renderShell("/products", { admin });

    await expect
      .element(screen.getByRole("heading", { name: en.auth.ended.externalTitle }))
      .toBeVisible();
    await expect.element(screen.getByRole("button", { name: en.auth.ended.reload })).toBeVisible();
  });

  it("should_sign_in_again_through_a_popup_for_redirect_sign_in", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.resolve());
    const base = signedInAuth();
    const auth = { ...base, method: { kind: "redirect", provider: "Acme ID" } as const, login };
    const admin = createTestAdmin([lumen.failList("products", UNAUTHORIZED), ...emptyLists()]);
    const { screen } = await renderShell("/products", { admin, auth });

    const dialog = screen.getByRole("dialog", { name: en.auth.reauth.title });
    await dialog.getByRole("button", { name: "Continue with Acme ID" }).click();

    expect(login).toHaveBeenCalledWith({
      kind: "redirect",
      returnTo: "/products",
      callbackUrl: `${location.origin}/sign-in/callback`,
      provider: "Acme ID",
      popup: true,
    });
  });

  it.each(["light", "dark"] as const)(
    "should_pass_axe_with_the_re_auth_dialog_open_in_%s_mode",
    async (scheme) => {
      await commands.emulateColorScheme(scheme);
      const { screen, backend } = await signedInShell("/customers/new");
      backend.endSession();
      await expireOnSave(screen);
      await expect
        .element(screen.getByRole("dialog", { name: en.auth.reauth.title }))
        .toBeVisible();

      expect(await axeViolations()).toEqual([]);
    },
  );

  it("should_show_the_access_ended_screen_without_axe_violations", async () => {
    const auth = customAuth({
      currentUser: () => Promise.reject(new AdminError("forbidden", "disabled")),
    });
    const { screen } = await renderShell("/products", { auth });

    await expect.element(screen.getByRole("heading", { name: en.auth.ended.title })).toBeVisible();
    expect(await axeViolations()).toEqual([]);
  });
});
