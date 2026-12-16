import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it, vi } from "vitest";
import type { Admin } from "@admigo/core";
import { loadSource } from "../src/sources/load.js";
import type { AuthMechanism } from "@admigo/ui";
import { ESLint } from "eslint";
import { createJiti } from "jiti";
import ts from "typescript";
import { defaults } from "../src/interview/state.js";
import { renderApp } from "../src/generation/render.js";
import { appFiles } from "../src/generation/runtime.js";
import { extendOrval } from "../src/generation/orval.js";
import { laravel } from "../src/sources/recipes/laravel.js";
import cli from "../package.json" with { type: "json" };

const dirs: string[] = [];
const DEV_MARKER = "x-admigo-dev";
const apiBases = [
  { apiUrl: "/api", baseUrl: "https://admin.example.test/api" },
  { apiUrl: "http://localhost:9000/backend/api", baseUrl: "http://localhost:9000/backend/api" },
] as const;
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
it("should_render_a_strict_standalone_app_when_metadata_and_overrides_are_separate", async () => {
  const files = await renderApp({
    state: defaults("admin", "http://localhost:8000"),
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [],
      operations: [],
    },
    projectRoot: "/nonexistent",
    directory: "/nonexistent/admin",
  });
  const snapshot = JSON.stringify(files, null, 2).replaceAll(`"${cli.version}\\"`, `"<version>\\"`);
  await expect(`${snapshot}\n`).toMatchFileSnapshot("./fixtures/app.json");
});
it("should_register_the_mock_worker_under_the_app_base_when_served_from_a_sub_path", async () => {
  const state = defaults("admin", "http://localhost:8000");
  const files = await appFiles({ ...state, source: { ...state.source, kind: "openapi" } });

  expect(files["src/app/mocks.ts"]).toContain(
    "serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` }",
  );
});
it("should_preserve_other_generators_when_extending_an_orval_config", async () => {
  const dir = await mkdtemp(join(tmpdir(), "admigo-orval-"));
  dirs.push(dir);
  const path = join(dir, "orval.config.ts");
  await writeFile(
    path,
    'import { defineConfig } from "orval";\nexport default defineConfig({ existing: { input: "./old.json", output: "./old.ts" } });\n',
  );
  await extendOrval(dir);
  const text = await readFile(path, "utf8");
  expect(text).toContain("existing");
  expect(text).toContain("admigoTypes");
  expect(text).toContain("admigoZod");
  await extendOrval(dir);
  expect(await readFile(path, "utf8")).toBe(text);
});

it("should_lint_independently_when_the_parent_eslint_config_is_not_portable", async () => {
  const dir = await mkdtemp(join(import.meta.dirname, "../.generated-lint-"));
  dirs.push(dir);
  const directory = join(dir, "admin");
  await mkdir(directory);
  await writeFile(join(dir, "eslint.config.js"), 'throw new Error("Parent-only plugin");\n');
  const files = await renderApp({
    state: defaults("admin", "http://localhost:8000"),
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [],
      operations: [],
    },
    projectRoot: dir,
    directory,
  });
  await writeFile(join(directory, "eslint.config.js"), files["eslint.config.js"]!);
  const eslint = new ESLint({ cwd: directory });
  const results = await eslint.lintText(files["src/app/admin.ts"]!, {
    filePath: "src/app/admin.ts",
  });
  expect(results.flatMap((result) => result.messages)).toEqual([]);
});

it("should_sort_dependency_sections_when_rendering_an_openapi_app", async () => {
  const state = defaults("admin", "http://localhost:8000");
  state.source.kind = "openapi";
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
  const pkg = JSON.parse(files["package.json"]!);
  for (const dependencies of [pkg.dependencies, pkg.devDependencies]) {
    const keys = Object.keys(dependencies);
    expect(keys).toEqual([...keys].sort());
  }
});

it("should_preserve_postgrest_resource_settings_when_rendering_adapter_options", async () => {
  const dir = await mkdtemp(join(tmpdir(), "admigo-postgrest-"));
  dirs.push(dir);
  const state = defaults("admin", "http://localhost:3000");
  state.source.kind = "postgrest";
  const options = {
    state,
    generated: {
      version: 1 as const,
      dataSource: { kind: "rest" as const, baseUrl: "http://localhost:3000" },
      resources: [],
      operations: [],
    },
    projectRoot: dir,
    directory: dir,
    adapterOptions: {
      resources: {
        products: {
          primaryKey: ["tenant_id", "sku"],
          foreignKeys: [
            { columns: ["category_id"], resource: "categories", referencedColumns: ["id"] },
          ],
        },
      },
    },
  };
  const files = await renderApp(options);
  await writeFile(join(dir, "admin.config.ts"), files["src/admin.config.ts"]!);
  await writeFile(join(dir, "admin.generated.ts"), files["src/admin.generated.ts"]!);
  const config = await createJiti(import.meta.url).import<{ restOptions: unknown }>(
    join(dir, "admin.config.ts"),
  );
  expect(config.restOptions).toEqual({
    resources: {
      products: {
        primaryKey: ["tenant_id", "sku"],
        foreignKeys: [
          { columns: ["category_id"], resource: "categories", referencedColumns: ["id"] },
        ],
      },
    },
  });
});

