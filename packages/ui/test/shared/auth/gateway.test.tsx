import { describe, expect, it } from "vitest";
import { createAuth } from "../../../src/shared/auth";
import type { GatewayAuthConfig } from "../../../src/shared/auth";
import { answer, AUTH_BASE_URL, recorder, rejection } from "../../msw/auth";
import type { Recorder } from "../../msw/auth";

const ME = "/admin/session";
const EMAIL = "ops@example.test";
const SIGN_OUT = "https://gateway.example.test/logout";
const UNAUTHORIZED = 401;

function gatewayAuth(network: Recorder, overrides: Partial<GatewayAuthConfig> = {}) {
  return createAuth({
    kind: "gateway",
    baseUrl: AUTH_BASE_URL,
    me: ME,
    fetch: network.fetch,
    ...overrides,
  });
}

describe("gateway sign-in", () => {
  it("should_read_the_user_from_the_me_endpoint_with_the_gateway_cookies", async () => {
    const network = recorder([answer.json(ME, { email: EMAIL })]);
    const auth = gatewayAuth(network);

    const user = await auth.currentUser();

    expect(user).toEqual({ name: EMAIL, email: EMAIL });
    expect(auth.credentials).toBe("include");
    expect(network.paths()).toEqual([`GET ${ME}`]);
  });

  it("should_report_no_user_when_the_gateway_session_is_gone", async () => {
    const auth = gatewayAuth(recorder([answer.status(ME, UNAUTHORIZED)]));

    expect(await auth.currentUser()).toBeUndefined();
  });

  it("should_describe_a_sign_in_that_lives_outside_the_app", () => {
    const auth = gatewayAuth(recorder([]), {
      signOutUrl: SIGN_OUT,
      label: "Signed in via the company gateway",
      ended: { title: "Your gateway session ended", description: "Reload to sign in again." },
    });

    expect(auth.method).toEqual({
      kind: "external",
      signOutUrl: SIGN_OUT,
      label: "Signed in via the company gateway",
      ended: { title: "Your gateway session ended", description: "Reload to sign in again." },
    });
  });

  it("should_send_no_credentials_of_its_own_and_refuse_in_app_sign_in", async () => {
    const network = recorder([]);
    const auth = gatewayAuth(network);

    expect(await auth.headers()).toEqual({});
    expect(await auth.query()).toEqual({});
    await auth.logout();
    const error = await rejection(auth.login({ kind: "apiKey", key: "x" }));

    expect(error.kind).toBe("unsupported");
    expect(network.requests).toEqual([]);
  });
});
