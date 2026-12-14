import { AdminError } from "@admigo/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth } from "../../../src/shared/auth";
import type { AuthMechanism, AuthUser } from "../../../src/shared/auth";
import {
  answer,
  AUTH_BASE_URL,
  clearStorages,
  customAuth,
  EXPECTED_USER,
  recorder,
  rejection,
} from "../../msw/auth";

const PASSWORD = { kind: "password", identifier: "ada@example.test", password: "secret" } as const;
const CALLBACK = "http://admin.test/sign-in/callback?code=1&state=2";
const RETURN_TO = "/orders";
const UNAUTHORIZED = new AdminError("unauthorized", "ended", { status: 401 });

function redirect(input: { readonly provider: string }) {
  return {
    kind: "redirect",
    returnTo: RETURN_TO,
    callbackUrl: "http://admin.test/sign-in/callback",
    ...input,
  } as const;
}

function authorization(value: string | undefined): Promise<Readonly<Record<string, string>>> {
  const headers: Readonly<Record<string, string>> =
    value === undefined ? {} : { Authorization: value };
  return Promise.resolve(headers);
}

function provider(name: string, user?: AuthUser) {
  let current = user;
  return customAuth({
    method: { kind: "redirect", provider: name },
    login: vi.fn<AuthMechanism["login"]>(() => Promise.resolve()),
    completeLogin: vi.fn(() => {
      current = EXPECTED_USER;
      return Promise.resolve(RETURN_TO);
    }),
    currentUser: () => Promise.resolve(current),
    headers: () => authorization(current === undefined ? undefined : name),
    logout: vi.fn(() => {
      current = undefined;
      return Promise.resolve();
    }),
  });
}

function passwordMechanism(user?: AuthUser) {
  let current = user;
  return customAuth({
    method: { kind: "password", identifier: "email", remember: false },
    login: vi.fn<AuthMechanism["login"]>(() => {
      current = EXPECTED_USER;
      return Promise.resolve();
    }),
    currentUser: () => Promise.resolve(current),
    headers: () => authorization(current === undefined ? undefined : "password"),
    refresh: vi.fn(() => Promise.resolve(true)),
  });
}

describe("sign-in with several methods", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_offer_every_method_in_the_configured_order", () => {
    const auth = createAuth([
      {
        kind: "session",
        preset: "sanctum",
        baseUrl: AUTH_BASE_URL,
        forgot: "https://lumen.test/forgot-password",
      },
      provider("Google"),
      provider("GitHub"),
    ]);

    expect(auth.method).toEqual({
      kind: "choice",
      options: [
        {
          kind: "password",
          identifier: "email",
          remember: false,
          forgot: "https://lumen.test/forgot-password",
        },
        { kind: "redirect", provider: "Google" },
        { kind: "redirect", provider: "GitHub" },
      ],
    });
    expect(auth.credentials).toBe("include");
  });

  it("should_sign_in_with_the_method_that_takes_the_input_and_use_its_credentials", async () => {
    const password = passwordMechanism();
    const google = provider("Google");
    const auth = createAuth([google, password]);

    await auth.login(PASSWORD);

    expect(password.login).toHaveBeenCalledWith(PASSWORD);
    expect(google.login).not.toHaveBeenCalled();
    expect(await auth.currentUser()).toEqual(EXPECTED_USER);
    expect(await auth.headers()).toEqual({ Authorization: "password" });
    expect(await auth.refresh(UNAUTHORIZED)).toBe(true);
  });

  it("should_send_a_redirect_to_the_named_provider", async () => {
    const google = provider("Google");
    const github = provider("GitHub");
    const auth = createAuth([google, github]);

    await auth.login(redirect({ provider: "GitHub" }));

    expect(github.login).toHaveBeenCalledWith(redirect({ provider: "GitHub" }));
    expect(google.login).not.toHaveBeenCalled();
  });

  it("should_finish_a_redirect_with_the_provider_that_started_it_after_a_reload", async () => {
    await createAuth([provider("Google"), provider("GitHub")]).login(
      redirect({ provider: "GitHub" }),
    );
    const google = provider("Google");
    const github = provider("GitHub");
    const reloaded = createAuth([google, github]);

    const target = await reloaded.completeLogin?.(CALLBACK);

    expect(target).toBe(RETURN_TO);
    expect(github.completeLogin).toHaveBeenCalledWith(CALLBACK);
    expect(google.completeLogin).not.toHaveBeenCalled();
    expect(await reloaded.headers()).toEqual({ Authorization: "GitHub" });
  });

  it("should_find_the_method_that_is_already_signed_in", async () => {
    const auth = createAuth([passwordMechanism(), provider("Keycloak", EXPECTED_USER)]);

    expect(await auth.currentUser()).toEqual(EXPECTED_USER);
    expect(await auth.headers()).toEqual({ Authorization: "Keycloak" });
  });

  it("should_sign_out_of_the_active_method_and_send_nothing_afterwards", async () => {
    const keycloak = provider("Keycloak", EXPECTED_USER);
    const auth = createAuth([passwordMechanism(), keycloak]);
    await auth.currentUser();

    await auth.logout();

    expect(keycloak.logout).toHaveBeenCalledOnce();
    expect(await auth.headers()).toEqual({});
    expect(await auth.refresh(UNAUTHORIZED)).toBe(false);
  });

  it("should_tell_a_disabled_account_apart_from_a_signed_out_one", async () => {
    const disabled = customAuth({
      currentUser: () => Promise.reject(new AdminError("forbidden", "disabled", { status: 403 })),
    });
    const auth = createAuth([passwordMechanism(), disabled]);

    expect((await rejection(auth.currentUser())).kind).toBe("forbidden");
  });

  it("should_stay_signed_out_when_one_method_cannot_be_reached", async () => {
    const unreachable = customAuth({
      currentUser: () => Promise.reject(new AdminError("network", "offline")),
    });
    const auth = createAuth([unreachable, passwordMechanism()]);

    expect(await auth.currentUser()).toBeUndefined();
  });

  it("should_report_the_failure_when_no_method_can_be_reached", async () => {
    const network = recorder([answer.drop("/api/me")]);
    const auth = createAuth([
      { kind: "session", baseUrl: AUTH_BASE_URL, me: "/api/me", fetch: network.fetch },
      provider("Keycloak"),
    ]);
    const unreachable = createAuth([
      { kind: "session", baseUrl: AUTH_BASE_URL, me: "/api/me", fetch: network.fetch },
      { kind: "session", baseUrl: AUTH_BASE_URL, me: "/api/me", fetch: network.fetch },
    ]);

    expect(await auth.currentUser()).toBeUndefined();
    expect((await rejection(unreachable.currentUser())).kind).toBe("network");
  });

  it("should_refuse_input_no_method_takes", async () => {
    const auth = createAuth([provider("Google"), provider("GitHub")]);

    const error = await rejection(auth.login({ kind: "apiKey", key: "k" }));

    expect(error.kind).toBe("unsupported");
  });
});
