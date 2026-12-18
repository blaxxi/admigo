import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { init, starHint } from "../src/commands/init.js";
import { createApp, input, project, quiet } from "./helpers.js";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { adapterFor, loadApp } from "../src/config/load.js";
import { fileURLToPath } from "node:url";
import type { Prompter } from "../src/interview/run.js";

it("should_refuse_overwrite_when_directory_is_nonempty", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "keep.txt"), "keep");
  await expect(init({ cwd, dir: ".", yes: true, install: false }, quiet)).rejects.toThrow(
    "not empty",
  );
  expect(await readFile(join(cwd, "keep.txt"), "utf8")).toBe("keep");
});
it("should_skip_star_hint_when_noninteractive", async () => {
  const logs: string[] = [];
  const cwd = await project();
  await createApp({ cwd }, { log: (text) => logs.push(text) });
  expect(logs).not.toContain(starHint);
});
it("should_create_yarn_boundary_when_app_is_standalone", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), JSON.stringify({ packageManager: "yarn@4.18.1" }));
  await writeFile(join(cwd, "yarn.lock"), "__metadata:\n  version: 8\n");
  const { directory } = await createApp({ cwd });
  expect(await readFile(join(directory, "yarn.lock"), "utf8")).toBe("");
});

it("should_decode_arrays_when_recipe_is_fastapi", async () => {
  const { createRestAdapter } = await import("@admigo/core/openapi");
  const { createQuery } = await import("@admigo/core");
  const cwd = await project();
  await writeFile(
    join(cwd, "main.py"),
    'class Product(BaseModel):\n    id: int\n    name: str\n\n@app.get("/products", response_model=list[Product])\ndef products():\n    pass\n',
  );
  const { directory } = await init(
    { cwd, source: "code", recipe: "fastapi", input: cwd, yes: true, install: false },
    quiet,
  );
  const app = await loadApp(directory);
  const records = [{ id: 1, name: "Product" }];
  const adapter = createRestAdapter(app.resolved, {
    ...(app.restOptions as RestAdapterOptions),
    fetch: async () => new Response(JSON.stringify(records)),
  });
  expect((await adapter.list(app.resolved.resources[0]!, createQuery())).items).toEqual(records);
});

it.each([
  ["package.json", '{"dependencies":{"express":"5"}}', "Express"],
  ["package.json", '{"dependencies":{"@nestjs/core":"11"}}', "NestJS"],
  ["Gemfile", "gem 'rails'", "Rails"],
  ["go.mod", "module example.test", "Go"],
  ["requirements.txt", "django", "Django"],
])("should_fall_back_when_%s_has_no_recipe_%s", async (file, content, framework) => {
  const cwd = await project();
  await writeFile(join(cwd, file), content);
  const logs: string[] = [];
  const { state } = await createApp({ cwd }, { log: (text) => logs.push(text) });
  expect(state.source.kind).toBe("manual");
  expect(logs.join("\n")).toContain(`No static recipe for ${framework}`);
  expect(logs.join("\n")).toContain("probe");
  expect(logs.join("\n")).toContain("admin API recipes");
});

it("should_point_to_the_admin_api_recipes_when_a_laravel_app_has_no_api_routes", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "composer.json"), '{"require":{"laravel/framework":"^12.0"}}');
  await writeFile(join(cwd, "artisan"), "");
  await mkdir(join(cwd, "routes"), { recursive: true });
  await writeFile(
    join(cwd, "routes/web.php"),
    "<?php\nRoute::get('/admin/orders', [OrderController::class, 'index']);\n",
  );
  const logs: string[] = [];

  await createApp({ cwd }, { log: (text) => logs.push(text) });

  expect(logs.join("\n")).toContain("No JSON API was found");
  expect(logs.join("\n")).toContain("admin API recipes");
});

