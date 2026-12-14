const XSRF_COOKIE = "XSRF-TOKEN";
const XSRF_HEADER = "X-XSRF-TOKEN";
const CSRF_COOKIE_PATH = "/sanctum/csrf-cookie";
const LOGIN_PATH = "/login";
const EXPIRED_MAX_AGE = /;\s*max-age=0\s*(;|$)/i;

export interface Session {
  fetch: typeof fetch;
  withoutCsrf: typeof fetch;
  login(email: string, password: string): Promise<void>;
}

class CookieJar {
  readonly #cookies = new Map<string, string>();

  store(response: Response): void {
    for (const header of response.headers.getSetCookie()) this.#storeOne(header);
  }

  get(name: string): string | undefined {
    return this.#cookies.get(name);
  }

  header(): string {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  #storeOne(header: string): void {
    const pair = header.split(";", 1)[0] ?? "";
    const separator = pair.indexOf("=");
    if (separator <= 0) return;
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    if (value === "" || EXPIRED_MAX_AGE.test(header)) this.#cookies.delete(name);
    else this.#cookies.set(name, value);
  }
}

function requestHeaders(init: RequestInit | undefined, jar: CookieJar, origin: string): Headers {
  const headers = new Headers(init?.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  headers.set("Origin", origin);
  headers.set("Referer", `${origin}/`);
  const cookie = jar.header();
  if (cookie !== "") headers.set("Cookie", cookie);
  return headers;
}

function csrfToken(jar: CookieJar): string | undefined {
  const raw = jar.get(XSRF_COOKIE);
  return raw === undefined ? undefined : decodeURIComponent(raw);
}

function jarFetch(jar: CookieJar, origin: string, withCsrf: boolean): typeof fetch {
  return async (input, init) => {
    const headers = requestHeaders(init, jar, origin);
    const token = withCsrf ? csrfToken(jar) : undefined;
    if (token !== undefined) headers.set(XSRF_HEADER, token);
    const response = await fetch(input, { ...init, headers, redirect: "manual" });
    jar.store(response);
    return response;
  };
}

async function expectOk(response: Response, step: string): Promise<void> {
  if (response.ok) return;
  const body = await response.text();
  throw new Error(`${step} failed with HTTP ${response.status}: ${body}`);
}

export function createSession(baseUrl: string): Session {
  const origin = new URL(baseUrl).origin;
  const jar = new CookieJar();
  const sessionFetch = jarFetch(jar, origin, true);

  async function login(email: string, password: string): Promise<void> {
    await expectOk(await sessionFetch(origin + CSRF_COOKIE_PATH), "CSRF cookie request");
    const response = await sessionFetch(origin + LOGIN_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    await expectOk(response, "Login");
  }

  return { fetch: sessionFetch, withoutCsrf: jarFetch(jar, origin, false), login };
}
