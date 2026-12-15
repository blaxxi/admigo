import { readFileSync } from "node:fs";
import { introspectOpenApi } from "@admigo/core/openapi";
import { describe, expect, it } from "vitest";
import { authConfig, proposedAuth } from "../src/generation/auth.js";
import { defaults } from "../src/interview/state.js";
import { laravel } from "../src/sources/recipes/laravel.js";

const BASE = "http://127.0.0.1:8000/admin-api";

function operationsOf(fixture: string) {
  const spec: unknown = JSON.parse(
    readFileSync(new URL(`../../core/test/fixtures/${fixture}`, import.meta.url), "utf8"),
  );
  const config = introspectOpenApi(spec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" });
  return {
    ...config,
    resources: config.resources.map((resource) => ({ ...resource, source: "openapi" as const })),
  };
}

function state(auth: "cookie" | "basic" | "bearer", recipe?: string) {
  const base = defaults("admin", BASE);
  return {
    ...base,
    auth,
    source: { ...base.source, kind: "openapi" as const, ...(recipe && { recipe }) },
  };
}

describe("auth from the spec", () => {
  it("should_derive_session_paths_csrf_and_logout_method_from_session_operations", () => {
    const config = authConfig(
      state("cookie", "laravel"),
      operationsOf("scramble-catalog.openapi.json"),
      "laravel",
      laravel.auth,
    );

    expect(config).toContain('login: "/session"');
    expect(config).toContain('logout: "/session"');
    expect(config).toContain('logoutMethod: "DELETE"');
    expect(config).toContain('me: { url: "/session", path: "data" }');
    expect(config).toContain('fields: { identifier: "login" }');
    expect(config).toContain('url: "/session/csrf"');
    expect(config).not.toContain("sanctum");
  });

  it("should_keep_the_recipe_session_preset_when_the_spec_only_declares_the_current_user", () => {
    const config = authConfig(
      state("cookie", "laravel"),
      operationsOf("lumen-store.openapi.json"),
      "laravel",
      laravel.auth,
    );

    expect(config).toContain('preset: "sanctum"');
    expect(config).toMatch(/me: (?:"\/me"|\{ url: "\/me")/);
    expect(config).not.toContain("login:");
  });

  it("should_send_the_csrf_expiry_status_only_when_the_recipe_declares_one", () => {
    const operations = operationsOf("scramble-catalog.openapi.json");

    const neutral = authConfig(state("cookie"), operations, "generic");
    const declared = authConfig(state("cookie"), operations, "generic", laravel.auth);

    expect(neutral).toContain('cookie: "XSRF-TOKEN", header: "X-XSRF-TOKEN" }');
    expect(neutral).not.toContain("expiredStatus");
    expect(declared).toContain('header: "X-XSRF-TOKEN", expiredStatus: 419 }');
  });

  it("should_probe_a_cheap_list_for_basic_auth_and_keep_it_for_the_session", () => {
    const config = authConfig(
      state("basic"),
      operationsOf("scramble-operations.openapi.json"),
      "laravel",
    );

    expect(config).toContain('storage: "session"');
    expect(config).not.toContain('"/me"');
    expect(config).toMatch(/me: \{ url: "\/[a-z-]+", map: /);
  });

  it.each(["/status", "/auth/check"])(
    "should_check_basic_credentials_on_the_%s_operation_rather_than_a_list",
    (path) => {
      const generated = operationsOf("scramble-operations.openapi.json");
      const read = generated.operations.find((operation) => operation.method === "get")!;
      const config = authConfig(
        state("basic"),
        {
          ...generated,
          operations: [...generated.operations, { ...read, path, params: [], resource: undefined }],
        },
        "laravel",
      );

      expect(config).toContain(`me: { url: "${path}", map: `);
    },
  );

  it("should_sign_in_through_the_backend_redirect_when_it_hands_back_a_token", () => {
    const config = authConfig(
      state("bearer"),
      operationsOf("scramble-namespaces.openapi.json"),
      "laravel",
    );

    expect(config).toContain('kind: "token"');
    expect(config).toContain(
      'redirect: { start: "/auth/social/{provider}", providers: ["google"] }',
    );
    expect(config).toContain('logout: "/auth/logout"');
    expect(config).toContain('me: { url: "/profile/me", path: "data" }');
    expect(config).not.toContain("login:");
    expect(config).not.toContain("refresh:");
  });
});

describe("token sign-out", () => {
  it("should_sign_out_with_delete_when_the_logout_route_only_deletes", () => {
    const base = operationsOf("scramble-catalog.openapi.json");
    const logout = {
      id: "logout",
      method: "delete" as const,
      path: "/auth/logout",
      label: "Logout",
      tags: [],
      params: [],
      scope: "other" as const,
    };

    const config = authConfig(state("bearer"), { ...base, operations: [logout] }, "laravel");

    expect(config).toContain('logout: "/auth/logout", logoutMethod: "DELETE"');
  });
});

describe("proposed sign-in", () => {
  it("should_propose_a_bearer_token_when_the_backend_runs_social_sign_in", () => {
    const spec = operationsOf("scramble-namespaces.openapi.json");

    expect(proposedAuth({}, spec)).toEqual({
      auth: "bearer",
      note: expect.stringContaining("/sign-in/callback?token="),
    });
  });

  it("should_take_the_declared_security_scheme", () => {
    const spec = operationsOf("scramble-catalog.openapi.json");
    const document = {
      components: { securitySchemes: { key: { type: "apiKey", in: "header", name: "X-Key" } } },
    };

    expect(proposedAuth(document, spec).auth).toBe("api-key");
  });

  it("should_propose_a_gateway_when_only_a_session_read_is_declared", () => {
    const spec = operationsOf("lumen.openapi.json");

    expect(proposedAuth({}, spec)).toEqual({
      auth: "gateway",
      note: expect.stringMatching(/no security scheme and no sign-in operation.*GET \/api\/me/),
    });
  });

  it("should_keep_a_cookie_session_for_a_laravel_backend_without_a_sign_in_operation", () => {
    const spec = operationsOf("lumen.openapi.json");

    expect(proposedAuth({}, spec, laravel.auth).auth).toBe("cookie");
  });

  it("should_read_the_gateway_user_from_the_session_endpoint", () => {
    const config = authConfig(
      { ...state("cookie"), auth: "gateway" },
      operationsOf("lumen.openapi.json"),
    );

    expect(config).toBe('{ kind: "gateway", baseUrl, fetch: devFetch, me: "/api/me" }');
  });

  it("should_say_it_guessed_a_cookie_session_when_nothing_is_declared", () => {
    const spec = operationsOf("scramble-operations.openapi.json");

    expect(proposedAuth({}, spec)).toEqual({
      auth: "cookie",
      note: expect.stringContaining("declares no security scheme"),
    });
  });
});
