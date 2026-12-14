import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { authRequestParts } from "../../src/transport/auth.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import type { RestAdapterOptions } from "../../src/openapi/index.js";
import { createQuery } from "../../src/query/create.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PRODUCTS = `${BASE}/products?page=1&per_page=25`;
const EMPTY_PAGE = { data: [], meta: { total: 0 } };
const API_KEY = "k-123";

function decodeBasic(header: string): string {
  const bytes = Uint8Array.from(atob(header.replace("Basic ", "")), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function listWith(routes: string[], opts: RestAdapterOptions, meta?: Record<string, unknown>) {
  const fake = fakeFetch(
    Object.fromEntries(routes.map((url) => [`GET ${url}`, () => jsonResponse(EMPTY_PAGE)])),
  );
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: fake.fetch,
    ...opts,
  });
  return { fake, run: () => adapter.list(makeResource(), createQuery(), meta && { meta }) };
}

describe("basic auth", () => {
  const basic = (user: string, password: string) =>
    authRequestParts({ kind: "basic", user, password });

  it("should_encode_credentials_when_ascii", () => {
    expect(basic("aladdin", "open sesame")).toEqual({
      headers: { Authorization: "Basic YWxhZGRpbjpvcGVuIHNlc2FtZQ==" },
      query: {},
    });
  });

  it("should_encode_utf8_when_password_is_non_ascii", () => {
    const password = "pässwörd-日本語-🔑";

    const parts = basic("üser", password);

    expect(decodeBasic(parts.headers["Authorization"] ?? "")).toBe(`üser:${password}`);
  });

  it("should_keep_colons_in_password_when_encoding", () => {
    const parts = basic("user", "a:b:c");

    expect(decodeBasic(parts.headers["Authorization"] ?? "")).toBe("user:a:b:c");
  });

  it("should_throw_when_user_contains_colon", () => {
    expect(() => basic("us:er", "pw")).toThrow(AdminError);
  });
});

describe("api key auth", () => {
  const apiKey = (name: string, location?: "header" | "query") =>
    authRequestParts({ kind: "apiKey", name, value: API_KEY, in: location });

  it("should_return_header_when_name_valid", () => {
    expect(apiKey("X-Api-Key")).toEqual({ headers: { "X-Api-Key": API_KEY }, query: {} });
  });

  it.each(["", "Bad Name", "X:Key", "X-Ключ"])("should_throw_when_header_name_is_%j", (name) => {
    expect(() => apiKey(name)).toThrow(AdminError);
  });

  it("should_return_query_param_when_in_is_query", () => {
    expect(apiKey("api_key", "query")).toEqual({ headers: {}, query: { api_key: API_KEY } });
  });

  it("should_throw_when_query_param_name_is_empty", () => {
    expect(() => apiKey("", "query")).toThrow("API key query parameter name is empty");
  });

  it("should_return_no_parts_when_auth_is_absent", () => {
    expect(authRequestParts(undefined)).toEqual({ headers: {}, query: {} });
  });
});

describe("rest adapter auth", () => {
  it("should_append_query_params_after_mapped_params_when_query_option_given", async () => {
    const { fake, run } = listWith([`${PRODUCTS}&api_key=${API_KEY}`], {
      query: () => ({ api_key: API_KEY }),
    });

    await run();

    expect(fake.requests[0]?.url).toBe(`${PRODUCTS}&api_key=${API_KEY}`);
  });

  it("should_let_meta_query_win_when_names_collide", async () => {
    const { fake, run } = listWith(
      [`${PRODUCTS}&api_key=meta`],
      { query: () => ({ api_key: API_KEY }) },
      { query: { api_key: "meta" } },
    );

    await run();

    expect(fake.requests[0]?.url).toBe(`${PRODUCTS}&api_key=meta`);
  });

  it("should_evaluate_query_on_every_request_when_values_change", async () => {
    let n = 0;
    const { fake, run } = listWith([`${PRODUCTS}&t=1`, `${PRODUCTS}&t=2`], {
      query: () => ({ t: String(++n) }),
    });

    await run();
    await run();

    expect(fake.requests.map((r) => r.url)).toEqual([`${PRODUCTS}&t=1`, `${PRODUCTS}&t=2`]);
  });

  it("should_reject_not_sent_when_query_throws", async () => {
    const { fake, run } = listWith([PRODUCTS], {
      query: () => {
        throw new Error("no key");
      },
    });

    const error = await run().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AdminError);
    expect((error as AdminError).delivery).toBe("notSent");
    expect(fake.requests).toHaveLength(0);
  });
});

