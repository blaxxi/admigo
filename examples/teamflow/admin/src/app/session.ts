import { createAuth } from "@admigo/ui";
import type { AuthUser } from "@admigo/ui";

export const AUTH_PATH = "/auth";

interface GoTrueUser {
  readonly id: string;
  readonly email: string;
  readonly user_metadata?: { readonly name?: unknown };
}

function isGoTrueUser(value: unknown): value is GoTrueUser {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "email" in value &&
    typeof value.email === "string"
  );
}

function teamflowUser(raw: unknown): AuthUser {
  if (!isGoTrueUser(raw)) throw new Error("GET /user answered an unexpected body.");
  const name = raw.user_metadata?.name;
  return { id: raw.id, email: raw.email, name: typeof name === "string" ? name : raw.email };
}

export const auth = createAuth({
  kind: "token",
  baseUrl: AUTH_PATH,
  login: "/token?grant_type=password",
  refresh: "/token?grant_type=refresh_token",
  logout: "/logout",
  me: { url: "/user", map: teamflowUser },
  storage: "local",
});
