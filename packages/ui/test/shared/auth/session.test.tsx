import { AdminError } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "../../../src/shared/auth";
import type { SessionAuthConfig } from "../../../src/shared/auth";
import {
  answer,
  at,
  AUTH_BASE_URL,
  EXPECTED_USER,
  LUMEN_USER,
  recorder,
  rejection,
} from "../../msw/auth";
import type { Recorder } from "../../msw/auth";

const XSRF = "XSRF-TOKEN";
const XSRF_VALUE = "token=1";
const CREDENTIALS = {
  kind: "password",
  identifier: "admin@lumen.test",
  password: "secret",
} as const;
const SESSION_EXPIRED = 419;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const UNPROCESSABLE = 422;
const SERVER_ERROR = 500;
const NO_CONTENT = 204;

function sanctum(network: Recorder, overrides: Partial<SessionAuthConfig> = {}) {
  return createAuth({
    kind: "session",
    preset: "sanctum",
    baseUrl: AUTH_BASE_URL,
    me: { url: "/api/me", path: "data" },
    fetch: network.fetch,
    ...overrides,
  });
}

function setCookie(value: string): void {
  document.cookie = `${XSRF}=${encodeURIComponent(value)}; path=/`;
}

function dropCookie(): void {
  document.cookie = `${XSRF}=; path=/; max-age=0`;
}