describe("static auth option", () => {
  const USER = "üser";
  const NON_ASCII_PASSWORD = "pässwörd-日本語-🔑";
  const KEY_NAME = "X-Api-Key";
  const QUERY_KEY_NAME = "api_key";
  const OVERRIDE = "from-headers";
  const INVALID_HEADER_NAME = "Bad Name";
  const UNAUTHORIZED = 401;
  const SECRET_TAIL = "s3cr3t-tail";
  const AUTHORIZATION = "Authorization";
  const ABOVE_LATIN1 = "\u20ac";
  const LATIN1 = "\u00e9";

  function creationError(auth: RestAdapterOptions["auth"]): Error {
    try {
      createRestAdapter(restConfig(), { mapping: "laravel", auth });
    } catch (error) {
      if (error instanceof Error) return error;
    }
    throw new Error("expected adapter creation to throw");
  }

  it("should_send_basic_authorization_when_auth_is_basic", async () => {
    const { fake, run } = listWith([PRODUCTS], {
      auth: { kind: "basic", user: USER, password: NON_ASCII_PASSWORD },
    });

    await run();

    const header = fake.requests[0]?.headers.get("Authorization") ?? "";
    expect(header).toMatch(/^Basic /);
    expect(decodeBasic(header)).toBe(`${USER}:${NON_ASCII_PASSWORD}`);
  });

  it("should_send_api_key_header_when_auth_is_api_key", async () => {
    const { fake, run } = listWith([PRODUCTS], {
      auth: { kind: "apiKey", name: KEY_NAME, value: API_KEY },
    });

    await run();

    expect(fake.requests[0]?.headers.get(KEY_NAME)).toBe(API_KEY);
    expect(fake.requests[0]?.url).toBe(PRODUCTS);
  });

  it("should_send_api_key_in_query_when_in_is_query", async () => {
    const url = `${PRODUCTS}&${QUERY_KEY_NAME}=${API_KEY}`;
    const { fake, run } = listWith([url], {
      auth: { kind: "apiKey", name: QUERY_KEY_NAME, value: API_KEY, in: "query" },
    });

    await run();

    expect(fake.requests[0]?.url).toBe(url);
    expect(fake.requests[0]?.headers.has(QUERY_KEY_NAME)).toBe(false);
  });

  it("should_let_headers_option_override_auth_when_names_clash", async () => {
    const { fake, run } = listWith([PRODUCTS], {
      auth: { kind: "apiKey", name: KEY_NAME, value: API_KEY },
      headers: () => ({ [KEY_NAME.toLowerCase()]: OVERRIDE }),
    });

    await run();

    expect(fake.requests[0]?.headers.get(KEY_NAME)).toBe(OVERRIDE);
  });

  it("should_let_query_option_override_api_key_when_names_clash", async () => {
    const url = `${PRODUCTS}&${QUERY_KEY_NAME}=${OVERRIDE}`;
    const { fake, run } = listWith([url], {
      auth: { kind: "apiKey", name: QUERY_KEY_NAME, value: API_KEY, in: "query" },
      query: () => ({ [QUERY_KEY_NAME]: OVERRIDE }),
    });

    await run();

    expect(fake.requests[0]?.url).toBe(url);
  });

  it("should_let_meta_headers_override_auth_when_names_clash", async () => {
    const { fake, run } = listWith(
      [PRODUCTS],
      { auth: { kind: "apiKey", name: KEY_NAME, value: API_KEY } },
      { headers: { [KEY_NAME]: OVERRIDE } },
    );

    await run();

    expect(fake.requests[0]?.headers.get(KEY_NAME)).toBe(OVERRIDE);
  });

  it("should_throw_at_creation_when_api_key_header_name_is_invalid", () => {
    const auth: RestAdapterOptions["auth"] = {
      kind: "apiKey",
      name: INVALID_HEADER_NAME,
      value: API_KEY,
    };

    const create = () => createRestAdapter(restConfig(), { mapping: "laravel", auth });

    expect(create).toThrow(AdminError);
    expect(create).toThrow(`Invalid API key header name: ${JSON.stringify(INVALID_HEADER_NAME)}`);
  });

  it("should_throw_at_creation_when_basic_user_contains_colon", () => {
    const auth: RestAdapterOptions["auth"] = { kind: "basic", user: "us:er", password: "pw" };

    const create = () => createRestAdapter(restConfig(), { mapping: "laravel", auth });

    expect(create).toThrow("Basic auth user must not contain a colon");
  });

  it.each([
    ["carriage_return", "\r"],
    ["line_feed", "\n"],
    ["nul", "\0"],
  ])("should_throw_without_secret_at_creation_when_api_key_value_has_%s", (_label, character) => {
    const secret = `${API_KEY}${character}${SECRET_TAIL}`;
    const auth: RestAdapterOptions["auth"] = { kind: "apiKey", name: KEY_NAME, value: secret };

    const error = creationError(auth);

    expect(error).toBeInstanceOf(AdminError);
    expect(error.message).toContain(KEY_NAME);
    expect(error.message).not.toContain(SECRET_TAIL);
    expect(error.cause).toBeUndefined();
  });

  it("should_throw_without_secret_at_creation_when_api_key_value_is_above_latin1", () => {
    const secret = `${API_KEY}${ABOVE_LATIN1}${SECRET_TAIL}`;
    const auth: RestAdapterOptions["auth"] = { kind: "apiKey", name: KEY_NAME, value: secret };

    const error = creationError(auth);

    expect(error).toBeInstanceOf(AdminError);
    expect(error.message).toContain(KEY_NAME);
    expect(error.message).not.toContain(SECRET_TAIL);
    expect(error.cause).toBeUndefined();
  });

  it("should_send_api_key_header_when_value_is_latin1", async () => {
    const value = `${API_KEY}${LATIN1}`;
    const { fake, run } = listWith([PRODUCTS], {
      auth: { kind: "apiKey", name: KEY_NAME, value },
    });

    await run();

    expect(fake.requests[0]?.headers.get(KEY_NAME)).toBe(value);
  });

  it.each([
    ["user", { kind: "basic", user: `${USER}\r\n${SECRET_TAIL}`, password: "pw" }],
    ["password", { kind: "basic", user: USER, password: `pw\0${SECRET_TAIL}` }],
  ] as const)(
    "should_throw_without_secret_at_creation_when_basic_%s_has_control_characters",
    (_label, auth) => {
      const error = creationError(auth);

      expect(error).toBeInstanceOf(AdminError);
      expect(error.message).toContain(AUTHORIZATION);
      expect(error.message).not.toContain(SECRET_TAIL);
      expect(error.cause).toBeUndefined();
    },
  );

  it("should_percent_encode_query_api_key_when_value_has_reserved_characters", async () => {
    const value = "a&b=c d";
    const url = `${PRODUCTS}&${QUERY_KEY_NAME}=a%26b%3Dc+d`;
    const { fake, run } = listWith([url], {
      auth: { kind: "apiKey", name: QUERY_KEY_NAME, value, in: "query" },
    });

    await run();

    const sent = new URL(fake.requests[0]?.url ?? "");
    expect(sent.href).toBe(url);
    expect([...sent.searchParams.keys()]).toEqual(["page", "per_page", QUERY_KEY_NAME]);
    expect(sent.searchParams.get(QUERY_KEY_NAME)).toBe(value);
  });

  it("should_send_auth_again_when_retrying_after_recovery", async () => {
    let calls = 0;
    const fake = fakeFetch({
      [`GET ${PRODUCTS}`]: () => {
        calls += 1;
        return calls === 1 ? jsonResponse({}, UNAUTHORIZED) : jsonResponse(EMPTY_PAGE);
      },
    });
    const adapter = createRestAdapter(restConfig(), {
      mapping: "laravel",
      fetch: fake.fetch,
      auth: { kind: "apiKey", name: KEY_NAME, value: API_KEY },
      recover: () => Promise.resolve(true),
    });

    await adapter.list(makeResource(), createQuery());

    expect(fake.requests.map((request) => request.headers.get(KEY_NAME))).toEqual([
      API_KEY,
      API_KEY,
    ]);
  });
});
