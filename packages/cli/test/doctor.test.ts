import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { doctor } from "../src/commands/doctor.js";
import { adapterFor, loadApp, writeInstallation } from "../src/config/load.js";
import { versions } from "../src/version.js";
import { createApp, installed, api, resource, liveSpec, quiet } from "./config-fixture.js";

it("should_report_installed_versions_when_app_packages_differ_from_cli_versions", async () => {
  const { directory } = await createApp();
  await installed(directory, "@admigo/core", "9.8.7");
  await installed(directory, "@admigo/ui", "8.7.6");
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain(
    `@admigo/core: installed 9.8.7; expected ${versions.core}; version mismatch`,
  );
  expect(report).toContain(
    `@admigo/ui: installed 8.7.6; expected ${versions.ui}; version mismatch`,
  );
});

it("should_report_missing_dependencies_when_app_packages_are_not_installed", async () => {
  const { directory } = await createApp();
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain("@admigo/core: not installed");
  expect(report).toContain("@admigo/ui: not installed");
});

it("should_report_env_mismatches_when_vite_api_urls_override_the_config", async () => {
  const { directory } = await createApp();
  await writeFile(join(directory, ".env"), 'VITE_API_URL="http://localhost:8000"\n');
  await writeFile(
    join(directory, ".env.local"),
    'export VITE_API_URL="http://localhost:9000" # local override\n',
  );
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain(".env: VITE_API_URL matches the configured API URL");
  expect(report).toContain(".env.local: VITE_API_URL differs from the configured API URL");
});

it("should_report_schema_drift_when_live_resources_and_fields_change", async () => {
  const requests: string[] = [];
  const url = await api((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(request.url === "/spec.json" ? liveSpec : {}));
  });
  const { directory } = await createApp({
    baseUrl: url,
    source: { kind: "openapi", input: `${url}/spec.json`, baseUrl: url },
    resources: [resource("items", ["id", "title"]), resource("obsolete", ["id"])],
  });
  const before = await readFile(join(directory, "src/admin.generated.ts"), "utf8");
  const report = (await doctor({ cwd: directory, allowRead: true }, quiet)).lines.join("\n");
  expect(report).toContain("Live schema: added resource audits");
  expect(report).toContain("Live schema: removed resource obsolete");
  expect(report).toContain("Live schema: added field items.name");
  expect(report).toContain("Live schema: removed field items.title");
  expect(requests).toEqual(["GET /items", "GET /spec.json"]);
  expect(await readFile(join(directory, "src/admin.generated.ts"), "utf8")).toBe(before);
});

it("should_skip_live_schema_checks_when_read_consent_is_absent", async () => {
  const requests: string[] = [];
  const url = await api((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.end("{}");
  });
  const { directory } = await createApp({
    baseUrl: url,
    source: { kind: "openapi", input: `${url}/spec.json`, baseUrl: url },
  });
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain("Live schema comparison skipped");
  expect(requests).toEqual([]);
});

it.each([
  ["bearer", "authorization"],
  ["basic", "authorization"],
  ["oidc", "authorization"],
  ["api-key", "x-api-key"],
] as const)(
  "should_report_preflight_failure_when_%s_auth_headers_are_not_allowed",
  async (auth, header) => {
    const requests: string[] = [];
    const url = await api((request, response) => {
      requests.push(
        `${request.method} ${request.headers["access-control-request-method"] ?? ""} ${request.headers["access-control-request-headers"] ?? ""}`.trim(),
      );
      response.setHeader("access-control-allow-origin", "http://localhost:5173");
      response.setHeader("access-control-allow-methods", "GET");
      response.end("{}");
    });
    const { directory } = await createApp({ baseUrl: url, auth });
    const report = (await doctor({ cwd: directory, allowRead: true }, quiet)).lines.join("\n");
    expect(requests).toContain(`OPTIONS GET ${header}`);
    expect(report).toContain(`CORS preflight does not allow the ${header} header`);
  },
);

