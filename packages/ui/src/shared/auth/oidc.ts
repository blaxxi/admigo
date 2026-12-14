import { AdminError } from "@admigo/core";
import * as oauth from "oauth4webapi";
import { createHttp, readUser } from "./http";
import { unsupportedInput } from "./password";
import { awaitPopupCallback, openSignInPopup } from "./popup";
import type { PopupWindow } from "./popup";
import { isRecordOf, slot } from "./storage";
import { freshTokens, parseTokens, singleFlight } from "./token";
import type { Tokens } from "./token";
import type { AuthMechanism, AuthUser, OidcAuthConfig, RequestValues, SignInInput } from "./types";

export interface OidcDependencies {
  readonly navigate: (url: string) => void;
  readonly openPopup: (url: string) => PopupWindow | null;
}

interface OidcTokens extends Tokens {
  readonly idToken?: string;
  readonly claims?: Readonly<Record<string, unknown>>;
}

interface Pending {
  readonly verifier: string;
  readonly state: string;
  readonly nonce: string;
  readonly returnTo: string;
  readonly callbackUrl: string;
}

const DEFAULT_SCOPE = "openid profile email offline_access";
const SECOND_MS = 1000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const PENDING_KEYS = ["verifier", "state", "nonce", "returnTo", "callbackUrl"] as const;

const BROWSER: OidcDependencies = {
  navigate: (url) => {
    window.location.assign(url);
  },
  openPopup: openSignInPopup,
};

function parseOidcTokens(raw: unknown): OidcTokens | undefined {
  const tokens = parseTokens(raw);
  if (tokens === undefined || typeof raw !== "object" || raw === null) return undefined;
  const idToken: unknown = Reflect.get(raw, "idToken");
  const claims: unknown = Reflect.get(raw, "claims");
  return {
    ...tokens,
    ...(typeof idToken === "string" ? { idToken } : {}),
    ...(typeof claims === "object" && claims !== null ? { claims: { ...claims } } : {}),
  };
}

function parsePending(raw: unknown): Pending | undefined {
  if (!isRecordOf(raw, PENDING_KEYS)) return undefined;
  const { verifier, state, nonce, returnTo, callbackUrl } = raw;
  return typeof verifier === "string" &&
    typeof state === "string" &&
    typeof nonce === "string" &&
    typeof returnTo === "string" &&
    typeof callbackUrl === "string"
    ? { verifier, state, nonce, returnTo, callbackUrl }
    : undefined;
}

function bearer(tokens: Tokens | undefined): RequestValues {
  return tokens === undefined ? {} : { Authorization: `Bearer ${tokens.access}` };
}

function signInFailed(cause: unknown): AdminError {
  if (cause instanceof AdminError) return cause;
  if (cause instanceof TypeError) {
    return new AdminError("network", "The identity provider cannot be reached", {
      cause,
      delivery: "sent",
    });
  }
  return new AdminError("unauthorized", "The identity provider did not sign you in", {
    cause,
    delivery: "answered",
  });
}

interface Provider {
  readonly client: oauth.Client;
  readonly clientAuth: oauth.ClientAuth;
  readonly options: { [oauth.customFetch]?: typeof fetch; [oauth.allowInsecureRequests]?: boolean };
  readonly authorizationServer: () => Promise<oauth.AuthorizationServer>;
}

function createProvider(config: OidcAuthConfig): Provider {
  const issuer = new URL(config.issuer);
  const options = {
    ...(config.fetch === undefined ? {} : { [oauth.customFetch]: config.fetch }),
    ...(issuer.protocol === "http:" && LOCAL_HOSTS.has(issuer.hostname)
      ? { [oauth.allowInsecureRequests]: true }
      : {}),
  };
  const discovery = singleFlight(async () =>
    oauth.processDiscoveryResponse(issuer, await oauth.discoveryRequest(issuer, options)),
  );
  let server: oauth.AuthorizationServer | undefined;
  return {
    client: { client_id: config.clientId },
    clientAuth: oauth.None(),
    options,
    authorizationServer: async () => {
      server ??= await discovery().catch((cause: unknown) => {
        throw signInFailed(cause);
      });
      return server;
    },
  };
}

function nextTokens(result: oauth.TokenEndpointResponse, previous?: OidcTokens): OidcTokens {
  const claims = oauth.getValidatedIdTokenClaims(result) ?? previous?.claims;
  const refresh = result.refresh_token ?? previous?.refresh;
  const idToken = result.id_token ?? previous?.idToken;
  return {
    access: result.access_token,
    ...(refresh === undefined ? {} : { refresh }),
    ...(result.expires_in === undefined
      ? {}
      : { expiresAt: Date.now() + result.expires_in * SECOND_MS }),
    ...(idToken === undefined ? {} : { idToken }),
    ...(claims === undefined ? {} : { claims: { ...claims } }),
  };
}