describe("session sign-in", () => {
  beforeEach(() => {
    setCookie(XSRF_VALUE);
  });

  afterEach(() => {
    dropCookie();
  });

  it("should_send_extra_sign_in_fields_without_letting_them_replace_the_credentials", async () => {
    const network = recorder([answer.ok("/sanctum/csrf-cookie"), answer.ok("/login", "post")]);
    const auth = sanctum(network);

    await auth.login({ ...CREDENTIALS, extra: { workspace: "north", password: "other" } });

    expect(network.requests[1]?.body).toEqual({
      workspace: "north",
      email: CREDENTIALS.identifier,
      password: CREDENTIALS.password,
    });
  });

  it("should_fetch_the_csrf_cookie_then_post_credentials_when_signing_in_with_sanctum", async () => {
    const network = recorder([answer.ok("/sanctum/csrf-cookie"), answer.ok("/login", "post")]);
    const auth = sanctum(network);

    await auth.login(CREDENTIALS);

    expect(network.paths()).toEqual(["GET /sanctum/csrf-cookie", "POST /login"]);
    const [, login] = network.requests;
    expect(login?.headers.get("X-XSRF-TOKEN")).toBe(XSRF_VALUE);
    expect(login?.body).toEqual({ email: CREDENTIALS.identifier, password: CREDENTIALS.password });
    expect(auth.credentials).toBe("include");
    expect(auth.method).toEqual({ kind: "password", identifier: "email", remember: false });
  });

  it("should_reach_the_preset_routes_at_the_api_origin_when_the_base_url_has_a_path", async () => {
    const network = recorder([
      answer.ok("/sanctum/csrf-cookie"),
      answer.ok("/login", "post"),
      answer.json("/api/me", { data: LUMEN_USER }),
      answer.ok("/logout", "post"),
    ]);
    const auth = sanctum(network, {
      baseUrl: `${AUTH_BASE_URL}/api`,
      me: { url: "/me", path: "data" },
    });

    await auth.login(CREDENTIALS);
    await auth.currentUser();
    await auth.logout();

    expect(network.paths()).toEqual([
      "GET /sanctum/csrf-cookie",
      "POST /login",
      "GET /api/me",
      "POST /logout",
    ]);
  });

  it("should_reject_as_validation_without_server_detail_when_credentials_are_wrong", async () => {
    const network = recorder([
      answer.ok("/sanctum/csrf-cookie"),
      answer.status("/login", UNPROCESSABLE, "post"),
    ]);

    const error = await rejection(sanctum(network).login(CREDENTIALS));

    expect(error.kind).toBe("validation");
    expect(error.status).toBe(UNPROCESSABLE);
    expect(error.message).not.toContain("secret detail");
  });

  it("should_reject_as_network_when_the_server_cannot_be_reached", async () => {
    const network = recorder([answer.drop("/sanctum/csrf-cookie")]);

    const error = await rejection(sanctum(network).login(CREDENTIALS));

    expect(error.kind).toBe("network");
  });

  it("should_read_the_current_user_from_the_configured_path", async () => {
    const network = recorder([answer.json("/api/me", { data: LUMEN_USER })]);

    const user = await sanctum(network).currentUser();

    expect(user).toEqual(EXPECTED_USER);
  });

  it("should_read_a_user_named_by_login_inside_a_session_wrapper", async () => {
    const network = recorder([
      answer.json("/api/me", { data: { authenticated: true, admin: { login: "editor" } } }),
    ]);

    const user = await sanctum(network).currentUser();

    expect(user).toEqual({ name: "editor" });
  });

  it("should_map_the_current_user_with_the_configured_function", async () => {
    const network = recorder([answer.json("/api/me", { data: LUMEN_USER })]);
    const auth = sanctum(network, {
      me: { url: "/api/me", path: "data", map: () => ({ name: "Mapped" }) },
    });

    const user = await auth.currentUser();

    expect(user).toEqual({ name: "Mapped" });
  });

  it("should_answer_no_user_when_the_session_is_missing", async () => {
    const network = recorder([answer.status("/api/me", UNAUTHORIZED)]);

    const user = await sanctum(network).currentUser();

    expect(user).toBeUndefined();
  });

  it("should_reject_forbidden_when_the_account_is_disabled", async () => {
    const network = recorder([answer.status("/api/me", FORBIDDEN)]);

    const error = await rejection(sanctum(network).currentUser());

    expect(error.kind).toBe("forbidden");
  });

  it("should_send_the_csrf_header_with_every_api_request", async () => {
    const auth = sanctum(recorder([]));

    const headers = await auth.headers();

    expect(headers).toEqual({ "X-XSRF-TOKEN": XSRF_VALUE });
    expect(await auth.query()).toEqual({});
  });

  it("should_refresh_the_csrf_cookie_when_the_token_expired", async () => {
    const network = recorder([answer.ok("/sanctum/csrf-cookie")]);
    const auth = sanctum(network);

    const recovered = await auth.refresh(
      new AdminError("server", "expired", { status: SESSION_EXPIRED }),
    );

    expect(recovered).toBe(true);
    expect(network.paths()).toEqual(["GET /sanctum/csrf-cookie"]);
  });

  it("should_not_recover_when_the_session_itself_ended", async () => {
    const network = recorder([]);

    const recovered = await sanctum(network).refresh(
      new AdminError("unauthorized", "ended", { status: UNAUTHORIZED }),
    );

    expect(recovered).toBe(false);
    expect(network.requests).toHaveLength(0);
  });

  it("should_sign_out_with_the_declared_method", async () => {
    const network = recorder([answer.ok("/session", "delete")]);

    await sanctum(network, { logout: "/session", logoutMethod: "DELETE" }).logout();

    expect(network.paths()).toEqual(["DELETE /session"]);
  });

  it("should_reject_sign_out_when_the_server_keeps_the_session", async () => {
    const network = recorder([answer.status("/logout", SERVER_ERROR, "post")]);

    const error = await rejection(sanctum(network).logout());

    expect(error.kind).toBe("server");
  });

  it("should_renew_an_expired_csrf_token_and_sign_out_again", async () => {
    let calls = 0;
    const network = recorder([
      answer.ok("/sanctum/csrf-cookie"),
      http.post(at("/logout"), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({}, { status: SESSION_EXPIRED })
          : new HttpResponse(null, { status: NO_CONTENT });
      }),
    ]);

    await sanctum(network).logout();

    expect(network.paths()).toEqual(["POST /logout", "GET /sanctum/csrf-cookie", "POST /logout"]);
  });

  it("should_sign_out_when_the_server_session_is_already_gone", async () => {
    const network = recorder([answer.status("/logout", UNAUTHORIZED, "post")]);

    await expect(sanctum(network).logout()).resolves.toBeUndefined();
  });

  it("should_post_the_logout_endpoint_when_signing_out", async () => {
    const network = recorder([answer.ok("/logout", "post")]);

    await sanctum(network).logout();

    expect(network.paths()).toEqual(["POST /logout"]);
    expect(network.requests[0]?.headers.get("X-XSRF-TOKEN")).toBe(XSRF_VALUE);
  });

  it("should_offer_remember_me_and_send_it_when_the_backend_supports_it", async () => {
    const network = recorder([answer.ok("/sanctum/csrf-cookie"), answer.ok("/login", "post")]);
    const auth = sanctum(network, { remember: "remember" });

    await auth.login({ ...CREDENTIALS, remember: true });

    expect(auth.method).toEqual({ kind: "password", identifier: "email", remember: true });
    expect(network.requests[1]?.body).toEqual({
      email: CREDENTIALS.identifier,
      password: CREDENTIALS.password,
      remember: true,
    });
  });

  it("should_speak_better_auth_when_the_preset_is_better_auth", async () => {
    const network = recorder([
      answer.ok("/api/auth/sign-in/email", "post"),
      http.get(at("/api/auth/get-session"), () => HttpResponse.json(null)),
    ]);
    const auth = createAuth({
      kind: "session",
      preset: "betterAuth",
      baseUrl: AUTH_BASE_URL,
      fetch: network.fetch,
    });

    await auth.login({ ...CREDENTIALS, remember: false });
    const user = await auth.currentUser();

    expect(auth.method).toEqual({ kind: "password", identifier: "email", remember: true });
    expect(network.requests[0]?.body).toEqual({
      email: CREDENTIALS.identifier,
      password: CREDENTIALS.password,
      rememberMe: false,
    });
    expect(user).toBeUndefined();
    expect(await auth.headers()).toEqual({});
  });

  it("should_sign_in_with_a_username_when_the_backend_asks_for_one", async () => {
    const network = recorder([answer.ok("/session", "post")]);
    const auth = createAuth({
      kind: "session",
      baseUrl: AUTH_BASE_URL,
      login: "/session",
      me: "/me",
      identifier: "username",
      fields: { identifier: "login", password: "pass" },
      fetch: network.fetch,
    });

    await auth.login({ ...CREDENTIALS, identifier: "ada" });

    expect(auth.method).toEqual({ kind: "password", identifier: "username", remember: false });
    expect(network.requests[0]?.body).toEqual({ login: "ada", pass: CREDENTIALS.password });
  });
});