it("should_emit_only_warning_text_when_source_has_warnings", async () => {
  const cwd = await project();
  const calls: unknown[][] = [];
  await createApp({ cwd }, { log: (...args) => calls.push(args) });
  expect(calls.every((args) => args.length === 1)).toBe(true);
});
it("should_restore_project_when_install_fails", async () => {
  const cwd = await project();
  const before = '{"workspaces":["packages/*"]}\n';
  await writeFile(join(cwd, "package.json"), before);
  await writeFile(join(cwd, "package-lock.json"), "original lock");
  const logs: string[] = [];
  await expect(
    init(
      { cwd, yes: true, registerWorkspace: true },
      {
        log: (text) => logs.push(text),
        execute: async () => {
          await writeFile(join(cwd, "package-lock.json"), "partial lock");
          throw new Error("install failed");
        },
      },
    ),
  ).rejects.toThrow("install failed");
  expect(await readFile(join(cwd, "package.json"), "utf8")).toBe(before);
  expect(await readFile(join(cwd, "package-lock.json"), "utf8")).toBe("original lock");
  const { exists } = await import("../src/project/detect.js");
  expect(await exists(join(cwd, "apps/admin"))).toBe(false);
  expect(logs.join("\n")).toContain("Rolled back");
});
it("should_show_manager_commands_when_install_is_skipped", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), '{"packageManager":"pnpm@12.18.0"}');
  const logs: string[] = [];
  await init(
    { cwd, source: "openapi", input, yes: true, install: false },
    { log: (text) => logs.push(text) },
  );
  expect(logs.join("\n")).toContain("pnpm run generate");
  expect(logs.join("\n")).toContain("pnpm exec msw init public --save");
});
it("should_find_spec_when_backend_uses_common_docs_directory", async () => {
  const { mkdir } = await import("node:fs/promises");
  const cwd = await project();
  await mkdir(join(cwd, "docs"));
  await writeFile(join(cwd, "docs/openapi.json"), '{"openapi":"3.0.0","paths":{}}');
  const { state } = await createApp({ cwd });
  expect(state.source.kind).toBe("openapi");
  expect(state.source.input).toBe("docs/openapi.json");
});
it("should_snapshot_external_input_when_path_is_outside_project", async () => {
  const cwd = await project();
  const { directory, state } = await init(
    { cwd, source: "openapi", input, yes: true, install: false },
    quiet,
  );
  expect(state.source.input).toBe("admin/openapi.json");
  expect(await readFile(join(directory, "src/admin.generated.ts"), "utf8")).not.toContain(
    "file://",
  );
  expect(await readFile(join(directory, "src/admin.config.ts"), "utf8")).not.toContain("../");
});

it("should_keep_introspected_postgrest_keys_when_app_is_initialized", async () => {
  const cwd = await project();
  const input = fileURLToPath(
    new URL("../../core/test/fixtures/teamflow.postgrest.json", import.meta.url),
  );
  const { directory } = await init(
    { cwd, source: "postgrest", input, yes: true, install: false },
    quiet,
  );
  const app = await loadApp(directory);
  expect(app.restOptions).not.toHaveProperty("mapping");
  expect((app.restOptions as PostgrestAdapterOptions).resources?.tasks).toHaveProperty(
    "primaryKey",
    ["id"],
  );
  expect((app.restOptions as PostgrestAdapterOptions).resources?.tasks).toHaveProperty(
    "foreignKeys",
  );
});

it("should_defer_install_when_workspace_edit_is_not_confirmed", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), '{"workspaces":["packages/*"]}');
  let installs = 0;
  const { directory } = await init(
    { cwd, yes: true },
    {
      ...quiet,
      execute: async () => {
        installs++;
        return { stdout: "", stderr: "", exitCode: 0 };
      },
    },
  );
  expect(installs).toBe(0);
  expect(await readFile(join(directory, "package.json"), "utf8")).toContain("admigo-admin");
});

