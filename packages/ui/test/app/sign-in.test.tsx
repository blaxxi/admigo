import { AdminError } from "@admigo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";
import en from "../../src/shared/i18n/locales/en/admigo";
import { axeViolations } from "../axe";
import { createTestAdmin, product } from "../factories";
import { customAuth, EXPECTED_USER, fakeSanctum, LUMEN_LOGIN, sanctumAuth } from "../msw/auth";
import type { FakeBackend } from "../msw/auth";
import { lumen } from "../msw/lumen";
import { BRAND, emptyLists, renderShell, SIGN_IN_TITLE } from "../shell";
import type { AuthMechanism } from "../../src/shared/auth";
import "../../src/app/styles/styles.css";

const LOCKED = 423;
const THROTTLED = 429;
const DISABLED = 403;
const SERVER_ERROR = 500;
const SECRET = "secret detail";

function lumenAdmin(backend: FakeBackend, auth: AuthMechanism) {
  return createTestAdmin(
    [...backend.handlers, lumen.list("products", [product(1)]), ...emptyLists()],
    {},
    { headers: auth.headers, query: auth.query, recover: auth.refresh },
  );
}

async function openSignIn(path = "/products", backend = fakeSanctum()) {
  const auth = sanctumAuth(backend);
  const shell = await renderShell(path, { admin: lumenAdmin(backend, auth), auth });
  await expect.element(shell.screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
  return { ...shell, backend, auth };
}

function failure(screen: Awaited<ReturnType<typeof openSignIn>>["screen"], message: string) {
  return screen.getByRole("alert").filter({ hasText: message });
}

async function fillCredentials(
  screen: Awaited<ReturnType<typeof openSignIn>>["screen"],
  password: string = LUMEN_LOGIN.password,
) {
  await screen.getByLabelText(en.auth.signIn.email).fill(LUMEN_LOGIN.email);
  await screen.getByLabelText(en.auth.signIn.password, { exact: true }).fill(password);
  await screen.getByRole("button", { name: en.auth.signIn.submit }).click();
}

describe("sign-in page", () => {
  afterEach(async () => {
    await commands.emulateColorScheme("light");
  });

  it("should_send_a_signed_out_visitor_to_the_sign_in_page_and_remember_the_target", async () => {
    const { router, screen } = await openSignIn("/products?sort=-name");

    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.location.search).toEqual({ redirect: "/products?sort=-name" });
    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
    expect(document.title).toBe(`${en.auth.signIn.documentTitle} · ${BRAND}`);
  });

  it("should_mark_the_fields_for_password_managers", async () => {
    const { screen } = await openSignIn();

    const email = screen.getByLabelText(en.auth.signIn.email).element();
    const password = screen.getByLabelText(en.auth.signIn.password, { exact: true }).element();
    expect(email.getAttribute("autocomplete")).toBe("username");
    expect(email.getAttribute("type")).toBe("email");
    expect(email.getAttribute("name")).toBe("username");
    expect(password.getAttribute("autocomplete")).toBe("current-password");
    expect(password.getAttribute("type")).toBe("password");
    expect(email.closest("form")?.getAttribute("method")).toBe("post");
    expect(screen.getByRole("checkbox").query()).toBeNull();
  });

  it("should_sign_in_and_open_the_requested_page", async () => {
    const { router, screen, backend } = await openSignIn("/products");

    await fillCredentials(screen);

    await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();
    expect(router.state.location.pathname).toBe("/products");
    expect(backend.signedIn()).toBe(true);
  });

  it("should_say_the_credentials_are_wrong_without_server_details_and_refocus_the_password", async () => {
    const { screen } = await openSignIn();

    await fillCredentials(screen, "wrong");

    await expect.element(failure(screen, en.auth.failure.invalid)).toBeVisible();
    expect(document.body.textContent).not.toContain(SECRET);
    const password = screen.getByLabelText(en.auth.signIn.password, { exact: true });
    await expect.element(password).toHaveValue("");
    await expect.element(password).toHaveFocus();
    await expect.element(password).toHaveAttribute("aria-invalid", "true");
  });

  it.each([
    [LOCKED, en.auth.failure.locked],
    [THROTTLED, en.auth.failure.throttled],
    [SERVER_ERROR, en.auth.failure.unknown],
  ])("should_explain_a_%i_answer_without_server_details", async (status, message) => {
    const backend = fakeSanctum();
    backend.answerLogin(status);
    const { screen } = await openSignIn("/products", backend);

    await fillCredentials(screen);

    await expect.element(failure(screen, message)).toBeVisible();
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it("should_say_the_server_is_unreachable_when_the_network_fails", async () => {
    const backend = fakeSanctum();
    const auth = sanctumAuth(backend, { fetch: () => Promise.reject(new TypeError("offline")) });
    const failing = customAuth({
      method: auth.method,
      login: auth.login,
      currentUser: () => Promise.resolve(undefined),
    });
    const { screen } = await renderShell("/products", {
      admin: lumenAdmin(backend, failing),
      auth: failing,
    });

    await fillCredentials(screen);

    await expect.element(failure(screen, en.auth.failure.network)).toBeVisible();
  });

  it("should_ask_for_missing_fields_before_sending_anything", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.resolve());
    const auth = customAuth({
      method: { kind: "password", identifier: "email", remember: false },
      login,
    });
    const { screen } = await renderShell("/products", { auth });

    await screen.getByRole("button", { name: en.auth.signIn.submit }).click();

    await expect.element(screen.getByText(en.auth.signIn.required.email)).toBeVisible();
    await expect.element(screen.getByText(en.auth.signIn.required.password)).toBeVisible();
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toHaveFocus();
    expect(login).not.toHaveBeenCalled();
  });

  it("should_offer_remember_me_only_when_the_backend_supports_it", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.reject(new Error("stop")));
    const auth = customAuth({
      method: { kind: "password", identifier: "username", remember: true },
      login,
    });
    const { screen } = await renderShell("/products", { auth });

    await screen.getByLabelText(en.auth.signIn.username).fill("ada");
    await screen.getByLabelText(en.auth.signIn.password, { exact: true }).fill("secret");
    await screen.getByRole("checkbox", { name: en.auth.signIn.remember }).click();
    await screen.getByRole("button", { name: en.auth.signIn.submit }).click();

    expect(login).toHaveBeenCalledWith({
      kind: "password",
      identifier: "ada",
      password: "secret",
      remember: true,
    });
    const username = screen.getByLabelText(en.auth.signIn.username).element();
    expect(username.getAttribute("type")).toBe("text");
    expect(username.getAttribute("autocomplete")).toBe("username");
  });

  it("should_draw_every_field_on_the_same_surface", async () => {
    await openSignIn();

    const shells = [...document.querySelectorAll('[data-slot="field-shell"]')].map((shell) => {
      const style = getComputedStyle(shell);
      return `${style.backgroundColor} ${style.borderTopColor}`;
    });
    expect(shells).toHaveLength(2);
    expect(new Set(shells).size).toBe(1);
  });

  it("should_show_and_hide_the_password_on_request", async () => {
    const { screen } = await openSignIn();
    const password = screen.getByLabelText(en.auth.signIn.password, { exact: true });

    await screen.getByRole("button", { name: en.auth.signIn.showPassword }).click();
    await expect.element(password).toHaveAttribute("type", "text");
    await screen.getByRole("button", { name: en.auth.signIn.hidePassword }).click();

    await expect.element(password).toHaveAttribute("type", "password");
  });

  it("should_sign_in_with_the_keyboard_alone", async () => {
    const { screen, backend } = await openSignIn();

    await userEvent.keyboard("{Tab}");
    await expect.element(screen.getByLabelText(en.auth.signIn.email)).toHaveFocus();
    await userEvent.keyboard(LUMEN_LOGIN.email);
    await userEvent.keyboard("{Tab}");
    await expect
      .element(screen.getByLabelText(en.auth.signIn.password, { exact: true }))
      .toHaveFocus();
    await userEvent.keyboard(`${LUMEN_LOGIN.password}{Enter}`);

    await expect.element(screen.getByRole("link", { name: "Product 1" }).first()).toBeVisible();
    expect(backend.signedIn()).toBe(true);
  });

  it("should_paste_an_api_key_once", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.resolve());
    const auth = customAuth({ method: { kind: "apiKey" }, login });
    const { screen } = await renderShell("/products", { auth });

    const field = screen.getByLabelText(en.auth.signIn.apiKey);
    expect(field.element().getAttribute("autocomplete")).toBe("off");
    expect(field.element().getAttribute("type")).toBe("password");
    await field.fill(" key-1 ");
    await screen.getByRole("button", { name: en.auth.signIn.apiKeySubmit }).click();

    expect(login).toHaveBeenCalledWith({ kind: "apiKey", key: "key-1" });
    expect(screen.getByRole("checkbox").query()).toBeNull();
  });

  it("should_offer_to_keep_an_api_key_only_when_the_sign_in_allows_it", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => Promise.resolve());
    const auth = customAuth({ method: { kind: "apiKey", remember: true }, login });
    const { screen } = await renderShell("/products", { auth });

    await screen.getByLabelText(en.auth.signIn.apiKey).fill("key-1");
    await screen.getByRole("checkbox", { name: en.auth.signIn.remember }).click();
    await screen.getByRole("button", { name: en.auth.signIn.apiKeySubmit }).click();

    expect(login).toHaveBeenCalledWith({ kind: "apiKey", key: "key-1", remember: true });
  });

  it("should_redirect_to_the_identity_provider_with_the_callback_route", async () => {
    const login = vi.fn<AuthMechanism["login"]>(() => new Promise(() => undefined));
    const auth = customAuth({ login });
    const { screen } = await renderShell("/admin/orders?status=pending", {
      auth,
      basePath: "/admin",
    });

    await screen.getByRole("button", { name: "Continue with Acme ID" }).click();

    expect(login).toHaveBeenCalledWith({
      kind: "redirect",
      returnTo: "/orders?status=pending",
      callbackUrl: `${location.origin}/admin/sign-in/callback`,
      provider: "Acme ID",
    });
    await expect
      .element(screen.getByRole("button", { name: "Continue with Acme ID" }))
      .toHaveAttribute("aria-disabled", "true");
  });

  it("should_finish_the_redirect_on_the_callback_route_and_open_the_saved_page", async () => {
    const auth = customAuth();
    const completeLogin = vi.spyOn(auth, "completeLogin");
    const { router, screen } = await renderShell("/sign-in/callback?code=1&state=2", { auth });

    await expect
      .element(screen.getByRole("button", { name: new RegExp(EXPECTED_USER.name) }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/orders");
    expect(completeLogin).toHaveBeenCalledOnce();
    expect(completeLogin.mock.calls[0]?.[0]).toContain("code=1&state=2");
  });

  it.each([
    ["/orders", en.auth.checking, { currentUser: () => new Promise<undefined>(() => undefined) }],
    [
      "/sign-in/callback?code=1&state=2",
      en.auth.callback.pending,
      { completeLogin: () => new Promise<string>(() => undefined) },
    ],
  ] as const)(
    "should_mark_the_session_screen_busy_while_%s_waits",
    async (path, announcement, overrides) => {
      await renderShell(path, { auth: customAuth(overrides) });

      await expect
        .poll(() => document.querySelector('[aria-busy="true"]')?.textContent)
        .toBe(announcement);
    },
  );

  it("should_check_the_session_again_when_the_first_check_does_not_reach_the_server", async () => {
    let checks = 0;
    const auth = customAuth({
      currentUser: () => {
        checks += 1;
        return checks === 1
          ? Promise.reject(new AdminError("network", "Failed to fetch"))
          : Promise.resolve(EXPECTED_USER);
      },
    });

    const { screen } = await renderShell("/orders", { auth });

    await expect.element(screen.getByRole("heading", { name: "Orders" })).toBeVisible();
    expect(checks).toBe(2);
  });

  it("should_offer_to_start_again_when_the_callback_fails", async () => {
    const auth = customAuth({ completeLogin: () => Promise.reject(new Error("expired")) });
    const { screen } = await renderShell("/sign-in/callback?code=1&state=2", { auth });

    await expect.element(screen.getByText(en.auth.callback.failedTitle)).toBeVisible();
    await screen.getByRole("link", { name: en.auth.callback.retry }).click();

    await expect
      .element(screen.getByRole("button", { name: "Continue with Acme ID" }))
      .toBeVisible();
  });

  it("should_show_the_access_ended_screen_when_the_account_is_disabled", async () => {
    const backend = fakeSanctum(true);
    backend.disableAccount();
    const auth = sanctumAuth(backend);
    const { screen } = await renderShell("/products", { admin: lumenAdmin(backend, auth), auth });

    await expect.element(screen.getByRole("heading", { name: en.auth.ended.title })).toBeVisible();
    await screen.getByRole("button", { name: en.auth.ended.action }).click();

    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();
  });

  it("should_show_the_access_ended_screen_when_sign_in_is_refused", async () => {
    const backend = fakeSanctum();
    backend.answerLogin(DISABLED);
    const { screen } = await openSignIn("/products", backend);

    await fillCredentials(screen);

    await expect.element(screen.getByRole("heading", { name: en.auth.ended.title })).toBeVisible();
  });

  it.each(["light", "dark"] as const)(
    "should_pass_axe_on_the_sign_in_page_in_%s_mode",
    async (scheme) => {
      await commands.emulateColorScheme(scheme);
      const { screen } = await openSignIn();
      await fillCredentials(screen, "wrong");
      await expect.element(failure(screen, en.auth.failure.invalid)).toBeVisible();

      expect(await axeViolations()).toEqual([]);
    },
  );
});

describe("sign-in form options", () => {
  const IDENTIFIER_LIMIT = 255;

  it("should_limit_the_identifier_and_word_the_button_while_signing_in", async () => {
    const backend = fakeSanctum();
    const auth = customAuth({
      method: {
        kind: "password",
        identifier: "email",
        remember: false,
        maxLength: { identifier: IDENTIFIER_LIMIT },
      },
      login: () => new Promise<void>(() => undefined),
    });
    const { screen } = await renderShell("/products", { admin: lumenAdmin(backend, auth), auth });
    await expect.element(screen.getByRole("heading", { name: SIGN_IN_TITLE })).toBeVisible();

    const email = screen.getByLabelText(en.auth.signIn.email);
    await expect.element(email).toHaveAttribute("maxlength", String(IDENTIFIER_LIMIT));
    await fillCredentials(screen);

    await expect
      .element(screen.getByRole("button", { name: en.auth.signIn.submitting }))
      .toBeVisible();
  });
});
