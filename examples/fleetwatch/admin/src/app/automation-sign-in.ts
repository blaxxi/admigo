import { createAuth } from "@admigo/ui";
import type { AuthMechanism } from "@admigo/ui";

const MISSING =
  "Set VITE_FLEETWATCH_DEV_USERNAME and VITE_FLEETWATCH_DEV_PASSWORD for automated sign-in.";
const REALM = "/realms/fleetwatch";
const TOKEN = "/protocol/openid-connect/token";
const CLIENT = "fleetwatch-cli";
const SCOPE = "openid profile email";

function text(body: unknown, key: string): string {
  const value: unknown = typeof body === "object" && body !== null ? Reflect.get(body, key) : "";
  return typeof value === "string" ? value : "";
}

function grant(body: unknown): URLSearchParams {
  const refresh = text(body, "refresh_token");
  return new URLSearchParams(
    refresh === ""
      ? {
          grant_type: "password",
          client_id: CLIENT,
          scope: SCOPE,
          username: text(body, "username"),
          password: text(body, "password"),
        }
      : { grant_type: "refresh_token", client_id: CLIENT, refresh_token: refresh },
  );
}

const passwordGrant: typeof fetch = (input, init) =>
  init?.method === "POST" && typeof init.body === "string"
    ? fetch(input, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: grant(JSON.parse(init.body)),
      })
    : fetch(input, init);

const automation = createAuth({
  kind: "token",
  baseUrl: REALM,
  login: TOKEN,
  refresh: TOKEN,
  me: "/protocol/openid-connect/userinfo",
  identifier: "username",
  storage: "session",
  fetch: passwordGrant,
});

export async function signInForAutomation(): Promise<AuthMechanism> {
  const username = import.meta.env.VITE_FLEETWATCH_DEV_USERNAME;
  const password = import.meta.env.VITE_FLEETWATCH_DEV_PASSWORD;
  if (username === undefined || password === undefined) throw new Error(MISSING);
  const current = await automation.currentUser().catch(() => undefined);
  if (current === undefined) {
    await automation.login({ kind: "password", identifier: username, password });
  }
  return automation;
}
