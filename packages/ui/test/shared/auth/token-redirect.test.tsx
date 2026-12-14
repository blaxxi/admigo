import { beforeEach, describe, expect, it } from "vitest";
import { createTokenAuth } from "../../../src/shared/auth/token";
import type { TokenAuthConfig } from "../../../src/shared/auth";
import { answer, AUTH_BASE_URL, clearStorages, LUMEN_USER, recorder } from "../../msw/auth";

const CALLBACK = "https://admin.test/sign-in/callback";
const TOKEN = "plain-text-token";
const RETURN_TO = "/orders";

function redirectAuth(overrides: Partial<TokenAuthConfig> = {}) {
  const visited: string[] = [];
  const network = recorder([answer.json("/profile/me", { data: LUMEN_USER })]);
  const auth = createTokenAuth(
    {
      kind: "token",
      baseUrl: AUTH_BASE_URL,
      me: { url: "/profile/me", path: "data" },
      redirect: {
        start: "/auth/social/{provider}",
        providers: ["google"],
        query: { to: "admin", return: "{callbackUrl}" },
      },
      fetch: network.fetch,
      ...overrides,
    },
    { navigate: (url) => visited.push(url) },
  );
  return { auth, visited, network };
}

describe("token sign-in through a backend redirect", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_offer_one_button_per_provider_and_no_password_without_a_login_route", () => {
    const { auth } = redirectAuth();

    expect(auth.method).toEqual({ kind: "redirect", provider: "google" });
  });

  it("should_offer_password_and_providers_together_when_both_exist", () => {
    const { auth } = redirectAuth({ login: "/auth/login" });

    expect(auth.method).toMatchObject({
      kind: "choice",
      options: [{ kind: "password" }, { kind: "redirect", provider: "google" }],
    });
  });

  it("should_send_the_browser_to_the_provider_start_route", async () => {
    const { auth, visited } = redirectAuth();

    await auth.login({
      kind: "redirect",
      provider: "google",
      returnTo: RETURN_TO,
      callbackUrl: CALLBACK,
    });

    const url = new URL(visited[0] ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(`${AUTH_BASE_URL}/auth/social/google`);
    expect(url.searchParams.get("to")).toBe("admin");
    expect(url.searchParams.get("return")).toBe(CALLBACK);
  });

  it("should_keep_the_token_handed_back_and_return_where_sign_in_started", async () => {
    const { auth } = redirectAuth();
    await auth.login({
      kind: "redirect",
      provider: "google",
      returnTo: RETURN_TO,
      callbackUrl: CALLBACK,
    });

    const returnTo = await auth.completeLogin?.(`${CALLBACK}?token=${TOKEN}`);

    expect(returnTo).toBe(RETURN_TO);
    expect(await auth.headers()).toEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(await auth.currentUser()).toMatchObject({ email: LUMEN_USER.email });
  });

  it("should_refuse_a_callback_without_a_token", async () => {
    const { auth } = redirectAuth();

    await expect(auth.completeLogin?.(`${CALLBACK}?error=denied`)).rejects.toMatchObject({
      kind: "unauthorized",
    });
    expect(await auth.headers()).toEqual({});
  });
});