it("should_apply_postgrest_options_when_a_composite_key_is_read", async () => {
  const requests: URL[] = [];
  const url = await api((request, response) => {
    requests.push(new URL(request.url ?? "/", "http://localhost"));
    response.setHeader("content-type", "application/json");
    response.setHeader("content-range", "0-0/1");
    response.end(JSON.stringify([{ tenant: "acme", user: "sam" }]));
  });
  const { directory, installation } = await createApp({
    baseUrl: url,
    source: { kind: "postgrest", baseUrl: url, input: "schema.json" },
    resources: [
      {
        ...resource("memberships", ["tenant", "user", "_postgrestId"]),
        source: "postgrest",
        idField: "_postgrestId",
      },
    ],
  });
  await writeInstallation(directory, installation, {
    resources: { memberships: { primaryKey: ["tenant", "user"] } },
  });
  const app = await loadApp(directory);
  const adapter = await adapterFor(app, { allowRead: true });
  expect(await adapter.get(app.resolved.resources[0]!, '["acme","sam"]')).toEqual({
    tenant: "acme",
    user: "sam",
    _postgrestId: '["acme","sam"]',
  });
  expect(requests[0]?.pathname).toBe("/memberships");
  expect(requests[0]?.searchParams.get("or")).toBe('(and(tenant.eq."acme",user.eq."sam"))');
});

it("should_require_credentialed_cors_when_token_auth_uses_the_transport_defaults", async () => {
  const url = await api((_request, response) => {
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-methods", "GET");
    response.setHeader("access-control-allow-headers", "authorization");
    response.end("{}");
  });
  const { directory } = await createApp({ baseUrl: url, auth: "bearer" });
  const report = (await doctor({ cwd: directory, allowRead: true }, quiet)).lines.join("\n");
  expect(report).toContain("CORS preflight does not allow credentials");
});

it("should_report_customization_checks_when_the_app_has_custom_code", async () => {
  const { directory } = await createApp();
  await writeFile(join(directory, "src/admin.policy.ts"), 'export const title = "Colour";\n');
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain('Spelling: src/admin.policy.ts:1: "Colour" is British English');
  expect(report).toContain("Inputs: no native date, color or disclosure elements in custom code");
});

it("should_trust_the_dev_proxy_when_the_api_url_is_a_proxied_path", async () => {
  const requests: string[] = [];
  const url = await api((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    response.statusCode = 401;
    response.end("{}");
  });
  const { directory } = await createApp({
    baseUrl: `${url}/admin-api`,
    auth: "cookie",
    resources: [resource("parcels", ["id"])],
  });
  await writeFile(
    join(directory, ".env.development"),
    `VITE_API_URL=/admin-api\nAPI_PROXY_TARGET=${url}/admin-api\n`,
  );
  await writeFile(join(directory, "vite.config.ts"), "export default { server: { proxy: {} } };\n");
  const result = await doctor({ cwd: directory, allowRead: true }, quiet);
  const report = result.lines.join("\n");
  expect(report).toContain(`Dev proxy: /admin-api -> ${url}/admin-api`);
  expect(report).not.toContain("differs");
  expect(report).not.toContain("Cross-origin");
  expect(report).not.toContain("CORS");
  expect(requests).toEqual(["GET /admin-api/parcels"]);
  expect(report).toContain("GET /admin-api/parcels: HTTP 401 (reachable; sign-in required)");
  expect(result.problems).toEqual([]);
});

it("should_give_advice_for_the_configured_auth_kind_only", async () => {
  const { directory } = await createApp({ auth: "basic" });
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).not.toContain("Cookie session");
  expect(report).toContain("HTTP Basic");
});

it("should_offer_keep_me_signed_in_for_http_basic_when_it_is_off", async () => {
  const { directory } = await createApp({ auth: "basic" });
  await mkdir(join(directory, "src/app"), { recursive: true });
  await writeFile(
    join(directory, "src/app/auth.ts"),
    'export const auth = createAuth({ kind: "basic", baseUrl, me: "/me", storage: "session" });\n',
  );
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain("remember: { days: 30 }");
  expect(report).not.toContain("Keep me signed in: on");
});

it("should_note_when_keep_me_signed_in_is_on", async () => {
  const { directory } = await createApp({ auth: "basic" });
  await mkdir(join(directory, "src/app"), { recursive: true });
  await writeFile(
    join(directory, "src/app/auth.ts"),
    'export const auth = createAuth({\n  kind: "basic",\n  remember: { days: 14 },\n});\n',
  );
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).toContain("Keep me signed in: on for 14 days");
  expect(report).not.toContain("remember: { days: 30 }");
});

