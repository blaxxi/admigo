import { expect, it } from "vitest";
import { defaults, sourceKinds } from "../src/interview/state.js";
import type { Installation, SourceKind } from "../src/interview/state.js";
import { renderApp } from "../src/generation/render.js";
import { laravel } from "../src/sources/recipes/laravel.js";

const UNREPLACED_TOKEN = /ADMIGO_[A-Z_]+/;

async function renderedFor(kind: SourceKind, look?: Installation["defaults"]["look"]) {
  const state = defaults("admin", "http://localhost:8000");
  state.source.kind = kind;
  if (look !== undefined) state.defaults.look = look;
  return renderApp({
    state,
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [],
      operations: [],
    },
    projectRoot: "/nonexistent",
    directory: "/nonexistent/admin",
    adapterOptions: { resources: {} },
  });
}

it.each(sourceKinds)("should_replace_every_template_token_when_the_source_is_%s", async (kind) => {
  const files = await renderedFor(kind);
  const leftovers = Object.entries(files)
    .filter(([, text]) => UNREPLACED_TOKEN.test(text))
    .map(([path, text]) => `${path}: ${UNREPLACED_TOKEN.exec(text)?.[0]}`);
  expect(leftovers).toEqual([]);
});

it("should_describe_the_generate_script_when_the_readme_is_for_openapi", async () => {
  const files = await renderedFor("openapi");
  expect(files["README.md"]).toContain("Run the generate script");
});

it("should_reuse_the_react_root_when_hot_reload_runs_the_entry_again", async () => {
  const main = (await renderedFor("openapi"))["src/app/main.tsx"]!;
  expect(main).toMatch(/import\.meta\.hot\?\.data\.root/);
  expect(main).toMatch(/import\.meta\.hot\.data\.root = root/);
  expect(main.match(/createRoot\(/g)).toHaveLength(1);
  expect(main).not.toMatch(/createRoot\([^)]*\)\.render/);
});

it("should_document_the_dev_proxy_when_the_api_has_a_path", async () => {
  const files = await renderedFor("openapi");
  expect(files["vite.config.ts"]).toContain("API_PROXY_TARGET");
  expect(files[".env.example"]).toContain("# VITE_API_URL=/api");
  expect(files[".env.example"]).toContain("# API_PROXY_TARGET=http://localhost:8000");
});

it("should_turn_the_dev_proxy_on_when_a_cookie_session_api_lives_on_another_origin", async () => {
  const state = defaults("admin", "http://127.0.0.1:18200/admin-api");
  state.auth = "cookie";
  const files = await renderApp({
    state,
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: state.source.baseUrl },
      resources: [],
      operations: [],
    },
    projectRoot: "/nonexistent",
    directory: "/nonexistent/admin",
  });
  expect(files[".env.development"]).toBe(
    "VITE_API_URL=/admin-api\nAPI_PROXY_TARGET=http://127.0.0.1:18200/admin-api\n",
  );
});

it("should_forward_the_recipe_session_routes_when_the_dev_proxy_is_on", async () => {
  const state = defaults("admin", "http://localhost:8080/api");
  state.auth = "cookie";
  state.source.recipe = "laravel";
  const files = await renderApp({
    state,
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: state.source.baseUrl },
      resources: [],
      operations: [],
    },
    projectRoot: "/nonexistent",
    directory: "/nonexistent/admin",
    recipe: laravel,
  });
  expect(files[".env.development"]).toBe(
    "VITE_API_URL=/api\nAPI_PROXY_TARGET=http://localhost:8080/api\nAPI_PROXY_ROUTES=/login,/logout,/sanctum\n",
  );
});

function op(method: "get" | "post" | "delete", path: string) {
  return {
    id: `${method} ${path}`,
    method,
    path,
    label: path,
    tags: [],
    params: [],
    scope: "other" as const,
  };
}

async function authFor(
  auth: "cookie" | "basic" | "bearer" | "api-key",
  operations: ReturnType<typeof op>[],
) {
  const state = defaults("admin", "http://localhost:8000/admin-api");
  state.auth = auth;
  state.source.kind = "openapi";
  const files = await renderApp({
    state,
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: state.source.baseUrl },
      resources: [
        {
          name: "parcels",
          label: "Parcels",
          path: "/parcels",
          idField: "id",
          source: "openapi",
          fields: [],
          operations: { list: true, get: true, create: false, update: false, delete: false },
        },
      ],
      operations,
    },
    projectRoot: "/nonexistent",
    directory: "/nonexistent/admin",
  });
  return files["src/app/auth.ts"]!;
}

it("should_use_the_session_endpoints_the_schema_declares_when_auth_is_a_cookie_session", async () => {
  const auth = await authFor("cookie", [
    op("get", "/session"),
    op("post", "/session"),
    op("get", "/session/csrf"),
  ]);
  expect(auth).toContain('me: "/session"');
  expect(auth).toContain('login: "/session"');
  expect(auth).toContain('url: "/session/csrf"');
  expect(auth).not.toContain('"/me"');
});

it("should_check_basic_credentials_against_a_list_and_keep_them_for_the_tab", async () => {
  const auth = await authFor("basic", []);
  expect(auth).toContain('url: "/parcels"');
  expect(auth).toContain('storage: "session"');
  expect(auth).not.toContain('"/me"');
});

it("should_prefer_a_current_user_endpoint_when_the_schema_has_one", async () => {
  const auth = await authFor("bearer", [op("get", "/auth/me"), op("post", "/auth/login")]);
  expect(auth).toContain('me: "/auth/me"');
  expect(auth).toContain('login: "/auth/login"');
});

it("should_write_a_fixed_format_into_the_app_entry_when_one_is_chosen", async () => {
  const state = defaults("admin", "http://localhost:8000");
  state.defaults.format = {
    locale: "fr-FR",
    date: "dd.MM.yyyy",
    dateTime: "dd.MM.yyyy HH:mm",
    hour12: false,
  };
  const files = await renderApp({
    state,
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [],
      operations: [],
    },
    projectRoot: "/nonexistent",
    directory: "/nonexistent/admin",
  });
  expect(files["src/app/main.tsx"]).toContain("format={{");
  expect(files["src/app/main.tsx"]).toContain('date: "dd.MM.yyyy"');
});

it("should_leave_formats_to_the_browser_by_default", async () => {
  const files = await renderedFor("manual");
  expect(files["src/app/main.tsx"]).not.toContain("format=");
});

it("should_send_no_referrer_from_the_admin_pages", async () => {
  const html = (await renderedFor("openapi"))["index.html"]!;

  expect(html).toContain('<meta name="referrer" content="no-referrer" />');
});

it.each([
  ["switch", "light dark"],
  ["system", "light dark"],
  ["light", "light"],
  ["dark", "dark"],
] as const)(
  "should_tell_the_browser_the_%s_scheme_before_the_bundle_loads",
  async (scheme, content) => {
    const files = await renderedFor("openapi", scheme);

    expect(files["index.html"]).toContain(`<meta name="color-scheme" content="${content}" />`);
  },
);