export function createOidcAuth(
  config: OidcAuthConfig,
  deps: OidcDependencies = BROWSER,
): AuthMechanism {
  const { client, clientAuth, options, authorizationServer } = createProvider(config);
  const name = `oidc:${config.issuer}:${config.clientId}`;
  const stored = slot(config.storage ?? "session", name, parseOidcTokens);
  const pending = slot("session", `${name}:pending`, parsePending);
  const http = createHttp(config.issuer, config.fetch);

  function keep(result: oauth.TokenEndpointResponse, previous?: OidcTokens): void {
    stored.write(nextTokens(result, previous));
  }

  async function authorize(input: Extract<SignInInput, { kind: "redirect" }>): Promise<string> {
    const as = await authorizationServer();
    if (as.authorization_endpoint === undefined) {
      throw new AdminError("server", "The identity provider has no authorization endpoint");
    }
    const verifier = oauth.generateRandomCodeVerifier();
    const state = oauth.generateRandomState();
    const nonce = oauth.generateRandomNonce();
    pending.write({
      verifier,
      state,
      nonce,
      returnTo: input.returnTo,
      callbackUrl: input.callbackUrl,
    });
    const url = new URL(as.authorization_endpoint);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: input.callbackUrl,
      response_type: "code",
      scope: config.scope ?? DEFAULT_SCOPE,
      code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
      code_challenge_method: "S256",
      state,
      nonce,
    }).toString();
    return url.href;
  }

  async function complete(callbackUrl: string): Promise<string> {
    const saved = pending.read();
    pending.clear();
    if (saved === undefined) {
      throw new AdminError("unauthorized", "No sign-in is waiting for this answer", {
        delivery: "notSent",
      });
    }
    const as = await authorizationServer();
    try {
      const params = oauth.validateAuthResponse(as, client, new URL(callbackUrl), saved.state);
      const response = await oauth.authorizationCodeGrantRequest(
        as,
        client,
        clientAuth,
        params,
        saved.callbackUrl,
        saved.verifier,
        options,
      );
      keep(
        await oauth.processAuthorizationCodeResponse(as, client, response, {
          expectedNonce: saved.nonce,
          requireIdToken: true,
        }),
      );
    } catch (cause) {
      throw signInFailed(cause);
    }
    return saved.returnTo;
  }

  const renew = singleFlight(async (): Promise<boolean> => {
    const current = stored.read();
    if (current?.refresh === undefined) return false;
    const as = await authorizationServer();
    try {
      const response = await oauth.refreshTokenGrantRequest(
        as,
        client,
        clientAuth,
        current.refresh,
        options,
      );
      keep(await oauth.processRefreshTokenResponse(as, client, response), current);
      return true;
    } catch (cause) {
      if (cause instanceof TypeError) throw signInFailed(cause);
      stored.clear();
      return false;
    }
  });

  async function userOf(tokens: OidcTokens): Promise<AuthUser | undefined> {
    const me = config.me ?? "claims";
    if (me === "claims") return readUser(tokens.claims);
    if (me !== "userinfo") return http.user(me, bearer(tokens));
    const as = await authorizationServer();
    const subject =
      typeof tokens.claims?.sub === "string" ? tokens.claims.sub : oauth.skipSubjectCheck;
    try {
      const response = await oauth.userInfoRequest(as, client, tokens.access, options);
      return readUser(await oauth.processUserInfoResponse(as, client, subject, response));
    } catch (cause) {
      throw signInFailed(cause);
    }
  }

  return {
    method: {
      kind: "redirect",
      ...(config.provider === undefined ? {} : { provider: config.provider }),
    },
    login: async (input) => {
      if (input.kind !== "redirect") throw unsupportedInput(input);
      const url = await authorize(input);
      if (input.popup !== true) {
        deps.navigate(url);
        return;
      }
      const popup = deps.openPopup(url);
      if (popup === null) {
        pending.clear();
        throw new AdminError("unsupported", "The browser blocked the sign-in window", {
          delivery: "notSent",
        });
      }
      await complete(await awaitPopupCallback(popup));
    },
    completeLogin: complete,
    logout: async () => {
      const tokens = stored.read();
      stored.clear();
      if (config.endSession !== true || tokens === undefined) return;
      const as = await authorizationServer().catch(() => undefined);
      if (as?.end_session_endpoint === undefined) return;
      const url = new URL(as.end_session_endpoint);
      url.searchParams.set("client_id", config.clientId);
      if (tokens.idToken !== undefined) url.searchParams.set("id_token_hint", tokens.idToken);
      deps.navigate(url.href);
    },
    currentUser: async () => {
      const tokens = await freshTokens(() => stored.read(), renew);
      return tokens === undefined ? undefined : userOf(tokens);
    },
    headers: async () => bearer(await freshTokens(() => stored.read(), renew)),
    query: () => Promise.resolve({}),
    refresh: () => renew(),
  };
}
