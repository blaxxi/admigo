import { AdminError } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handOffToOpener } from "../../../src/shared/auth";
import { createOidcAuth } from "../../../src/shared/auth/oidc";
import { clearStorages, recorder, rejection } from "../../msw/auth";
import type { Recorder } from "../../msw/auth";

const ISSUER = "https://id.example.test/realms/lumen";
const CLIENT_ID = "lumen-admin";
const CALLBACK = `${location.origin}/sign-in/callback`;
const RETURN_TO = "/orders?status=pending";
const HOUR_S = 3600;
const SIGN_IN_MESSAGE = "admigo:sign-in";
const UNAUTHORIZED = new AdminError("unauthorized", "expired", { status: 401 });

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function idToken(nonce: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: ISSUER,
    aud: CLIENT_ID,
    sub: "user-7",
    iat: now,
    exp: now + HOUR_S,
    nonce,
    name: "Ada Admin",
    email: "ada@lumen.test",
    picture: "https://id.example.test/ada.png",
  };
  return `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url(claims)}.c2ln`;
}

interface Provider {
  readonly network: Recorder;
  readonly navigate: ReturnType<typeof vi.fn<(url: string) => void>>;
  readonly auth: ReturnType<typeof createOidcAuth>;
  authorizeUrl(): URL;
  popupUrl(): string;
}

interface ProviderOptions {
  readonly endSession?: boolean;
  readonly popupBlocked?: boolean;
}