it("should_initialize_and_refresh_a_working_graphql_adapter_from_a_schema", async () => {
  const { createGraphqlAdapter } = await import("@admigo/core/graphql");
  const cwd = await project();
  const input = fileURLToPath(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
  );
  const logs: string[] = [];
  const { directory, state } = await init(
    {
      cwd,
      source: "graphql",
      input,
      baseUrl: "http://localhost:8000/graphql",
      yes: true,
      install: false,
    },
    { log: (text) => logs.push(text) },
  );
  expect(logs.some((text) => text.includes("explicit resource or aggregate"))).toBe(true);
  const app = await loadApp(directory);
  expect(app.restOptions).toHaveProperty("metadata.resources.regions.list", "regions");
  const region = app.resolved.resources.find((resource) => resource.name === "regions")!;
  const requests: { query: string; variables: unknown }[] = [];
  const adapter = createGraphqlAdapter(app.resolved, {
    ...(app.restOptions as import("@admigo/core/graphql").GraphqlAdapterOptions),
    fetch: async (_url, init) => {
      requests.push(JSON.parse(String(init?.body)));
      return Response.json({
        data: {
          r0: {
            edges: [
              { node: { id: "r1", name: "Lisbon", kind: "REGION", parentId: null }, cursor: "1" },
            ],
            totalCount: 1,
            pageInfo: { hasNextPage: false, endCursor: "1" },
          },
        },
      });
    },
  });
  expect(
    (await adapter.list(region, { filters: [], sort: [], page: { kind: "cursor", first: 10 } }))
      .items,
  ).toEqual([{ id: "r1", name: "Lisbon", kind: "REGION", parentId: null }]);
  expect(requests[0]?.query).toContain("regions");
  const readOnly = await adapterFor(app, { allowRead: true });
  await expect(readOnly.get(region, "r1")).rejects.toMatchObject({
    cause: expect.objectContaining({ message: expect.stringMatching(/refused POST/) }),
  });
  const configPath = join(directory, "src/admin.config.ts");
  await writeFile(
    configPath,
    (await readFile(configPath, "utf8")).replace(
      "export const restOptions = {",
      'export const restOptions = { headers: () => ({ "X-Tenant": "operations" }),',
    ),
  );
  await writeFile(
    join(cwd, state.source.input!),
    `${await readFile(input, "utf8")}\nextend type Region { code: String }`,
  );
  await init({ cwd, dir: directory, refresh: true, yes: true, install: false }, quiet);
  const updated = await loadApp(directory);
  expect(updated.restOptions).toHaveProperty(
    "metadata.schema",
    expect.stringContaining("code: String"),
  );
  expect(
    updated.generated.resources
      .find((resource) => resource.name === "regions")
      ?.fields.some((field) => field.name === "code"),
  ).toBe(true);
  expect(await updated.restOptions.headers?.()).toEqual({ "X-Tenant": "operations" });
  await init({ cwd, dir: directory, refresh: true, yes: true, install: false }, quiet);
});

it("should_copy_registry_settings_without_credentials_when_the_project_has_an_npmrc", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, ".npmrc"),
    [
      "@admigo:registry=http://127.0.0.1:4873/",
      "//127.0.0.1:4873/:_authToken=secret-token",
      "registry=https://registry.example.test/",
      "save-exact=true",
      "",
    ].join("\n"),
  );
  const logs: string[] = [];
  const { directory } = await createApp({ cwd }, { log: (text) => logs.push(text) });
  const copied = await readFile(join(directory, ".npmrc"), "utf8");
  expect(copied).toBe(
    "@admigo:registry=http://127.0.0.1:4873/\nregistry=https://registry.example.test/\n",
  );
  expect(logs.join("\n")).toContain("credentials");
});

it("should_copy_scoped_yarn_registries_without_tokens_when_the_project_uses_yarn_berry", async () => {
  const { parse } = await import("yaml");
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), JSON.stringify({ packageManager: "yarn@4.18.1" }));
  await writeFile(join(cwd, "yarn.lock"), "__metadata:\n  version: 8\n");
  await writeFile(
    join(cwd, ".yarnrc.yml"),
    [
      "npmScopes:",
      "  admigo:",
      '    npmRegistryServer: "http://127.0.0.1:4873"',
      "    npmAuthToken: secret-token",
      'npmRegistryServer: "https://registry.example.test"',
      "",
    ].join("\n"),
  );
  const { directory } = await createApp({ cwd });
  const yarnrc = parse(await readFile(join(directory, ".yarnrc.yml"), "utf8"));
  expect(yarnrc.npmScopes).toEqual({ admigo: { npmRegistryServer: "http://127.0.0.1:4873" } });
  expect(yarnrc.npmRegistryServer).toBe("https://registry.example.test");
  expect(yarnrc.packageExtensions).toBeDefined();
});