it("should_write_a_typed_compact_config_when_initializing_orval", async () => {
  const dir = await mkdtemp(join(tmpdir(), "admigo-orval-new-"));
  dirs.push(dir);
  await extendOrval(dir);
  const text = await readFile(join(dir, "orval.config.ts"), "utf8");
  expect(text).toMatch(/import\s*\{\s*defineConfig\s*\}\s*from\s*["']orval["']/);
  expect(text).toMatch(/export default defineConfig\(/);
  expect(text).not.toMatch(/\n\s*\n/);
});

it("should_keep_the_lumen_admin_wiring_when_rendering_the_app_template", async () => {
  const template = await readFile(
    new URL("../templates/src/app/admin.ts", import.meta.url),
    "utf8",
  );
  const example = await readFile(
    new URL("../../../examples/lumen-store/admin/src/app/admin.ts", import.meta.url),
    "utf8",
  );
  function wiring(text: string) {
    const source = ts.createSourceFile("admin.ts", text, ts.ScriptTarget.Latest, true);
    const declaration = source.statements
      .filter(ts.isVariableStatement)
      .flatMap((statement) => statement.declarationList.declarations)
      .find((node) => node.name.getText(source) === "admin");
    if (!declaration?.initializer) throw new Error("Missing admin construction");
    return ts.createPrinter().printNode(ts.EmitHint.Expression, declaration.initializer, source);
  }
  expect(wiring(template)).toBe(wiring(example));
});

it.each(["manual", "postgrest", "graphql"] as const)(
  "should_typecheck_the_rendered_app_when_the_source_is_%s",
  async (kind) => {
    const dir = await mkdtemp(join(import.meta.dirname, "../.generated-types-"));
    dirs.push(dir);
    const state = defaults("admin", "http://localhost:8000");
    state.source.kind = kind;
    const graphql =
      kind === "graphql"
        ? (await import("@admigo/core/graphql")).introspectGraphql(
            await readFile(
              new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
              "utf8",
            ),
            { endpoint: state.source.baseUrl },
          )
        : undefined;
    const files = await renderApp({
      state,
      generated: {
        version: 1,
        dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
        resources: [],
        operations: [],
      },
      projectRoot: dir,
      directory: dir,
      adapterOptions: graphql
        ? { metadata: graphql.metadata, issues: graphql.issues }
        : { resources: { products: { primaryKey: ["sku"] } } },
    });
    for (const [path, text] of Object.entries(files)) {
      const file = join(dir, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    const configPath = join(dir, "tsconfig.json");
    const config = ts.readConfigFile(configPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dir, undefined, configPath);
    const program = ts.createProgram(parsed.fileNames, parsed.options);
    const messages = ts
      .getPreEmitDiagnostics(program)
      .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    expect(messages).toEqual([]);
  },
);

it("should_copy_only_portable_options_when_prettier_uses_local_plugins", async () => {
  const root = await mkdtemp(join(tmpdir(), "admigo-formatting-"));
  dirs.push(root);
  await writeFile(join(root, "package.json"), "{}");
  await mkdir(join(root, "formatting"));
  await writeFile(join(root, "formatting/plugin.mjs"), "export default {};\n");
  await writeFile(
    join(root, ".prettierrc.json"),
    JSON.stringify({ tabWidth: 4, plugins: ["./formatting/plugin.mjs"] }),
  );
  const files = await renderApp({
    state: defaults("admin", "http://localhost:8000"),
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [],
      operations: [],
    },
    projectRoot: root,
    directory: join(root, "admin"),
  });
  expect(files[".prettierrc.json"]).not.toContain(root);
  expect(JSON.parse(files[".prettierrc.json"]!)).toEqual(expect.objectContaining({ tabWidth: 4 }));
  expect(JSON.parse(files[".prettierrc.json"]!)).not.toHaveProperty("plugins");
});

it("should_preserve_literal_dollar_text_when_rendering_interview_answers", async () => {
  const { readTemplate } = await import("../src/generation/runtime.js");
  const value = JSON.stringify({ audience: "Billing $$ and $& support" });
  const text = await readTemplate("src/admin.config.ts", { __ADMIGO_INSTALLATION__: value });
  expect(text).toContain(value);
});

it("should_import_the_ui_package_natively_when_node_loads_a_generated_app", async () => {
  await expect(
    promisify(execFile)(
      process.execPath,
      ["--input-type=module", "--eval", 'await import("@admigo/ui");'],
      { cwd: import.meta.dirname },
    ),
  ).resolves.toBeDefined();
});

let checked: ts.Program | undefined;

it.each(
  (
    [
      ["cookie", undefined, "password", "email"],
      ["cookie", "laravel", "password", "email"],
      ["bearer", undefined, "password", "email"],
      ["basic", undefined, "password", "username"],
      ["api-key", undefined, "apiKey", undefined],
      ["oidc", undefined, "redirect", undefined],
      ["gateway", undefined, "external", undefined],
      ["custom", undefined, "external", undefined],
    ] as const
  ).flatMap(([kind, recipe, method, identifier]) =>
    apiBases.map((base) => ({ kind, recipe, method, identifier, ...base })),
  ),
)(
  "should_generate_a_typed_sign_in_mechanism: $kind, recipe $recipe, API URL $apiUrl",
  async ({ kind, recipe, method, identifier, apiUrl, baseUrl }) => {
    const dir = await mkdtemp(join(import.meta.dirname, "../.generated-auth-"));
    dirs.push(dir);
    const state = defaults("admin", "http://localhost:8000/api");
    state.auth = kind;
    state.source.recipe = recipe;
    const files = await renderApp({
      state,
      generated: {
        version: 1,
        dataSource: { kind: "rest", baseUrl: state.source.baseUrl },
        resources: [],
        operations: [],
      },
      projectRoot: dir,
      directory: dir,
      ...(recipe && { recipe: laravel }),
    });
    for (const [path, text] of Object.entries(files)) {
      const file = join(dir, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    const configPath = join(dir, "tsconfig.json");
    const config = ts.readConfigFile(configPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dir, undefined, configPath);
    const program = ts.createProgram(parsed.fileNames, parsed.options, undefined, checked);
    checked = program;
    expect(
      ts
        .getPreEmitDiagnostics(program)
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")),
    ).toEqual([]);
    const text = files["src/app/auth.ts"]!;
    const eslint = new ESLint({
      cwd: dir,
      overrideConfig: {
        languageOptions: {
          parserOptions: { tsconfigRootDir: dir, projectService: false, programs: [program] },
        },
      },
    });
    expect(
      (await eslint.lintText(text, { filePath: join(dir, "src/app/auth.ts") })).flatMap(
        (result) => result.messages,
      ),
    ).toEqual([]);
    expect(text).not.toMatch(/(?:password|access_token|refresh_token|clientSecret|value)\s*:/);
    expect(files["src/app/main.tsx"]).toContain("auth={auth}");
    await writeFile(
      join(dir, "src/app/auth.ts"),
      text.replaceAll("import.meta.env.VITE_API_URL", JSON.stringify(apiUrl)),
    );
    const devRequest = join(dir, "src/app/dev-request.ts");
    await writeFile(
      devRequest,
      (await readFile(devRequest, "utf8"))
        .replaceAll("import.meta.env.DEV", "true")
        .replaceAll("import.meta.env.VITE_API_URL", JSON.stringify(apiUrl)),
    );
    const requests: Request[] = [];
    vi.stubGlobal("document", Object.assign(new EventTarget(), { cookie: "" }));
    vi.stubGlobal("location", new URL("https://admin.example.test/admin/"));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(
        new Request(input instanceof Request ? input : new URL(input, location.href), init),
      );
      return Response.json({
        id: 1,
        name: "Operator",
        access_token: "runtime-token",
        refresh_token: "runtime-refresh",
      });
    });
    const { auth } = await createJiti(import.meta.url, { moduleCache: false }).import<{
      auth: AuthMechanism;
    }>(join(dir, "src/app/auth.ts"));
    expect(auth.method.kind).toBe(method);
    if (auth.method.kind === "password") expect(auth.method.identifier).toBe(identifier);
    if (kind === "custom") {
      await expect(auth.login({ kind: "apiKey", key: "runtime-key" })).rejects.toThrow(
        /src\/app\/auth.ts/,
      );
      return;
    }
    if (kind === "gateway") {
      expect(auth.credentials).toBe("include");
      expect(await auth.currentUser()).toEqual({ id: 1, name: "Operator" });
      expect(requests[0]?.url).toBe(`${baseUrl}/me`);
      expect(requests[0]?.headers.get(DEV_MARKER)).toBe(apiUrl.startsWith("/") ? "1" : null);
      return;
    }
    if (kind === "cookie") {
      expect(auth.credentials).toBe("include");
      await auth.currentUser();
      expect(requests[0]?.headers.get(DEV_MARKER)).toBe(apiUrl.startsWith("/") ? "1" : null);
      requests.length = 0;
      await auth.currentUser();
      expect(requests[0]?.url).toBe(
        recipe === "laravel" ? `${new URL(baseUrl).origin}/api/user` : `${baseUrl}/me`,
      );
      await auth.login({
        kind: "password",
        identifier: "operator@example.test",
        password: "runtime-password",
      });
      expect(requests.some((request) => request.url.endsWith("/sanctum/csrf-cookie"))).toBe(
        recipe === "laravel",
      );
    } else if (kind === "bearer" || kind === "basic") {
      await auth.login({ kind: "password", identifier: "operator", password: "runtime-password" });
      expect((await auth.headers()).Authorization).toMatch(
        kind === "bearer" ? /^Bearer runtime-token$/ : /^Basic /,
      );
      expect(requests[0]?.url).toBe(`${baseUrl}/${kind === "bearer" ? "login" : "me"}`);
    } else if (kind === "api-key") {
      await auth.login({ kind: "apiKey", key: "runtime-key" });
      expect(await auth.headers()).toEqual({ "X-API-Key": "runtime-key" });
      expect(requests[0]?.url).toBe(`${baseUrl}/me`);
    } else {
      expect(auth.completeLogin).toBeTypeOf("function");
      expect(await auth.currentUser()).toBeUndefined();
      vi.stubGlobal("sessionStorage", {
        getItem: (key: string) =>
          key === "admigo:auth:oidc:https://identity.example.com:admin"
            ? JSON.stringify({
                access: "runtime-token",
                claims: { sub: "operator", name: "Operator" },
              })
            : null,
      });
      const { auth: restored } = await createJiti(import.meta.url, { moduleCache: false }).import<{
        auth: AuthMechanism;
      }>(join(dir, "src/app/auth.ts"));
      expect(await restored.currentUser()).toEqual({ id: "operator", name: "Operator" });
      expect(requests).toEqual([]);
    }
    expect(await auth.query()).toEqual({});
  },
);

it.each(
  (
    [
      ["openapi", "lumen-store.openapi.json", "products", "/products/1"],
      ["postgrest", "teamflow.postgrest.json", "tasks", "/tasks"],
      ["graphql", "fleetwatch.graphql", "regions", ""],
    ] as const
  ).flatMap(([kind, fixture, name, path]) =>
    [{ apiUrl: undefined, baseUrl: "http://localhost:8000" }, ...apiBases].map((base) => ({
      kind,
      fixture,
      name,
      path,
      ...base,
    })),
  ),
)(
  "should_send_query_credentials_from_the_generated_app: $kind, API URL $apiUrl",
  async ({ kind, fixture, name, path, apiUrl, baseUrl }) => {
    const dir = await mkdtemp(join(import.meta.dirname, "../.generated-query-"));
    dirs.push(dir);
    const state = defaults("admin", "http://localhost:8000");
    state.source.kind = kind;
    state.auth = "api-key";
    const result = await loadSource(
      {
        ...state.source,
        input: fileURLToPath(new URL(`../../core/test/fixtures/${fixture}`, import.meta.url)),
      },
      { root: "." },
    );
    const files = await renderApp({ state, ...result, projectRoot: dir, directory: dir });
    for (const [path, text] of Object.entries(files)) {
      const file = join(dir, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(
        file,
        text
          .replaceAll("import.meta.env.VITE_API_URL", JSON.stringify(apiUrl) ?? "undefined")
          .replaceAll("import.meta.env.DEV", "false")
          .replace('in: "header"', 'in: "query"'),
      );
    }
    const requests: URL[] = [];
    vi.stubGlobal("location", new URL("https://admin.example.test/admin/"));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      requests.push(url);
      return Response.json(
        url.pathname.endsWith("/me")
          ? { id: "operator", name: "Operator" }
          : kind === "graphql"
            ? { data: { r0: { id: "r1", name: "Lisbon", kind: "REGION", parentId: null } } }
            : kind === "openapi"
              ? { data: { id: 1 } }
              : [{ id: 1 }],
      );
    });
    const jiti = createJiti(import.meta.url, { moduleCache: true, fsCache: false });
    const { auth } = await jiti.import<{ auth: AuthMechanism }>(join(dir, "src/app/auth.ts"));
    const { admin } = await jiti.import<{ admin: Admin }>(join(dir, "src/app/admin.ts"));
    await auth.login({ kind: "apiKey", key: "runtime-key" });
    await admin.resource(name).get(kind === "graphql" ? "r1" : 1);
    expect(requests.map((url) => url.origin + url.pathname)).toEqual([
      `${baseUrl}/me`,
      new URL(`${baseUrl}${path}`).href,
    ]);
    expect(requests[1]?.searchParams.get("X-API-Key")).toBe("runtime-key");
  },
);
