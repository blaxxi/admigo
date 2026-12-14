import { AdminError } from "@admigo/core";
import { http, HttpResponse } from "msw";
import type { JsonBodyType, RequestHandler } from "msw";
import { createAuth } from "../../src/shared/auth";
import type { AuthMechanism, AuthUser, SessionAuthConfig } from "../../src/shared/auth";
import { lumenFetch } from "./lumen";

export const AUTH_BASE_URL = "http://auth.test";

export interface Recorded {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers;
  readonly body: unknown;
  readonly query: URLSearchParams;
}

export interface Recorder {
  readonly requests: Recorded[];
  readonly fetch: typeof fetch;
  paths(): string[];
}

async function bodyOf(request: Request): Promise<unknown> {
  const text = await request.clone().text();
  if (text === "") return undefined;
  const type = request.headers.get("Content-Type") ?? "";
  return type.includes("json") ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
}

export function recorder(handlers: readonly RequestHandler[]): Recorder {
  const requests: Recorded[] = [];
  const answer = lumenFetch(handlers);
  return {
    requests,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push({
        method: request.method,
        path: url.pathname,
        headers: request.headers,
        body: await bodyOf(request),
        query: url.searchParams,
      });
      return answer(request);
    },
    paths: () => requests.map(({ method, path }) => `${method} ${path}`),
  };
}

export const LUMEN_USER = { id: 1, name: "Ada Admin", email: "admin@lumen.test", role: "admin" };

export const EXPECTED_USER: AuthUser = {
  id: 1,
  name: "Ada Admin",
  email: "admin@lumen.test",
  role: "admin",
};

export function at(path: string): string {
  return `${AUTH_BASE_URL}${path}`;
}

export const answer = {
  ok: (path: string, method: "get" | "post" | "delete" = "get") =>
    http[method](at(path), () => new HttpResponse(null, { status: 204 })),
  json: (path: string, body: JsonBodyType, method: "get" | "post" = "get") =>
    http[method](at(path), () => HttpResponse.json(body)),
  status: (path: string, status: number, method: "get" | "post" = "get") =>
    http[method](at(path), () => HttpResponse.json({ message: "secret detail" }, { status })),
  drop: (path: string, method: "get" | "post" = "get") =>
    http[method](at(path), () => HttpResponse.error()),
};

export async function rejection(promise: Promise<unknown>): Promise<AdminError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof AdminError))
    throw new Error(`Expected an AdminError, got ${String(error)}`);
  return error;
}

export { clearKept } from "../../src/shared/auth/vault";

export function clearStorages(): void {
  sessionStorage.clear();
  localStorage.clear();
}

export const LUMEN_LOGIN = { email: "admin@lumen.test", password: "password" } as const;

export interface FakeBackend {
  readonly handlers: RequestHandler[];
  readonly signedIn: () => boolean;
  readonly endSession: () => void;
  readonly disableAccount: () => void;
  readonly answerLogin: (status: number) => void;
}

const NO_CONTENT = 204;
const UNAUTHENTICATED = 401;
const ACCOUNT_DISABLED = 403;
const WRONG_CREDENTIALS = 422;

function isLogin(body: unknown): boolean {
  return (
    typeof body === "object" &&
    body !== null &&
    Reflect.get(body, "email") === LUMEN_LOGIN.email &&
    Reflect.get(body, "password") === LUMEN_LOGIN.password
  );
}

export function fakeSanctum(signedIn = false): FakeBackend {
  const state = { signedIn, disabled: false, forced: 0 };
  const unauthenticated = () =>
    HttpResponse.json({ message: "Unauthenticated." }, { status: UNAUTHENTICATED });
  return {
    handlers: [
      http.get(at("/sanctum/csrf-cookie"), () => new HttpResponse(null, { status: NO_CONTENT })),
      http.post(at("/login"), async ({ request }) => {
        if (state.forced !== 0) {
          return HttpResponse.json({ message: "secret detail" }, { status: state.forced });
        }
        if (!isLogin(await request.json())) {
          return HttpResponse.json({ message: "secret detail" }, { status: WRONG_CREDENTIALS });
        }
        state.signedIn = true;
        return new HttpResponse(null, { status: NO_CONTENT });
      }),
      http.post(at("/logout"), () => {
        state.signedIn = false;
        return new HttpResponse(null, { status: NO_CONTENT });
      }),
      http.get(at("/api/me"), () => {
        if (state.disabled) return HttpResponse.json({}, { status: ACCOUNT_DISABLED });
        return state.signedIn ? HttpResponse.json({ data: LUMEN_USER }) : unauthenticated();
      }),
      http.all("http://lumen.test/api/*", () => (state.signedIn ? undefined : unauthenticated())),
    ],
    signedIn: () => state.signedIn,
    endSession: () => {
      state.signedIn = false;
    },
    disableAccount: () => {
      state.disabled = true;
    },
    answerLogin: (status) => {
      state.forced = status;
    },
  };
}

export function sanctumAuth(backend: FakeBackend, overrides: Partial<SessionAuthConfig> = {}) {
  return createAuth({
    kind: "session",
    preset: "sanctum",
    baseUrl: AUTH_BASE_URL,
    me: { url: "/api/me", path: "data" },
    fetch: recorder(backend.handlers).fetch,
    ...overrides,
  });
}

export function customAuth(overrides: Partial<AuthMechanism> = {}): AuthMechanism {
  let user: AuthUser | undefined;
  return {
    method: { kind: "redirect", provider: "Acme ID" },
    login: () => Promise.resolve(),
    logout: () => {
      user = undefined;
      return Promise.resolve();
    },
    currentUser: () => Promise.resolve(user),
    headers: () => Promise.resolve({}),
    query: () => Promise.resolve({}),
    refresh: () => Promise.resolve(false),
    completeLogin: () => {
      user = EXPECTED_USER;
      return Promise.resolve("/orders");
    },
    ...overrides,
  };
}

export function signedInAuth(signedInUser: AuthUser = EXPECTED_USER): AuthMechanism {
  let user: AuthUser | undefined = signedInUser;
  return customAuth({
    method: { kind: "password", identifier: "email", remember: false },
    currentUser: () => Promise.resolve(user),
    logout: () => {
      user = undefined;
      return Promise.resolve();
    },
  });
}