it("should_count_a_missing_endpoint_as_a_problem", async () => {
  const url = await api((_request, response) => {
    response.statusCode = 404;
    response.setHeader("access-control-allow-origin", "http://localhost:5173");
    response.setHeader("access-control-allow-credentials", "true");
    response.end("{}");
  });
  const { directory } = await createApp({ baseUrl: url, resources: [resource("parcels", ["id"])] });
  const result = await doctor({ cwd: directory, allowRead: true }, quiet);
  expect(result.problems).toEqual([expect.stringContaining("GET /parcels: HTTP 404")]);
});

it("should_report_a_newer_admigo_when_the_registry_has_one", async () => {
  const { directory } = await createApp();
  await installed(directory, "@admigo/core", versions.core);
  const report = (
    await doctor({ cwd: directory, checkUpdates: true }, { ...quiet, latest: async () => "9.0.0" })
  ).lines.join("\n");
  expect(report).toContain(
    `Update available: Admigo 9.0.0 (installed ${versions.core}); run admigo upgrade`,
  );
});

it("should_name_the_upgrade_to_the_release_when_a_local_build_is_installed", async () => {
  const { directory } = await createApp();
  const build = "1.0.0-beta.2-dg.local.3";
  const release = "1.0.0-beta.0";
  await installed(directory, "@admigo/core", build);
  const report = (
    await doctor({ cwd: directory, checkUpdates: true }, { ...quiet, latest: async () => release })
  ).lines.join("\n");
  expect(report).toContain(
    `Admigo ${build} is a local build; the newest release is ${release}: run admigo upgrade --to ${release} to install it from the registry`,
  );
});

it("should_not_contact_the_registry_unless_asked", async () => {
  const { directory } = await createApp();
  let asked = false;
  await doctor(
    { cwd: directory },
    {
      ...quiet,
      latest: async () => {
        asked = true;
        return "9.0.0";
      },
    },
  );
  expect(asked).toBe(false);
});

it("should_name_the_delete_policy_when_deletes_are_turned_off", async () => {
  const { directory, installation } = await createApp();
  await writeInstallation(directory, { ...installation, dangerousActions: "disabled" });
  const report = (await doctor({ cwd: directory }, quiet)).lines;
  expect(report).toContain(
    'Deletes: turned off on every resource (dangerousActions: "disabled" in src/admin.config.ts); set it to "confirm" and run init --refresh to offer them.',
  );
});

async function withMain(display: string | undefined) {
  const { directory } = await createApp();
  await mkdir(join(directory, "src/app"), { recursive: true });
  await writeFile(
    join(directory, "src/app/main.tsx"),
    `root.render(<AdmigoApp admin={admin}${display === undefined ? "" : ` display={${display}}`} />);\n`,
  );
  return (await doctor({ cwd: directory }, quiet)).lines;
}

it("should_say_whether_site_icons_load_externally_and_from_which_host", async () => {
  expect(await withMain(undefined)).toContain(
    "Site icons: off; no external icon requests (values show a colored dot)",
  );
  expect(await withMain('{ favicons: "google", navigation: [] }')).toContain(
    "Site icons: on; each site's domain is sent to Google's favicon service (www.google.com)",
  );
  expect(
    await withMain("{ favicons: (domain) => `https://icons.example.test/${domain}.png` }"),
  ).toContain("Site icons: on; icons load from icons.example.test");
  expect(await withMain("{ favicons: false }")).toContain(
    "Site icons: off; no external icon requests (values show a colored dot)",
  );
});

it("should_report_a_same_origin_api_when_the_base_url_is_a_path", async () => {
  const { directory } = await createApp({ baseUrl: "/api" });
  const report = (await doctor({ cwd: directory }, quiet)).lines.join("\n");
  expect(report).not.toContain("Cross-origin API");
  expect(report).toContain("Cookie session: same origin");
});

