import { AdminError } from "@admigo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth } from "../../../src/shared/auth";
import type { ApiKeyAuthConfig, BasicAuthConfig } from "../../../src/shared/auth";
import {
  answer,
  AUTH_BASE_URL,
  clearKept,
  clearStorages,
  EXPECTED_USER,
  LUMEN_USER,
  recorder,
  rejection,
} from "../../msw/auth";
import type { Recorder } from "../../msw/auth";

const BASIC = { kind: "password", identifier: "ada", password: "pä:ss" } as const;
const BASIC_HEADER = `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode("ada:pä:ss")))}`;
const KEY = "lk_live_123";
const UNAUTHORIZED = new AdminError("unauthorized", "ended", { status: 401 });

const KEPT_DAYS = 30;
const DAY_MS = 86_400_000;
const REMEMBERED = { ...BASIC, remember: true } as const;

function basicAuth(
  network: Recorder,
  storage?: "session" | "local" | "memory",
  overrides: Partial<BasicAuthConfig> = {},
) {
  return createAuth({
    kind: "basic",
    baseUrl: AUTH_BASE_URL,
    me: { url: "/me", path: "data" },
    fetch: network.fetch,
    ...(storage === undefined ? {} : { storage }),
    ...overrides,
  });
}

function rememberingAuth(network: Recorder) {
  return basicAuth(network, "session", { remember: { days: KEPT_DAYS } });
}

function apiKeyAuth(network: Recorder, overrides: Partial<ApiKeyAuthConfig> = {}) {
  return createAuth({
    kind: "apiKey",
    baseUrl: AUTH_BASE_URL,
    me: { url: "/me", path: "data" },
    name: "X-Api-Key",
    fetch: network.fetch,
    ...overrides,
  });
}

function storedValues(): string {
  return [...Object.values({ ...sessionStorage }), ...Object.values({ ...localStorage })].join(" ");
}

describe("http basic sign-in", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_verify_the_credentials_and_keep_them_only_in_memory", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = basicAuth(network);

    await auth.login(BASIC);

    expect(network.requests[0]?.headers.get("Authorization")).toBe(BASIC_HEADER);
    expect(await auth.headers()).toEqual({ Authorization: BASIC_HEADER });
    expect(await auth.currentUser()).toEqual(EXPECTED_USER);
    expect(storedValues()).toBe("");
    expect(auth.method).toEqual({ kind: "password", identifier: "username", remember: false });
  });

  it("should_reject_and_keep_nothing_when_the_credentials_are_wrong", async () => {
    const network = recorder([answer.status("/me", 401)]);
    const auth = basicAuth(network);

    const error = await rejection(auth.login(BASIC));

    expect(error.kind).toBe("unauthorized");
    expect(await auth.headers()).toEqual({});
  });

  it("should_ask_again_after_a_reload_or_sign_out", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = basicAuth(network);
    await auth.login(BASIC);

    await auth.logout();

    expect(await auth.currentUser()).toBeUndefined();
    expect(await basicAuth(network).currentUser()).toBeUndefined();
    expect(await auth.refresh(UNAUTHORIZED)).toBe(false);
  });
});

describe("http basic sign-in kept for the tab", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_stay_signed_in_after_a_reload_when_session_storage_is_chosen", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await basicAuth(network, "session").login(BASIC);

    const reloaded = basicAuth(network, "session");

    expect(await reloaded.currentUser()).toEqual(EXPECTED_USER);
    expect(await reloaded.headers()).toEqual({ Authorization: BASIC_HEADER });
    expect(sessionStorage.length).toBe(1);
  });

  it("should_forget_the_credentials_when_signing_out_or_rejected", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = basicAuth(network, "session");
    await auth.login(BASIC);

    await auth.logout();

    expect(sessionStorage.length).toBe(0);
    expect(await basicAuth(network, "session").currentUser()).toBeUndefined();
  });

  it("should_clear_stored_credentials_the_backend_no_longer_accepts", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await basicAuth(network, "session").login(BASIC);
    const rejecting = recorder([answer.status("/me", 401)]);

    expect(await basicAuth(rejecting, "session").currentUser()).toBeUndefined();
    expect(sessionStorage.length).toBe(0);
  });
});

