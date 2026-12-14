import { AdminError } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "../../../src/shared/auth";
import type { TokenAuthConfig } from "../../../src/shared/auth";
import {
  answer,
  at,
  AUTH_BASE_URL,
  clearKept,
  clearStorages,
  EXPECTED_USER,
  LUMEN_USER,
  recorder,
  rejection,
} from "../../msw/auth";
import type { Recorder } from "../../msw/auth";

const CREDENTIALS = {
  kind: "password",
  identifier: "admin@lumen.test",
  password: "secret",
} as const;
const UNAUTHORIZED = new AdminError("unauthorized", "expired", { status: 401 });
const HOUR_S = 3600;
const ALMOST_EXPIRED_S = 5;

function issued(access: string, refresh = "refresh-1", expiresIn = HOUR_S) {
  return { access_token: access, refresh_token: refresh, expires_in: expiresIn };
}

function tokenAuth(network: Recorder, overrides: Partial<TokenAuthConfig> = {}) {
  return createAuth({
    kind: "token",
    baseUrl: AUTH_BASE_URL,
    login: "/auth/token",
    refresh: "/auth/refresh",
    logout: "/auth/logout",
    me: { url: "/me", path: "data" },
    fetch: network.fetch,
    ...overrides,
  });
}

function storedValues(): string {
  return [...Object.values({ ...sessionStorage }), ...Object.values({ ...localStorage })].join(" ");
}

const KEPT_DAYS = 30;

describe("token sign-in kept on request", () => {
  beforeEach(async () => {
    clearStorages();
    await clearKept();
  });

  it("should_keep_the_tokens_across_restarts_and_renewals_when_ticked", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.json("/auth/refresh", issued("access-2", "refresh-2"), "post"),
    ]);
    const keeping = { remember: { days: KEPT_DAYS, field: "remember_me" } };
    const auth = tokenAuth(network, keeping);
    await auth.login({ ...CREDENTIALS, remember: true });
    await auth.refresh(UNAUTHORIZED);
    const inStorage = storedValues();
    sessionStorage.clear();

    const restarted = tokenAuth(recorder([]), keeping);

    expect(auth.method).toMatchObject({ kind: "password", remember: true });
    expect(network.requests[0]?.body).toMatchObject({ remember_me: true });
    expect(inStorage).toBe("");
    expect(await restarted.headers()).toEqual({ Authorization: "Bearer access-2" });
  });

  it("should_keep_the_tokens_for_the_tab_when_not_ticked", async () => {
    const network = recorder([answer.json("/auth/token", issued("access-1"), "post")]);
    const keeping = { remember: { days: KEPT_DAYS } };
    await tokenAuth(network, keeping).login(CREDENTIALS);
    sessionStorage.clear();

    expect(network.requests[0]?.body).toEqual({
      email: CREDENTIALS.identifier,
      password: CREDENTIALS.password,
    });
    expect(await tokenAuth(recorder([]), keeping).headers()).toEqual({});
  });
});

