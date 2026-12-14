import { AdminError } from "@admigo/core";
import type { AuthUser, UserSource } from "./types";
import { webUrl } from "@/shared/lib";

type AdminErrorKind = AdminError["kind"];

const KINDS: Readonly<Record<number, AdminErrorKind>> = {
  400: "validation",
  401: "unauthorized",
  403: "forbidden",
  404: "notFound",
  409: "conflict",
  422: "validation",
};

const JSON_TYPE = "application/json";

export interface Http {
  readonly send: (path: string, init?: RequestInit) => Promise<Response>;
  readonly call: (path: string, init?: RequestInit) => Promise<void>;
  readonly expect: (path: string, init?: RequestInit) => Promise<unknown>;
  readonly user: (source: UserSource, headers?: HeadersInit) => Promise<AuthUser | undefined>;
}

export function joinUrl(baseUrl: string, path: string): string {
  return webUrl(path) !== undefined ? path : `${baseUrl.replace(/\/+$/u, "")}${path}`;
}

export function failureOf(response: Response): AdminError {
  const kind = KINDS[response.status] ?? "server";
  return new AdminError(kind, `Authentication request failed with HTTP ${response.status}`, {
    status: response.status,
    delivery: "answered",
  });
}

async function release(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

export function jsonInit(body: unknown, init: RequestInit = {}): RequestInit {
  return {
    ...init,
    method: "POST",
    headers: { "Content-Type": JSON_TYPE, ...init.headers },
    body: JSON.stringify(body),
  };
}

export function valueAt(body: unknown, path: string | undefined): unknown {
  if (path === undefined || path === "") return body;
  let current = body;
  for (const key of path.split(".")) {
    if (typeof current !== "object" || current === null || !Object.hasOwn(current, key)) {
      return undefined;
    }
    current = Reflect.get(current, key);
  }
  return current;
}

function text(record: object, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value: unknown = Reflect.get(record, key);
    if (typeof value === "string" && value !== "") return value;
  }
  return undefined;
}

function identity(record: object): string | number | undefined {
  for (const key of ["id", "sub"]) {
    const value: unknown = Reflect.get(record, key);
    if (typeof value === "string" || typeof value === "number") return value;
  }
  return undefined;
}

function firstRole(record: object): string | undefined {
  const role = text(record, ["role"]);
  if (role !== undefined) return role;
  const roles: unknown = Reflect.get(record, "roles");
  return Array.isArray(roles) && typeof roles[0] === "string" ? roles[0] : undefined;
}

const NAME_KEYS = [
  "name",
  "full_name",
  "fullName",
  "display_name",
  "displayName",
  "preferred_username",
  "username",
  "login",
  "email",
] as const;

function namedRecord(raw: object): object | undefined {
  if (text(raw, NAME_KEYS) !== undefined) return raw;
  return Object.values(raw).find(
    (value: unknown): value is object =>
      typeof value === "object" && value !== null && text(value, NAME_KEYS) !== undefined,
  );
}

export function readUser(value: unknown): AuthUser | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const raw = namedRecord(value);
  const name = raw === undefined ? undefined : text(raw, NAME_KEYS);
  if (raw === undefined || name === undefined) {
    throw new AdminError("server", "The current user has no name; map it with me.map", {
      delivery: "answered",
    });
  }
  const id = identity(raw);
  const email = text(raw, ["email"]);
  const role = firstRole(raw);
  const avatarUrl = text(raw, ["avatar_url", "avatarUrl", "avatar", "picture", "image"]);
  return {
    ...(id === undefined ? {} : { id }),
    name,
    ...(email === undefined ? {} : { email }),
    ...(role === undefined ? {} : { role }),
    ...(avatarUrl === undefined ? {} : { avatarUrl }),
  };
}

export function userSource(me: string | UserSource): UserSource {
  return typeof me === "string" ? { url: me } : me;
}

export function createHttp(
  baseUrl: string,
  fetchFn: typeof fetch = fetch,
  defaults: RequestInit = {},
): Http {
  async function send(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetchFn(joinUrl(baseUrl, path), {
        ...defaults,
        ...init,
        headers: { Accept: JSON_TYPE, ...defaults.headers, ...init.headers },
      });
    } catch (cause) {
      throw new AdminError("network", "Authentication request failed", {
        cause,
        delivery: "sent",
      });
    }
  }

  async function call(path: string, init?: RequestInit): Promise<void> {
    await release(await send(path, init));
  }

  async function expect(path: string, init?: RequestInit): Promise<unknown> {
    const response = await send(path, init);
    if (!response.ok) {
      await release(response);
      throw failureOf(response);
    }
    const body = await response.text();
    if (body.trim() === "") return undefined;
    try {
      return JSON.parse(body);
    } catch (cause) {
      throw new AdminError("server", "Authentication response is not JSON", {
        cause,
        status: response.status,
        delivery: "answered",
      });
    }
  }

  async function user(source: UserSource, headers?: HeadersInit): Promise<AuthUser | undefined> {
    let body: unknown;
    try {
      body = await expect(source.url, { headers });
    } catch (error) {
      if (error instanceof AdminError && error.kind === "unauthorized") return undefined;
      throw error;
    }
    const raw = valueAt(body, source.path);
    if (raw === undefined || raw === null) return undefined;
    return source.map === undefined ? readUser(raw) : source.map(raw);
  }

  return { send, call, expect, user };
}
