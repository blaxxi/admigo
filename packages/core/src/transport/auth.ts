import { AdminError } from "../errors.js";
import { hasForbiddenValueCharacter, isByteString, isHeaderName } from "./header.js";

export type StaticAuth =
  | { readonly kind: "basic"; readonly user: string; readonly password: string }
  | {
      readonly kind: "apiKey";
      readonly name: string;
      readonly value: string;
      readonly in?: "header" | "query";
    };

type ApiKeyAuth = Extract<StaticAuth, { kind: "apiKey" }>;

interface AuthRequestParts {
  readonly headers: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string>>;
}

const USER_PASSWORD_SEPARATOR = ":";
const NO_AUTH: AuthRequestParts = { headers: {}, query: {} };

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

function basicParts(user: string, password: string): AuthRequestParts {
  if (user.includes(USER_PASSWORD_SEPARATOR)) {
    throw new AdminError("server", "Basic auth user must not contain a colon");
  }
  if (hasForbiddenValueCharacter(user) || hasForbiddenValueCharacter(password)) {
    throw new AdminError("server", "Invalid Authorization header: CR, LF or NUL in credentials");
  }
  const credentials = toBase64(`${user}${USER_PASSWORD_SEPARATOR}${password}`);
  return { headers: { Authorization: `Basic ${credentials}` }, query: {} };
}

function headerValueProblem(value: string): string | undefined {
  if (hasForbiddenValueCharacter(value)) return "CR, LF or NUL";
  if (!isByteString(value)) return "characters above U+00FF";
  return undefined;
}

function headerApiKeyParts(name: string, value: string): AuthRequestParts {
  const label = JSON.stringify(name);
  if (!isHeaderName(name)) throw new AdminError("server", `Invalid API key header name: ${label}`);
  const problem = headerValueProblem(value);
  if (problem !== undefined) {
    throw new AdminError("server", `Invalid API key header value for ${label}: ${problem}`);
  }
  return { headers: { [name]: value }, query: {} };
}

function apiKeyParts({ name, value, in: location = "header" }: ApiKeyAuth): AuthRequestParts {
  switch (location) {
    case "header":
      return headerApiKeyParts(name, value);
    case "query":
      if (name === "") throw new AdminError("server", "API key query parameter name is empty");
      return { headers: {}, query: { [name]: value } };
  }
}

export function authRequestParts(auth: StaticAuth | undefined): AuthRequestParts {
  if (auth === undefined) return NO_AUTH;
  switch (auth.kind) {
    case "basic":
      return basicParts(auth.user, auth.password);
    case "apiKey":
      return apiKeyParts(auth);
  }
}
