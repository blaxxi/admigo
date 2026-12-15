import { AdminError } from "@admigo/core";
import { webUrl } from "@/shared/lib";
import { createHttp, failureOf, jsonInit, userSource } from "./http";
import type { Http } from "./http";
import { passwordBody, passwordInput, passwordMethod } from "./password";
import type { AuthMechanism, SessionAuthConfig, UserSource } from "./types";

type Csrf = Exclude<NonNullable<SessionAuthConfig["csrf"]>, false>;

interface Preset {
  readonly login: string;
  readonly logout: string;
  readonly me: string | UserSource;
  readonly csrf?: Csrf;
  readonly remember?: string;
}

const PRESETS: Readonly<Record<NonNullable<SessionAuthConfig["preset"]>, Preset>> = {
  sanctum: {
    login: "/login",
    logout: "/logout",
    me: "/api/user",
    csrf: {
      url: "/sanctum/csrf-cookie",
      cookie: "XSRF-TOKEN",
      header: "X-XSRF-TOKEN",
      expiredStatus: 419,
    },
  },
  betterAuth: {
    login: "/api/auth/sign-in/email",
    logout: "/api/auth/sign-out",
    me: { url: "/api/auth/get-session", path: "user" },
    remember: "rememberMe",
  },
};

const DEFAULTS = { login: "/login", logout: "/logout" } as const;
const SESSION_GONE = 401;

function readCookie(name: string): string | undefined {
  const prefix = `${name}=`;
  const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith(prefix));
  return entry === undefined ? undefined : decodeURIComponent(entry.slice(prefix.length));
}

function originOf(baseUrl: string): string {
  return webUrl(baseUrl)?.origin ?? "";
}

function csrfOf(config: SessionAuthConfig, preset: Preset | undefined): Csrf | undefined {
  if (config.csrf === false) return undefined;
  return config.csrf ?? preset?.csrf;
}

export function createSessionAuth(config: SessionAuthConfig): AuthMechanism {
  const preset = config.preset === undefined ? undefined : PRESETS[config.preset];
  const csrf = csrfOf(config, preset);
  const form = { ...config, remember: config.remember ?? preset?.remember };
  const me = config.me ?? preset?.me;
  if (me === undefined) throw new Error("Session sign-in needs `me`, the current user endpoint.");
  const source = userSource(me);
  const http = createHttp(config.baseUrl, config.fetch, { credentials: "include" });
  const root = createHttp(originOf(config.baseUrl), config.fetch, { credentials: "include" });
  const presetCsrf = config.csrf === undefined && preset?.csrf !== undefined;
  const route = (own: string | undefined, fallback: "login" | "logout"): [Http, string] =>
    own === undefined
      ? [preset === undefined ? http : root, preset?.[fallback] ?? DEFAULTS[fallback]]
      : [http, own];
  const users = config.me === undefined ? root : http;

  function csrfHeaders(): Record<string, string> {
    const token = csrf === undefined ? undefined : readCookie(csrf.cookie);
    return csrf === undefined || token === undefined ? {} : { [csrf.header]: token };
  }

  async function endSession(): Promise<void> {
    const [client, path] = route(config.logout, "logout");
    const response = await client.send(path, {
      method: config.logoutMethod ?? "POST",
      headers: csrfHeaders(),
    });
    await response.body?.cancel().catch(() => undefined);
    if (!response.ok && response.status !== SESSION_GONE) throw failureOf(response);
  }

  async function refreshCsrf(): Promise<void> {
    if (csrf?.url !== undefined) await (presetCsrf ? root : http).expect(csrf.url);
  }

  return {
    method: passwordMethod(form),
    credentials: "include",
    login: async (input) => {
      const credentials = passwordInput(input);
      await refreshCsrf();
      const [client, path] = route(config.login, "login");
      await client.expect(
        path,
        jsonInit(passwordBody(form, credentials), { headers: csrfHeaders() }),
      );
    },
    logout: async () => {
      try {
        await endSession();
      } catch (error) {
        if (!(error instanceof AdminError) || error.status !== csrf?.expiredStatus) throw error;
        await refreshCsrf();
        await endSession();
      }
    },
    currentUser: () => users.user(source),
    headers: () => Promise.resolve(csrfHeaders()),
    query: () => Promise.resolve({}),
    refresh: async (error: AdminError) => {
      if (csrf?.expiredStatus === undefined || error.status !== csrf.expiredStatus) return false;
      await refreshCsrf();
      return true;
    },
  };
}