it("should_report_site_icons_off_when_the_entry_imports_the_saved_off_answer", async () => {
  const { directory } = await createApp();
  const config = join(directory, "src/admin.config.ts");
  const saved = (await readFile(config, "utf8")).replace(/"(\w+)":/g, "$1:");
  await writeFile(config, saved);
  await mkdir(join(directory, "src/app"), { recursive: true });
  await writeFile(
    join(directory, "src/app/main.tsx"),
    'import { installation } from "../admin.config";\nroot.render(<AdmigoApp admin={admin} colorScheme={installation.defaults.look} />);\n',
  );

  const report = (await doctor({ cwd: directory }, quiet)).lines;

  expect(report).toContain(
    "Site icons: off; no external icon requests (values show a colored dot)",
  );
});

it("should_read_site_icons_from_a_display_module_the_entry_imports", async () => {
  const { directory } = await createApp();
  await mkdir(join(directory, "src/app"), { recursive: true });
  await writeFile(
    join(directory, "src/app/main.tsx"),
    'import { display } from "./display";\nroot.render(<AdmigoApp admin={admin} display={display} />);\n',
  );
  await writeFile(
    join(directory, "src/app/display.tsx"),
    'export const display = { favicons: "google", navigation: [] };\n',
  );

  const report = (await doctor({ cwd: directory }, quiet)).lines;

  expect(report).toContain(
    "Site icons: on; each site's domain is sent to Google's favicon service (www.google.com)",
  );
});

it("should_name_the_invalid_field_and_its_fix_when_saved_answers_are_invalid", async () => {
  const { directory, installation } = await createApp();
  const broken = { ...installation, defaults: { ...installation.defaults, look: "neon" } };
  await writeFile(
    join(directory, "src/admin.config.ts"),
    `export const installation = ${JSON.stringify(broken)};\nexport const overrides = {};\nexport const restOptions = {};\n`,
  );

  const { problems } = await doctor({ cwd: directory }, quiet);

  expect(problems.join("\n")).toContain("installation.defaults.look");
  expect(problems.join("\n")).toContain('"switch"');
  expect(problems.join("\n")).toContain("Fix these fields in src/admin.config.ts");
});

it("should_run_the_answer_free_checks_when_the_admin_has_no_saved_answers", async () => {
  const { directory } = await createApp();
  await writeFile(
    join(directory, "src/admin.config.ts"),
    "export const overrides = {};\nexport const restOptions = {};\n",
  );
  await rm(join(directory, "src/admin.policy.ts"));

  const { lines, problems } = await doctor({ cwd: directory }, quiet);

  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("src/admin.config.ts has no `export const installation`");
  expect(problems[0]).toContain("admigo init --refresh --source <kind> --input <schema>");
  expect(lines.join("\n")).toContain("Theme: no src/app/theme.css");
});

it("should_name_the_file_and_the_fix_when_generated_resources_lack_provenance", async () => {
  const { directory } = await createApp();
  const { source, ...unsourced } = resource("items", ["id"]);
  await writeFile(
    join(directory, "src/admin.generated.ts"),
    `export const generated = ${JSON.stringify({
      version: 1,
      dataSource: { kind: source, baseUrl: "http://localhost:8000" },
      resources: [unsourced],
      operations: [],
    })};\n`,
  );

  await expect(doctor({ cwd: directory }, quiet)).rejects.toThrow(
    /src\/admin\.generated\.ts: resource "items" has no source provenance[\s\S]*admigo init --refresh --source <kind> --input <schema>/,
  );
});

it("should_name_the_file_when_the_generated_export_is_not_admin_metadata", async () => {
  const { directory } = await createApp();
  await writeFile(
    join(directory, "src/admin.generated.ts"),
    "export const generated = { config: { resources: [] } };\n",
  );

  await expect(doctor({ cwd: directory }, quiet)).rejects.toThrow(
    /src\/admin\.generated\.ts does not export Admigo metadata[\s\S]*admigo init --refresh --source <kind> --input <schema>/,
  );
});

it("should_check_a_postgrest_admin_whose_api_is_a_path_behind_the_dev_proxy", async () => {
  const { directory } = await createApp({
    baseUrl: "/rest",
    source: { kind: "postgrest", input: "schema.json", baseUrl: "/rest" },
  });

  const { problems } = await doctor({ cwd: directory }, quiet);

  expect(problems).toEqual([]);
});
