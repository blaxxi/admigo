import { AdminError } from "@admigo/core";
import { createHttp, userSource } from "./http";
import { passwordInput, unsupportedInput } from "./password";
import { slot } from "./storage";
import type { ApiKeyAuthConfig, AuthMechanism, BasicAuthConfig, RequestValues } from "./types";
import { kept } from "./vault";
import type { Kept } from "./vault";

const FORBIDDEN_CHARACTERS = /[\r\n\0]/u;
const NOTHING: RequestValues = {};

function checked(value: string): string {
  if (FORBIDDEN_CHARACTERS.test(value)) {
    throw new AdminError("validation", "Credentials must not contain line breaks", {
      delivery: "notSent",
    });
  }
  return value;
}

function base64(text: string): string {
  return btoa(
    Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(""),
  );
}

function text(raw: unknown): string | undefined {
  return typeof raw === "string" ? raw : undefined;
}

function rejected(): AdminError {
  return new AdminError("unauthorized", "The credentials were not accepted", {
    status: 401,
    delivery: "answered",
  });
}

const UNAUTHORIZED = 401;

async function forgetOn(error: AdminError, stored: Kept<string>): Promise<boolean> {
  if (error.status === UNAUTHORIZED) await stored.clear();
  return false;
}

export function createBasicAuth(config: BasicAuthConfig): AuthMechanism {
  const http = createHttp(config.baseUrl, config.fetch);
  const source = userSource(config.me);
  const name = `basic:${config.baseUrl}`;
  const stored = kept(slot(config.storage ?? "memory", name, text), name, text, config.remember);

  function headersOf(value: string | undefined): RequestValues {
    return value === undefined ? NOTHING : { Authorization: value };
  }

  return {
    method: {
      kind: "password",
      identifier: "username",
      remember: config.remember !== undefined,
      ...(config.forgot === undefined ? {} : { forgot: config.forgot }),
    },
    login: async (input) => {
      const { identifier, password } = passwordInput(input);
      if (identifier.includes(":")) {
        throw new AdminError("validation", "A user name must not contain a colon", {
          delivery: "notSent",
        });
      }
      const candidate = `Basic ${base64(`${checked(identifier)}:${checked(password)}`)}`;
      const user = await http.user(source, headersOf(candidate));
      if (user === undefined) throw rejected();
      await stored.write(candidate, input.kind === "password" && input.remember === true);
    },
    logout: () => stored.clear(),
    currentUser: async () => {
      const header = await stored.read();
      if (header === undefined) return undefined;
      const user = await http.user(source, headersOf(header));
      if (user === undefined) await stored.clear();
      return user;
    },
    headers: async () => headersOf(await stored.read()),
    query: () => Promise.resolve(NOTHING),
    refresh: (error) => forgetOn(error, stored),
  };
}

export function createApiKeyAuth(config: ApiKeyAuthConfig): AuthMechanism {
  const http = createHttp(config.baseUrl, config.fetch);
  const source = userSource(config.me);
  const location = config.in ?? "header";
  const name = `key:${config.baseUrl}`;
  const stored = kept(slot(config.storage ?? "session", name, text), name, text, config.remember);

  function headersOf(key: string | undefined): RequestValues {
    return key === undefined || location !== "header"
      ? NOTHING
      : { [config.name]: `${config.prefix ?? ""}${key}` };
  }

  function queryOf(key: string | undefined): RequestValues {
    return key === undefined || location !== "query" ? NOTHING : { [config.name]: key };
  }

  function verify(key: string) {
    const query = new URLSearchParams(queryOf(key)).toString();
    const url =
      query === "" ? source.url : `${source.url}${source.url.includes("?") ? "&" : "?"}${query}`;
    return http.user({ ...source, url }, headersOf(key));
  }

  return {
    method: config.remember === undefined ? { kind: "apiKey" } : { kind: "apiKey", remember: true },
    login: async (input) => {
      if (input.kind !== "apiKey") throw unsupportedInput(input);
      const key = checked(input.key.trim());
      const user = await verify(key);
      if (user === undefined) throw rejected();
      await stored.write(key, input.remember === true);
    },
    logout: () => stored.clear(),
    currentUser: async () => {
      const key = await stored.read();
      if (key === undefined) return undefined;
      const user = await verify(key);
      if (user === undefined) await stored.clear();
      return user;
    },
    headers: async () => headersOf(await stored.read()),
    query: async () => queryOf(await stored.read()),
    refresh: (error) => forgetOn(error, stored),
  };
}
