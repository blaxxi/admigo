import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import en from "../../src/shared/i18n/locales/en/admigo";
import { createAuth } from "../../src/shared/auth";
import type { GatewayAuthConfig } from "../../src/shared/auth";
import { axeViolations } from "../axe";
import { createTestAdmin, product } from "../factories";
import { answer, AUTH_BASE_URL, recorder } from "../msw/auth";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ME = "/admin/session";
const EMAIL = "ops@example.test";
const LABEL = "Signed in via the company gateway";
const SIGN_OUT = "https://gateway.example.test/logout";
const ENDED = {
  title: "Your gateway session ended",
  description: "Reload the page to sign in with your company account again.",
};
const UNAUTHORIZED = 401;
const ACCOUNT = /, Account/;

function gateway(overrides: Partial<GatewayAuthConfig> = {}, signedIn = true) {
  return createAuth({
    kind: "gateway",
    baseUrl: AUTH_BASE_URL,
    me: ME,
    fetch: recorder([
      signedIn ? answer.json(ME, { email: EMAIL }) : answer.status(ME, UNAUTHORIZED),
    ]).fetch,
    ...overrides,
  });
}

function everyListEnded() {
  return http.get(`${LUMEN_BASE_URL}/*`, () =>
    HttpResponse.json({ message: "Unauthenticated." }, { status: UNAUTHORIZED }),
  );
}

describe("gateway sign-in", () => {
  afterEach(async () => {
    await commands.emulateColorScheme("light");
  });

  it("should_show_the_email_and_the_gateway_line_without_a_sign_out_item", async () => {
    const admin = createTestAdmin([lumen.list("products", [product(1)]), ...emptyLists()]);
    const { screen } = await renderShell("/products", { admin, auth: gateway({ label: LABEL }) });

    const card = screen.getByRole("button", { name: ACCOUNT });
    await expect.poll(() => card.element().textContent).toContain(EMAIL);
    expect(card.element().textContent).toContain(LABEL);
    await card.click();

    const identity = () =>
      document.querySelector('[role="menu"] [data-slot="account-identity"]')?.textContent ?? "";
    await expect.poll(identity).toContain(LABEL);
    expect(identity().split(EMAIL)).toHaveLength(2);
    expect(screen.getByRole("menuitem", { name: en.shell.signOut }).query()).toBeNull();
  });

  it("should_link_the_sign_out_item_to_the_gateway_when_it_has_a_sign_out_url", async () => {
    const admin = createTestAdmin([lumen.list("products", [product(1)]), ...emptyLists()]);
    const { screen } = await renderShell("/products", {
      admin,
      auth: gateway({ signOutUrl: SIGN_OUT }),
    });

    await screen.getByRole("button", { name: ACCOUNT }).click();

    const signOut = screen.getByRole("menuitem", { name: en.shell.signOut });
    await expect.element(signOut).toHaveAttribute("href", SIGN_OUT);
  });

  it("should_replace_the_app_with_one_notice_when_many_requests_answer_401", async () => {
    const admin = createTestAdmin([everyListEnded()]);
    const { screen } = await renderShell("/", { admin, auth: gateway({ ended: ENDED }) });

    await expect.element(screen.getByRole("heading", { name: ENDED.title })).toBeVisible();
    await expect.element(screen.getByText(ENDED.description)).toBeVisible();
    await expect.element(screen.getByRole("button", { name: en.auth.ended.reload })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="access-ended"]')).toHaveLength(1);
    expect(screen.getByRole("navigation").query()).toBeNull();
    expect(screen.getByRole("dialog").query()).toBeNull();
  });

  it("should_show_the_neutral_notice_when_the_gateway_session_is_already_gone", async () => {
    const { screen } = await renderShell("/products", { auth: gateway({}, false) });

    await expect
      .element(screen.getByRole("heading", { name: en.auth.ended.externalTitle }))
      .toBeVisible();
    await expect.element(screen.getByText(en.auth.ended.externalDescription)).toBeVisible();
    expect(screen.getByLabelText(en.auth.signIn.email).query()).toBeNull();
  });

  it.each(["light", "dark"] as const)(
    "should_pass_axe_with_the_gateway_notice_in_%s_mode",
    async (scheme) => {
      await commands.emulateColorScheme(scheme);
      const admin = createTestAdmin([everyListEnded()]);
      const { screen } = await renderShell("/products", { admin, auth: gateway({ ended: ENDED }) });
      await expect.element(screen.getByRole("heading", { name: ENDED.title })).toBeVisible();

      expect(await axeViolations()).toEqual([]);
    },
  );
});