it("should_not_write_an_npmrc_when_the_project_has_no_registry_settings", async () => {
  const { exists } = await import("../src/project/detect.js");
  const { directory } = await createApp();
  expect(await exists(join(directory, ".npmrc"))).toBe(false);
});

it("should_create_the_app_when_the_target_directory_holds_only_the_schema", async () => {
  const cwd = await project();
  const { mkdir, copyFile } = await import("node:fs/promises");
  await mkdir(join(cwd, "admin"));
  const schema = join(cwd, "admin/admin-api.json");
  await copyFile(input, schema);
  const { directory } = await init(
    { cwd, dir: "admin", source: "openapi", input: schema, yes: true, install: false },
    quiet,
  );
  expect(directory).toBe(join(cwd, "admin"));
  expect(await readFile(schema, "utf8")).toBe(await readFile(input, "utf8"));
  expect((await loadApp(directory)).installation.source.input).toBe("admin/admin-api.json");
});

it("should_keep_the_schema_when_a_new_app_in_its_directory_fails_to_install", async () => {
  const cwd = await project();
  const { mkdir, copyFile, readdir } = await import("node:fs/promises");
  await mkdir(join(cwd, "admin"));
  const schema = join(cwd, "admin/openapi.json");
  await copyFile(input, schema);
  await expect(
    init(
      { cwd, dir: "admin", source: "openapi", input: schema, yes: true },
      {
        ...quiet,
        execute: async () => {
          throw new Error("install failed");
        },
      },
    ),
  ).rejects.toThrow("install failed");
  expect(await readdir(join(cwd, "admin"))).toEqual(["openapi.json"]);
  expect(await readFile(schema, "utf8")).toBe(await readFile(input, "utf8"));
});

it("should_prefer_the_admin_schema_when_several_specs_exist", async () => {
  const cwd = await project();
  const spec = '{"openapi":"3.0.0","paths":{}}';
  await writeFile(join(cwd, "openapi.json"), spec);
  await writeFile(join(cwd, "openapi-admin.json"), spec);
  const logs: string[] = [];
  const { state } = await createApp({ cwd }, { log: (text) => logs.push(text) });
  expect(state.source.input).toBe("openapi-admin.json");
  expect(logs.join("\n")).toContain("openapi.json");
  expect(logs.join("\n")).toContain("--input");
});

it("should_find_the_backend_when_its_folder_has_a_project_specific_name", async () => {
  const { mkdir } = await import("node:fs/promises");
  const { detectProject } = await import("../src/project/detect.js");
  const cwd = await project();
  await mkdir(join(cwd, ".git"));
  await mkdir(join(cwd, "backend-laravel"));
  await mkdir(join(cwd, "mobile"));
  await writeFile(join(cwd, "mobile/package.json"), "{}");
  await writeFile(
    join(cwd, "backend-laravel/composer.json"),
    '{"require":{"laravel/framework":"^12","dedoc/scramble":"^0.12"}}',
  );
  const detected = await detectProject(cwd, null);
  expect(detected.backend).toBe(join(cwd, "backend-laravel"));
  expect(detected.framework).toBe("laravel");
});

it("should_explain_how_to_export_the_schema_when_scramble_serves_it", async () => {
  const { proposedSource } = await import("../src/commands/init.js");
  const { detectProject } = await import("../src/project/detect.js");
  const cwd = await project();
  await writeFile(
    join(cwd, "composer.json"),
    '{"require":{"laravel/framework":"^12","dedoc/scramble":"^0.12"}}',
  );
  const logs: string[] = [];
  const source = await proposedSource(await detectProject(cwd, null), (text) => logs.push(text));
  expect(source.kind).toBe("code");
  expect(logs.join("\n")).toContain("scramble:export");
});