describe("token sign-in", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_send_the_issued_access_token_as_a_bearer_header", async () => {
    const network = recorder([answer.json("/auth/token", issued("access-1"), "post")]);
    const auth = tokenAuth(network);

    await auth.login(CREDENTIALS);

    expect(await auth.headers()).toEqual({ Authorization: "Bearer access-1" });
    expect(network.requests[0]?.body).toEqual({
      email: CREDENTIALS.identifier,
      password: CREDENTIALS.password,
    });
  });

  it("should_keep_cookies_out_of_data_requests_when_signed_in_with_a_token", () => {
    const auth = tokenAuth(recorder([]));

    expect(auth.credentials).toBe("same-origin");
  });

  it("should_keep_the_tokens_for_the_tab_by_default", async () => {
    const network = recorder([answer.json("/auth/token", issued("access-1"), "post")]);
    await tokenAuth(network).login(CREDENTIALS);

    const restored = tokenAuth(recorder([]));

    expect(await restored.headers()).toEqual({ Authorization: "Bearer access-1" });
    expect(Object.keys({ ...localStorage })).toHaveLength(0);
  });

  it("should_store_nothing_in_web_storage_when_configured_for_memory", async () => {
    const network = recorder([answer.json("/auth/token", issued("access-1"), "post")]);

    await tokenAuth(network, { storage: "memory" }).login(CREDENTIALS);

    expect(storedValues()).not.toContain("access-1");
  });

  it("should_refresh_once_for_concurrent_unauthorized_answers", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.json("/auth/refresh", issued("access-2", "refresh-2"), "post"),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    const recovered = await Promise.all([auth.refresh(UNAUTHORIZED), auth.refresh(UNAUTHORIZED)]);

    expect(recovered).toEqual([true, true]);
    expect(network.paths().filter((path) => path === "POST /auth/refresh")).toHaveLength(1);
    expect(network.requests[1]?.body).toEqual({ refresh_token: "refresh-1" });
    expect(await auth.headers()).toEqual({ Authorization: "Bearer access-2" });
  });

  it("should_refresh_before_sending_when_the_access_token_is_about_to_expire", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1", "refresh-1", ALMOST_EXPIRED_S), "post"),
      answer.json("/auth/refresh", issued("access-2", "refresh-2"), "post"),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    const headers = await auth.headers();

    expect(headers).toEqual({ Authorization: "Bearer access-2" });
  });

  it("should_forget_the_tokens_when_the_refresh_is_rejected", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.status("/auth/refresh", 401, "post"),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    const recovered = await auth.refresh(UNAUTHORIZED);

    expect(recovered).toBe(false);
    expect(await auth.headers()).toEqual({});
    expect(storedValues()).not.toContain("access-1");
  });

  it("should_sign_out_instead_of_failing_when_the_server_rejects_a_stale_token", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.status("/me", 403),
      answer.status("/auth/refresh", 403, "post"),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    const user = await auth.currentUser();

    expect(user).toBeUndefined();
    expect(storedValues()).not.toContain("access-1");
  });

  it("should_answer_no_user_without_a_request_when_signed_out", async () => {
    const network = recorder([]);

    const user = await tokenAuth(network).currentUser();

    expect(user).toBeUndefined();
    expect(network.requests).toHaveLength(0);
  });

  it("should_load_the_current_user_with_the_access_token", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.json("/me", { data: LUMEN_USER }),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    const user = await auth.currentUser();

    expect(user).toEqual(EXPECTED_USER);
    expect(network.requests[1]?.headers.get("Authorization")).toBe("Bearer access-1");
  });

  it("should_read_tokens_from_configured_response_fields", async () => {
    const network = recorder([
      http.post(at("/auth/token"), () => HttpResponse.json({ data: { token: "custom-1" } })),
    ]);
    const auth = tokenAuth(network, { tokens: { access: "data.token" }, scheme: "Token" });

    await auth.login(CREDENTIALS);

    expect(await auth.headers()).toEqual({ Authorization: "Token custom-1" });
  });

  it("should_reject_as_unauthorized_when_the_credentials_are_wrong", async () => {
    const network = recorder([answer.status("/auth/token", 401, "post")]);
    const auth = tokenAuth(network);

    const error = await rejection(auth.login(CREDENTIALS));

    expect(error.kind).toBe("unauthorized");
    expect(await auth.headers()).toEqual({});
  });

  it("should_revoke_and_forget_the_tokens_when_signing_out", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.ok("/auth/logout", "post"),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    await auth.logout();

    expect(network.paths()).toContain("POST /auth/logout");
    expect(network.requests[1]?.headers.get("Authorization")).toBe("Bearer access-1");
    expect(await auth.headers()).toEqual({});
    expect(storedValues()).not.toContain("access-1");
  });

  it("should_sign_out_with_the_configured_method", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.ok("/auth/logout", "delete"),
    ]);
    const auth = tokenAuth(network, { logoutMethod: "DELETE" });
    await auth.login(CREDENTIALS);

    await auth.logout();

    expect(network.paths()).toContain("DELETE /auth/logout");
  });

  it("should_forget_the_tokens_even_when_the_logout_request_fails", async () => {
    const network = recorder([
      answer.json("/auth/token", issued("access-1"), "post"),
      answer.drop("/auth/logout", "post"),
    ]);
    const auth = tokenAuth(network);
    await auth.login(CREDENTIALS);

    await auth.logout();

    expect(await auth.headers()).toEqual({});
  });
});