describe("http basic sign-in kept on request", () => {
  beforeEach(async () => {
    clearStorages();
    await clearKept();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should_offer_keep_me_signed_in_only_when_remember_is_configured", () => {
    const network = recorder([]);

    expect(rememberingAuth(network).method).toMatchObject({ kind: "password", remember: true });
    expect(basicAuth(network, "session").method).toMatchObject({ remember: false });
  });

  it("should_stay_signed_in_after_a_restart_when_the_user_asks_to", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await rememberingAuth(network).login(REMEMBERED);
    sessionStorage.clear();

    const restarted = rememberingAuth(network);

    expect(await restarted.currentUser()).toEqual(EXPECTED_USER);
    expect(await restarted.headers()).toEqual({ Authorization: BASIC_HEADER });
  });

  it("should_never_put_the_password_in_web_storage_when_kept", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);

    await rememberingAuth(network).login(REMEMBERED);

    expect(storedValues()).toBe("");
  });

  it("should_keep_the_sign_in_for_the_tab_only_when_the_box_is_not_ticked", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await rememberingAuth(network).login(BASIC);
    sessionStorage.clear();

    expect(await rememberingAuth(network).currentUser()).toBeUndefined();
  });

  it("should_ask_again_once_the_kept_sign_in_outlives_its_days", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await rememberingAuth(network).login(REMEMBERED);
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + (KEPT_DAYS + 1) * DAY_MS });

    const later = rememberingAuth(network);

    expect(await later.headers()).toEqual({});
    expect(await later.currentUser()).toBeUndefined();
    expect(network.requests).toHaveLength(1);
  });

  it("should_forget_the_kept_sign_in_on_sign_out", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = rememberingAuth(network);
    await auth.login(REMEMBERED);

    await auth.logout();
    sessionStorage.clear();

    expect(await rememberingAuth(network).currentUser()).toBeUndefined();
  });

  it("should_forget_the_kept_sign_in_when_the_backend_answers_401", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = rememberingAuth(network);
    await auth.login(REMEMBERED);

    expect(await auth.refresh(UNAUTHORIZED)).toBe(false);

    expect(await auth.headers()).toEqual({});
    expect(await rememberingAuth(network).currentUser()).toBeUndefined();
  });
});

describe("api key sign-in", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_verify_the_key_and_keep_it_for_the_tab", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await apiKeyAuth(network).login({ kind: "apiKey", key: KEY });

    const restored = apiKeyAuth(network);

    expect(network.requests[0]?.headers.get("X-Api-Key")).toBe(KEY);
    expect(await restored.headers()).toEqual({ "X-Api-Key": KEY });
    expect(await restored.currentUser()).toEqual(EXPECTED_USER);
    expect(Object.keys({ ...localStorage })).toHaveLength(0);
    expect(restored.method).toEqual({ kind: "apiKey" });
  });

  it("should_send_the_key_as_a_query_parameter_when_configured", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = apiKeyAuth(network, { name: "api_key", in: "query" });

    await auth.login({ kind: "apiKey", key: KEY });

    expect(network.requests[0]?.query.get("api_key")).toBe(KEY);
    expect(await auth.query()).toEqual({ api_key: KEY });
    expect(await auth.headers()).toEqual({});
  });

  it("should_prefix_the_key_when_the_api_expects_a_scheme", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const auth = apiKeyAuth(network, { name: "Authorization", prefix: "Bearer " });

    await auth.login({ kind: "apiKey", key: KEY });

    expect(await auth.headers()).toEqual({ Authorization: `Bearer ${KEY}` });
  });

  it("should_keep_the_key_across_tabs_when_configured_for_local_storage", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);

    await apiKeyAuth(network, { storage: "local" }).login({ kind: "apiKey", key: KEY });

    expect(Object.values({ ...localStorage }).join(" ")).toContain(KEY);
    expect(Object.keys({ ...sessionStorage })).toHaveLength(0);
  });

  it("should_reject_and_store_nothing_when_the_key_is_wrong", async () => {
    const network = recorder([answer.status("/me", 401)]);
    const auth = apiKeyAuth(network);

    const error = await rejection(auth.login({ kind: "apiKey", key: KEY }));

    expect(error.kind).toBe("unauthorized");
    expect(storedValues()).toBe("");
  });

  it("should_forget_a_revoked_key_when_loading_the_user", async () => {
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    await apiKeyAuth(network).login({ kind: "apiKey", key: KEY });
    const revoked = recorder([answer.status("/me", 401)]);

    const user = await apiKeyAuth(revoked).currentUser();

    expect(user).toBeUndefined();
    expect(storedValues()).toBe("");
  });

  it("should_keep_a_key_across_restarts_out_of_web_storage_when_asked", async () => {
    await clearKept();
    const network = recorder([answer.json("/me", { data: LUMEN_USER })]);
    const remembering = { remember: { days: KEPT_DAYS } };
    await apiKeyAuth(network, remembering).login({ kind: "apiKey", key: KEY, remember: true });
    const inStorage = storedValues();
    sessionStorage.clear();

    const restarted = apiKeyAuth(network, remembering);

    expect(restarted.method).toEqual({ kind: "apiKey", remember: true });
    expect(inStorage).toBe("");
    expect(await restarted.headers()).toEqual({ "X-Api-Key": KEY });
    await restarted.logout();
    expect(await apiKeyAuth(network, remembering).currentUser()).toBeUndefined();
  });

  it("should_reject_a_key_with_line_breaks_before_sending_it", async () => {
    const network = recorder([]);

    const error = await rejection(apiKeyAuth(network).login({ kind: "apiKey", key: "a\nb" }));

    expect(error.kind).toBe("validation");
    expect(network.requests).toHaveLength(0);
  });
});
