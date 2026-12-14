import { AdminError } from "@admigo/core";
import { createHttp, jsonInit, userSource, valueAt } from "./http";
import { passwordBody, passwordInput, passwordOption, unsupportedInput } from "./password";
import type { PasswordForm } from "./password";
import { isRecordOf, slot } from "./storage";
import type {
  AuthMechanism,
  AuthUser,
  SignInInput,
  SignInMethod,
  SignInOption,
  TokenAuthConfig,
  TokenRedirect,
} from "./types";
import { kept } from "./vault";

export interface TokenDependencies {
  readonly navigate: (url: string) => void;
}

const BROWSER: TokenDependencies = {
  navigate: (url) => {
    window.location.assign(url);
  },
};

const TOKEN_PARAM = "token";
const PROVIDER = "{provider}";
const CALLBACK = "{callbackUrl}";
function parseReturn(raw: unknown): string | undefined {
  return typeof raw === "string" ? raw : undefined;
}

function formOf(config: TokenAuthConfig): PasswordForm {
  const { remember, ...rest } = config;
  const field = typeof remember === "string" ? remember : remember?.field;
  return field === undefined ? rest : { ...rest, remember: field };
}

function tokenMethod(config: TokenAuthConfig, form: PasswordForm): SignInMethod {
  const options: SignInOption[] = [
    ...(config.login === undefined
      ? []
      : [{ ...passwordOption(form), remember: config.remember !== undefined }]),
    ...(config.redirect?.providers ?? (config.redirect === undefined ? [] : [undefined])).map(
      (provider): SignInOption => ({
        kind: "redirect",
        ...(provider === undefined ? {} : { provider }),
      }),
    ),
  ];
  const [only] = options;
  if (only === undefined) throw new Error("Token sign-in needs a login route or a redirect.");
  return options.length === 1 ? only : { kind: "choice", options };
}

function startUrl(
  baseUrl: string,
  redirect: TokenRedirect,
  input: Extract<SignInInput, { kind: "redirect" }>,
): string {
  const path = redirect.start.replaceAll(PROVIDER, encodeURIComponent(input.provider ?? ""));
  const url = new URL(`${baseUrl.replace(/\/+$/u, "")}${path}`);
  for (const [name, value] of Object.entries(redirect.query ?? {}))
    url.searchParams.set(name, value.replaceAll(CALLBACK, input.callbackUrl));
  return url.href;
}

export interface Tokens {
  readonly access: string;
  readonly refresh?: string;
  readonly expiresAt?: number;
}

const EARLY_REFRESH_MS = 30_000;
const SECOND_MS = 1000;
const DEFAULT_FIELDS = {
  access: "access_token",
  refresh: "refresh_token",
  expiresIn: "expires_in",
} as const;

export function parseTokens(raw: unknown): Tokens | undefined {
  if (!isRecordOf(raw, ["access"]) || typeof raw.access !== "string") return undefined;
  const refresh: unknown = Reflect.get(raw, "refresh");
  const expiresAt: unknown = Reflect.get(raw, "expiresAt");
  return {
    access: raw.access,
    ...(typeof refresh === "string" ? { refresh } : {}),
    ...(typeof expiresAt === "number" ? { expiresAt } : {}),
  };
}

function expiresSoon(tokens: Tokens): boolean {
  return tokens.expiresAt !== undefined && tokens.expiresAt - Date.now() < EARLY_REFRESH_MS;
}

export async function freshTokens<T extends Tokens>(
  read: () => T | undefined | Promise<T | undefined>,
  renew: () => Promise<boolean>,
): Promise<T | undefined> {
  const tokens = await read();
  if (tokens?.refresh === undefined || !expiresSoon(tokens)) return tokens;
  await renew();
  return read();
}

export function singleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | undefined;
  return () => {
    running ??= run().finally(() => {
      running = undefined;
    });
    return running;
  };
}

async function staleAware(
  load: () => Promise<AuthUser | undefined>,
): Promise<AuthUser | undefined> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AdminError && error.kind === "forbidden") return undefined;
    throw error;
  }
}