it("should_offer_confirmed_deletes_and_say_so_when_init_runs_with_yes", async () => {
  const logs: string[] = [];
  const { directory } = await createApp(
    { source: "openapi", input },
    { log: (text) => logs.push(text) },
  );
  const policy = await readFile(join(directory, "src/admin.policy.ts"), "utf8");
  expect(policy).not.toContain("delete: false");
  expect(logs).toContain(
    'Deletes: offered with a confirmation (dangerousActions: "confirm" in src/admin.config.ts).',
  );
});

function interactive(
  texts: Readonly<Record<string, string>>,
  options: { defaults?: boolean; seen?: string[] } = {},
): Prompter {
  return {
    text: async (message, value) => {
      options.seen?.push(`${message} [${value}]`);
      return Object.entries(texts).find(([prefix]) => message.startsWith(prefix))?.[1] ?? value;
    },
    select: async (_, choices, initial) => initial ?? choices[0]!.value,
    confirm: async (message) =>
      message.startsWith("Use these defaults?") ? (options.defaults ?? true) : false,
    note: () => {},
  };
}

it("should_install_with_the_edited_values_when_defaults_are_declined", async () => {
  const cwd = await project();
  const { directory, state } = await init(
    { cwd, source: "openapi", input, install: false },
    {
      ...quiet,
      prompt: interactive(
        {
          "Admin location": "back-office",
          "API base URL": "http://127.0.0.1:9000/api",
          Resources: "products, categories",
        },
        { defaults: false },
      ),
    },
  );
  expect(directory).toBe(join(cwd, "back-office"));
  const app = await loadApp(directory);
  expect(app.installation.directory).toBe("back-office");
  expect(app.installation.source.baseUrl).toBe("http://127.0.0.1:9000/api");
  expect(app.generated.dataSource).toHaveProperty("baseUrl", "http://127.0.0.1:9000/api");
  expect(app.resolved.resources.map((resource) => resource.name).sort()).toEqual([
    "categories",
    "products",
  ]);
  expect(state.defaults.resources.sort()).toEqual(["categories", "products"]);
});

afterEach(() => vi.unstubAllGlobals());