function provider(options: ProviderOptions = {}): Provider {
  let nonce = "";
  let opened = "";
  let access = 0;
  const network = recorder([
    http.get(`${ISSUER}/.well-known/openid-configuration`, () =>
      HttpResponse.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/auth`,
        token_endpoint: `${ISSUER}/token`,
        userinfo_endpoint: `${ISSUER}/userinfo`,
        end_session_endpoint: `${ISSUER}/logout`,
        jwks_uri: `${ISSUER}/certs`,
        response_types_supported: ["code"],
        id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"],
      }),
    ),
    http.post(`${ISSUER}/token`, () => {
      access += 1;
      return HttpResponse.json({
        access_token: `access-${access}`,
        refresh_token: `refresh-${access}`,
        token_type: "Bearer",
        expires_in: HOUR_S,
        id_token: idToken(nonce),
      });
    }),
  ]);
  const navigate = vi.fn<(url: string) => void>((url) => {
    nonce = new URL(url).searchParams.get("nonce") ?? "";
  });
  const auth = createOidcAuth(
    {
      kind: "oidc",
      issuer: ISSUER,
      clientId: CLIENT_ID,
      provider: "Keycloak",
      fetch: network.fetch,
      endSession: options.endSession,
    },
    {
      navigate,
      openPopup: (url) => {
        opened = url;
        nonce = new URL(url).searchParams.get("nonce") ?? "";
        return options.popupBlocked === true ? null : { closed: false };
      },
    },
  );
  return {
    network,
    navigate,
    auth,
    authorizeUrl: () => new URL(navigate.mock.calls.at(0)?.[0] ?? ""),
    popupUrl: () => opened,
  };
}

function callbackFor(authorize: URL, code = "code-1"): string {
  const url = new URL(CALLBACK);
  url.searchParams.set("code", code);
  url.searchParams.set("state", authorize.searchParams.get("state") ?? "");
  return url.href;
}

async function signedIn(): Promise<Provider> {
  const oidc = provider();
  await oidc.auth.login({ kind: "redirect", returnTo: RETURN_TO, callbackUrl: CALLBACK });
  await oidc.auth.completeLogin?.(callbackFor(oidc.authorizeUrl()));
  return oidc;
}

describe("oidc sign-in", () => {
  beforeEach(() => {
    clearStorages();
  });

  it("should_redirect_to_the_provider_with_pkce_state_and_nonce", async () => {
    const { auth, authorizeUrl } = provider();

    await auth.login({ kind: "redirect", returnTo: RETURN_TO, callbackUrl: CALLBACK });

    const url = authorizeUrl();
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/auth`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENT_ID,
      response_type: "code",
      redirect_uri: CALLBACK,
      scope: "openid profile email offline_access",
      code_challenge_method: "S256",
    });
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/u);
    expect(url.searchParams.get("state")).not.toBe("");
    expect(url.searchParams.get("nonce")).not.toBe("");
    expect(auth.method).toEqual({ kind: "redirect", provider: "Keycloak" });
  });

  it("should_exchange_the_code_with_the_verifier_and_return_to_the_saved_page", async () => {
    const oidc = provider();
    await oidc.auth.login({ kind: "redirect", returnTo: RETURN_TO, callbackUrl: CALLBACK });

    const returnTo = await oidc.auth.completeLogin?.(callbackFor(oidc.authorizeUrl()));

    expect(returnTo).toBe(RETURN_TO);
    const exchange = oidc.network.requests.find((request) => request.path.endsWith("/token"));
    expect(exchange?.body).toMatchObject({
      grant_type: "authorization_code",
      code: "code-1",
      redirect_uri: CALLBACK,
      client_id: CLIENT_ID,
    });
    expect(String((exchange?.body as Record<string, string>).code_verifier)).toMatch(
      /^[\w-]{43}$/u,
    );
    expect(await oidc.auth.headers()).toEqual({ Authorization: "Bearer access-1" });
    expect(await oidc.auth.currentUser()).toEqual({
      id: "user-7",
      name: "Ada Admin",
      email: "ada@lumen.test",
      avatarUrl: "https://id.example.test/ada.png",
    });
  });

  it("should_reject_a_callback_whose_state_does_not_match", async () => {
    const oidc = provider();
    await oidc.auth.login({ kind: "redirect", returnTo: RETURN_TO, callbackUrl: CALLBACK });
    const forged = new URL(CALLBACK);
    forged.searchParams.set("code", "code-1");
    forged.searchParams.set("state", "forged");

    const error = await rejection(oidc.auth.completeLogin?.(forged.href) ?? Promise.resolve());

    expect(error.kind).toBe("unauthorized");
    expect(await oidc.auth.headers()).toEqual({});
  });

  it("should_reject_a_callback_without_a_pending_sign_in", async () => {
    const oidc = provider();

    const error = await rejection(
      oidc.auth.completeLogin?.(`${CALLBACK}?code=1&state=2`) ?? Promise.resolve(),
    );

    expect(error.kind).toBe("unauthorized");
  });

  it("should_refresh_the_access_token_with_the_refresh_token", async () => {
    const oidc = await signedIn();

    const recovered = await oidc.auth.refresh(UNAUTHORIZED);

    expect(recovered).toBe(true);
    const refresh = oidc.network.requests.findLast((request) => request.path.endsWith("/token"));
    expect(refresh?.body).toMatchObject({
      grant_type: "refresh_token",
      refresh_token: "refresh-1",
    });
    expect(await oidc.auth.headers()).toEqual({ Authorization: "Bearer access-2" });
  });

  it("should_restore_the_session_in_a_new_page_of_the_same_tab", async () => {
    const oidc = await signedIn();

    const restored = createOidcAuth({
      kind: "oidc",
      issuer: ISSUER,
      clientId: CLIENT_ID,
      fetch: oidc.network.fetch,
    });

    expect(await restored.headers()).toEqual({ Authorization: "Bearer access-1" });
    expect(Object.keys({ ...localStorage })).toHaveLength(0);
  });

  it("should_end_the_provider_session_when_configured", async () => {
    const oidc = provider({ endSession: true });
    await oidc.auth.login({ kind: "redirect", returnTo: RETURN_TO, callbackUrl: CALLBACK });
    await oidc.auth.completeLogin?.(callbackFor(oidc.authorizeUrl()));

    await oidc.auth.logout();

    const url = new URL(oidc.navigate.mock.calls.at(-1)?.[0] ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/logout`);
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(url.searchParams.get("id_token_hint")).not.toBeNull();
    expect(await oidc.auth.headers()).toEqual({});
  });

  it("should_forget_the_tokens_locally_by_default_when_signing_out", async () => {
    const oidc = await signedIn();
    const redirects = oidc.navigate.mock.calls.length;

    await oidc.auth.logout();

    expect(oidc.navigate.mock.calls).toHaveLength(redirects);
    expect(await oidc.auth.currentUser()).toBeUndefined();
  });

  it("should_sign_in_through_a_popup_without_leaving_the_page", async () => {
    const oidc = provider();

    const signingIn = oidc.auth.login({
      kind: "redirect",
      returnTo: RETURN_TO,
      callbackUrl: CALLBACK,
      popup: true,
    });
    await vi.waitFor(() => expect(oidc.popupUrl()).not.toBe(""));
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: location.origin,
        data: { type: SIGN_IN_MESSAGE, url: callbackFor(new URL(oidc.popupUrl())) },
      }),
    );

    await expect(signingIn).resolves.toBeUndefined();
    expect(oidc.navigate).not.toHaveBeenCalled();
    expect(await oidc.auth.headers()).toEqual({ Authorization: "Bearer access-1" });
  });

  it("should_reject_when_the_popup_is_blocked", async () => {
    const oidc = provider({ popupBlocked: true });

    const error = await rejection(
      oidc.auth.login({
        kind: "redirect",
        returnTo: RETURN_TO,
        callbackUrl: CALLBACK,
        popup: true,
      }),
    );

    expect(error.kind).toBe("unsupported");
  });

  it("should_hand_the_callback_back_to_the_opener_only_inside_the_sign_in_popup", () => {
    expect(handOffToOpener(CALLBACK)).toBe(false);
  });
});