export function createTokenAuth(
  config: TokenAuthConfig,
  deps: TokenDependencies = BROWSER,
): AuthMechanism {
  const fields = { ...DEFAULT_FIELDS, ...config.tokens };
  const scheme = config.scheme ?? "Bearer";
  const http = createHttp(config.baseUrl, config.fetch);
  const source = userSource(config.me);
  const form = formOf(config);
  const name = `token:${config.baseUrl}`;
  const stored = kept(
    slot(config.storage ?? "session", name, parseTokens),
    name,
    parseTokens,
    typeof config.remember === "object" ? config.remember : undefined,
  );
  const pending = slot("session", `token:${config.baseUrl}:pending`, parseReturn);

  function issued(body: unknown, previous?: Tokens): Tokens {
    const access = valueAt(body, fields.access);
    if (typeof access !== "string" || access === "") {
      throw new AdminError("server", "The sign-in answer has no access token", {
        delivery: "answered",
      });
    }
    const refresh = valueAt(body, fields.refresh);
    const expiresIn = valueAt(body, fields.expiresIn);
    const keptRefresh = typeof refresh === "string" ? refresh : previous?.refresh;
    return {
      access,
      ...(keptRefresh === undefined ? {} : { refresh: keptRefresh }),
      ...(typeof expiresIn === "number" ? { expiresAt: Date.now() + expiresIn * SECOND_MS } : {}),
    };
  }

  const renew = singleFlight(async (): Promise<boolean> => {
    const current = await stored.read();
    if (config.refresh === undefined || current?.refresh === undefined) return false;
    try {
      const body = await http.expect(
        config.refresh,
        jsonInit({ [fields.refresh]: current.refresh }),
      );
      await stored.write(issued(body, current));
      return true;
    } catch (error) {
      if (error instanceof AdminError && error.kind === "network") throw error;
      await stored.clear();
      return false;
    }
  });

  function authorization(tokens: Tokens | undefined): Record<string, string> {
    return tokens === undefined ? {} : { Authorization: `${scheme} ${tokens.access}` };
  }

  const { redirect, login } = config;
  return {
    method: tokenMethod(config, form),
    login: async (input) => {
      if (input.kind === "redirect" && redirect !== undefined) {
        pending.write(input.returnTo);
        deps.navigate(startUrl(config.baseUrl, redirect, input));
        return;
      }
      const password = passwordInput(input);
      if (login === undefined) throw unsupportedInput(input);
      const body = await http.expect(login, jsonInit(passwordBody(form, password)));
      await stored.write(issued(body), password.remember === true);
    },
    ...(redirect !== undefined && {
      completeLogin: async (callbackUrl: string) => {
        const returnTo = pending.read() ?? "/";
        pending.clear();
        const token = new URL(callbackUrl).searchParams.get(redirect.token ?? TOKEN_PARAM);
        if (token === null || token === "")
          throw new AdminError("unauthorized", "The sign-in answer has no access token", {
            delivery: "answered",
          });
        await stored.write({ access: token }, false);
        return returnTo;
      },
    }),
    logout: async () => {
      const tokens = await stored.read();
      await stored.clear();
      if (config.logout === undefined || tokens === undefined) return;
      await http
        .call(config.logout, {
          method: config.logoutMethod ?? "POST",
          headers: authorization(tokens),
        })
        .catch(() => undefined);
    },
    currentUser: async () => {
      const tokens = await freshTokens(() => stored.read(), renew);
      if (tokens === undefined) return undefined;
      const user = await staleAware(() => http.user(source, authorization(tokens)));
      if (user !== undefined) return user;
      if (await renew()) {
        const renewed = await staleAware(async () =>
          http.user(source, authorization(await stored.read())),
        );
        if (renewed !== undefined) return renewed;
      }
      await stored.clear();
      return undefined;
    },
    headers: async () => authorization(await freshTokens(() => stored.read(), renew)),
    query: () => Promise.resolve({}),
    refresh: () => renew(),
  };
}