const portless = "http://localhost/admin-api";
async function portlessSpec(cwd: string, server = portless) {
  const spec = join(cwd, "openapi.json");
  await writeFile(
    spec,
    JSON.stringify({
      openapi: "3.0.0",
      info: { title: "Store", version: "1" },
      servers: [{ url: server }],
      paths: {
        "/products": {
          get: {
            responses: {
              "200": {
                description: "Products",
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: { type: "object", properties: { id: { type: "integer" } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
  );
  return spec;
}

it.each([portless, "http://127.0.0.1/admin-api"])(
  "should_ask_for_the_local_backend_when_the_consented_portless_server_%s_does_not_answer",
  async (server) => {
    const cwd = await project();
    const seen: string[] = [];
    const logs: string[] = [];
    const request = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", request);
    const suggestion = server.replace("/admin-api", ":8000/admin-api");
    const { directory } = await init(
      {
        cwd,
        dir: "admin",
        source: "openapi",
        input: await portlessSpec(cwd, server),
        install: false,
        allowRead: true,
      },
      {
        log: (text) => logs.push(text),
        prompt: interactive({ "No backend answered": "http://127.0.0.1:8001/admin-api" }, { seen }),
      },
    );
    expect(request).toHaveBeenCalledWith(server, expect.objectContaining({ method: "HEAD" }));
    expect(seen).toContain(`No backend answered at ${server}. Local backend URL [${suggestion}]`);
    expect(await readFile(join(directory, ".env.development"), "utf8")).toContain(
      "API_PROXY_TARGET=http://127.0.0.1:8001/admin-api",
    );
    expect((await loadApp(directory)).installation.source.baseUrl).toBe(
      "http://127.0.0.1:8001/admin-api",
    );
    expect(logs.join("\n")).toContain("API_PROXY_TARGET in .env.development");
  },
);

it("should_keep_the_consented_portless_server_when_it_answers", async () => {
  const cwd = await project();
  const seen: string[] = [];
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  const { directory } = await init(
    {
      cwd,
      dir: "admin",
      source: "openapi",
      input: await portlessSpec(cwd),
      install: false,
      allowRead: true,
    },
    { ...quiet, prompt: interactive({}, { seen }) },
  );
  expect(seen.some((message) => message.startsWith("No backend answered"))).toBe(false);
  expect(await readFile(join(directory, ".env.development"), "utf8")).toContain(
    `API_PROXY_TARGET=${portless}`,
  );
});

it("should_ask_to_confirm_the_portless_server_without_a_request_when_reads_are_not_allowed", async () => {
  const cwd = await project();
  const seen: string[] = [];
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const { directory } = await init(
    { cwd, dir: "admin", source: "openapi", input: await portlessSpec(cwd), install: false },
    {
      ...quiet,
      prompt: interactive({ "Local backend URL": "http://localhost:8001/admin-api" }, { seen }),
    },
  );
  expect(request).not.toHaveBeenCalled();
  expect(seen).toContain(
    `Local backend URL (the schema's server ${portless} names no port) [${portless}]`,
  );
  expect(await readFile(join(directory, ".env.development"), "utf8")).toContain(
    "API_PROXY_TARGET=http://localhost:8001/admin-api",
  );
});

it.each([
  ["http://169.254.169.254/", true],
  ["http://10.0.0.5/", true],
  ["http://169.254.169.254/", false],
  ["http://10.0.0.5/", false],
  ["http://host.docker.internal/api", false],
] as const)(
  "should_send_no_request_when_the_schema_server_is_%s_and_reads_allowed_is_%s",
  async (server, allowRead) => {
    const request = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", request);
    const cwd = await project();
    await init(
      {
        cwd,
        dir: "admin",
        source: "openapi",
        input: await portlessSpec(cwd, server),
        install: false,
        allowRead,
      },
      { ...quiet, prompt: interactive({}) },
    );
    expect(request).not.toHaveBeenCalled();
  },
);

it("should_send_no_request_but_raise_the_question_when_init_runs_with_yes", async () => {
  const cwd = await project();
  const logs: string[] = [];
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await createApp(
    { cwd, dir: "admin", source: "openapi", input: await portlessSpec(cwd), allowRead: true },
    { log: (text) => logs.push(text) },
  );
  expect(request).not.toHaveBeenCalled();
  expect(logs.join("\n")).toContain(
    `Confirm the backend URL: the schema's server ${portless} names no port; pass --base-url`,
  );
  expect(logs.join("\n")).toContain(`API_PROXY_TARGET in .env.development (${portless})`);
});

it("should_not_probe_when_the_server_names_a_port", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await init(
    { cwd: await project(), source: "openapi", input, install: false },
    { ...quiet, prompt: interactive({}) },
  );
  expect(request).not.toHaveBeenCalled();
});

it("should_name_the_api_url_setting_when_the_dev_server_is_not_proxied", async () => {
  const logs: string[] = [];
  await createApp({ baseUrl: "http://localhost:8000" }, { log: (text) => logs.push(text) });
  expect(logs.join("\n")).toContain("VITE_API_URL in .env.local");
});

it("should_keep_every_resource_when_structured_answers_list_none", async () => {
  const { defaults } = await import("../src/interview/state.js");
  const { directory } = await createApp({
    source: "openapi",
    input,
    answers: defaults("admin", "http://localhost:8000"),
  });
  const app = await loadApp(directory);
  expect(app.overrides).not.toHaveProperty("exclude");
  expect(app.resolved.resources.length).toBeGreaterThan(0);
});

const camelPaths = fileURLToPath(
  new URL("../../core/test/fixtures/camel-paging.openapi.json", import.meta.url),
);

it("should_serve_the_api_from_the_admin_origin_when_the_base_url_is_a_path", async () => {
  const logs: string[] = [];
  const { directory } = await createApp(
    { source: "openapi", input, baseUrl: "/api" },
    { log: (text) => logs.push(text) },
  );
  const app = await loadApp(directory);
  const example = await readFile(join(directory, ".env.example"), "utf8");
  expect(app.installation.source.baseUrl).toBe("/api");
  expect(app.generated.dataSource).toHaveProperty("baseUrl", "/api");
  expect(example).toContain("VITE_API_URL=/api\n");
  expect(example).not.toContain("CORS");
  expect(example).not.toContain("API_PROXY_TARGET");
  await expect(readFile(join(directory, ".env.development"), "utf8")).rejects.toThrow();
  expect(logs.join("\n")).toContain("Backend: /api on the admin's own origin");
});

it.each(["api", "//api.test/v1", "/api v1", "ftp://api.test", "/api?token=1"])(
  "should_refuse_a_base_url_that_is_neither_a_url_nor_a_path_%s",
  async (baseUrl) => {
    await expect(createApp({ source: "openapi", input, baseUrl })).rejects.toThrow(
      /valid HTTP or HTTPS backend URL|Only HTTP and HTTPS/,
    );
  },
);

it("should_warn_when_every_api_path_already_starts_with_the_path_base_url", async () => {
  const logs: string[] = [];
  await createApp(
    { source: "openapi", input: camelPaths, baseUrl: "/v1" },
    { log: (text) => logs.push(text) },
  );
  expect(logs.join("\n")).toContain(
    "Every API path already starts with /v1, so requests go to /v1/v1/",
  );
});

it("should_write_files_the_project_prettier_accepts", async () => {
  const { check, resolveConfig } = await import("prettier");
  const { glob } = await import("tinyglobby");
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "site", private: true }));
  await writeFile(
    join(cwd, ".prettierrc"),
    JSON.stringify({ singleQuote: true, semi: false, printWidth: 100 }),
  );
  const { directory } = await createApp({ cwd, source: "openapi", input });
  const ignored = (await readFile(join(directory, ".prettierignore"), "utf8")).split("\n");
  const files = await glob(["**/*.{ts,tsx,js,mjs,json,css,md,html}"], {
    cwd: directory,
    ignore: [
      "node_modules/**",
      ...ignored.filter(Boolean).map((line) => `${line}/**`),
      ...ignored.filter(Boolean),
    ],
  });
  const unformatted: string[] = [];
  for (const file of files) {
    const path = join(directory, file);
    const options = (await resolveConfig(path)) ?? {};
    if (!(await check(await readFile(path, "utf8"), { ...options, filepath: path })))
      unformatted.push(file);
  }
  expect(unformatted).toEqual([]);
});

it("should_point_the_app_at_local_tarballs_given_with_tarballs", async () => {
  const cwd = await project();
  const packed = join(cwd, "packed");
  await mkdir(packed);
  const version = "1.0.0-beta.2-dg.local.1";
  for (const name of ["core", "ui", "cli", "mcp"])
    await writeFile(join(packed, `admigo-${name}-${version}.tgz`), "");
  const { directory } = await createApp({ cwd, dir: "admin", tarballs: packed });
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  expect(manifest.dependencies["@admigo/core"]).toBe(`file:../packed/admigo-core-${version}.tgz`);
  expect(manifest.dependencies["@admigo/ui"]).toBe(`file:../packed/admigo-ui-${version}.tgz`);
  expect(manifest.devDependencies["@admigo/cli"]).toBe(`file:../packed/admigo-cli-${version}.tgz`);
  expect(manifest.devDependencies["@admigo/mcp"]).toBe(`file:../packed/admigo-mcp-${version}.tgz`);
});

function listing(properties: Record<string, unknown>, parameters: readonly unknown[] = []) {
  return {
    get: {
      parameters,
      responses: {
        "200": {
          description: "OK",
          content: {
            "application/json": {
              schema: {
                type: "array",
                items: { type: "object", required: Object.keys(properties), properties },
              },
            },
          },
        },
      },
    },
  };
}

it("should_explain_each_structure_choice_in_the_plan_when_init_writes_it", async () => {
  const cwd = await project();
  const spec = join(cwd, "openapi.json");
  const id = { type: "string" };
  await writeFile(
    spec,
    JSON.stringify({
      openapi: "3.1.0",
      paths: {
        "/chats": listing({ id, title: id }),
        "/chats/{id}": {
          get: {
            parameters: [{ name: "id", in: "path", required: true, schema: id }],
            responses: { "200": { description: "OK" } },
          },
        },
        "/chats/{id}/messages": listing({ id, role: id, text: id }, [
          { name: "id", in: "path", required: true, schema: id },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
        ]),
      },
    }),
  );
  const logs: string[] = [];

  await createApp({ cwd, source: "openapi", input: spec }, { log: (text) => logs.push(text) });

  expect(logs).toContainEqual(expect.stringMatching(/chats-messages opens inside chats/u));
  expect(logs).toContain(
    "chats-messages has no record route: its rows will not open, they show in place.",
  );
  expect(logs).toContainEqual(expect.stringMatching(/chats pages messages by 25/u));
});

const REMOTE_SCHEMA = "http://127.0.0.1:8000/docs/api.json";

async function remoteSchema(schemes: object) {
  const spec = JSON.parse(await readFile(input, "utf8")) as Record<string, unknown>;
  const components = (spec.components ?? {}) as Record<string, unknown>;
  return JSON.stringify({ ...spec, components: { ...components, securitySchemes: schemes } });
}

it("should_take_sign_in_from_the_security_scheme_of_a_schema_read_from_a_url", async () => {
  const body = await remoteSchema({ basic: { type: "http", scheme: "basic" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "content-type": "application/json" } })),
  );
  const logs: string[] = [];

  const { state, directory } = await createApp(
    { source: "openapi", input: REMOTE_SCHEMA, allowRead: true },
    { log: (text) => logs.push(text) },
  );

  expect(state.auth).toBe("basic");
  expect(await readFile(join(directory, "src/app/auth.ts"), "utf8")).toContain('kind: "basic"');
  expect(logs.join("\n")).toContain("Sign-in: the schema declares basic");
  expect(logs.join("\n")).not.toContain("assumes a cookie session");
});

it("should_keep_the_answered_sign_in_when_a_schema_read_from_a_url_declares_another", async () => {
  const body = await remoteSchema({ basic: { type: "http", scheme: "basic" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "content-type": "application/json" } })),
  );

  const { state } = await createApp({
    source: "openapi",
    input: REMOTE_SCHEMA,
    allowRead: true,
    answers: { auth: "bearer" },
  });

  expect(state.auth).toBe("bearer");
});

it("should_snapshot_a_graphql_schema_as_sdl_instead_of_openapi_json", async () => {
  const cwd = await project();
  const schema = fileURLToPath(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
  );

  const { directory } = await init(
    {
      cwd,
      source: "graphql",
      input: schema,
      baseUrl: "http://localhost:8000/graphql",
      yes: true,
      install: false,
    },
    quiet,
  );

  expect(await readFile(join(directory, "schema.graphql"), "utf8")).toBe(
    await readFile(schema, "utf8"),
  );
  await expect(readFile(join(directory, "openapi.json"), "utf8")).rejects.toThrow();
});

it("should_keep_prettier_off_the_graphql_schema_snapshot", async () => {
  const cwd = await project();
  const schema = fileURLToPath(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
  );

  const { directory } = await init(
    {
      cwd,
      source: "graphql",
      input: schema,
      baseUrl: "http://localhost:8000/graphql",
      yes: true,
      install: false,
    },
    quiet,
  );

  expect((await readFile(join(directory, ".prettierignore"), "utf8")).split("\n")).toContain(
    "schema.graphql",
  );
});
