import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { init } from "../src/commands/init.js";
import { createApp, input, project, quiet } from "./helpers.js";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { loadApp } from "../src/config/load.js";
import { starHint } from "../src/commands/init.js";

it("should_keep_overrides_when_metadata_is_refreshed", async () => {
  const cwd = await project();
  const { directory } = await init(
    { cwd, input, source: "openapi", yes: true, install: false },
    quiet,
  );
  const path = join(directory, "src/admin.config.ts");
  const original = await readFile(path, "utf8");
  const customized = original.replace(
    '"Internal operations team managing backend records"',
    '"Support team"',
  );
  await writeFile(path, customized);
  const logs: string[] = [];
  await init(
    { cwd: directory, refresh: true, yes: true, install: false },
    { log: (text) => logs.push(text) },
  );
  expect(await readFile(path, "utf8")).toBe(customized);
  expect(logs, logs[0]?.slice(0, 2000)).toContain("Metadata unchanged");
  expect((await loadApp(directory)).installation.audience).toBe("Support team");
});
it("should_persist_runtime_url_when_refresh_changes_base_url", async () => {
  const cwd = await project();
  const { directory } = await init(
    { cwd, source: "openapi", input, yes: true, install: false },
    quiet,
  );
  await init(
    {
      cwd: directory,
      refresh: true,
      yes: true,
      baseUrl: "http://localhost:9000/api",
      install: false,
    },
    quiet,
  );
  expect((await loadApp(directory)).installation.source.baseUrl).toBe("http://localhost:9000/api");
});

it("should_apply_safety_choices_when_refresh_discovers_resources", async () => {
  const cwd = await project();
  const spec = join(cwd, "spec.json");
  await writeFile(spec, JSON.stringify({ openapi: "3.0.0", paths: {} }));
  const { directory } = await init(
    { cwd, source: "openapi", input: spec, yes: true, install: false },
    quiet,
  );
  await writeFile(
    spec,
    JSON.stringify({
      openapi: "3.0.0",
      paths: {
        "/secrets": { get: { responses: {} } },
        "/secrets/{id}": {
          get: {
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: { id: { type: "integer" }, password: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
          delete: { responses: {} },
        },
      },
    }),
  );
  await init({ cwd: directory, refresh: true, yes: true, install: false }, quiet);
  const app = await loadApp(directory);
  expect(app.resolved.resources[0]?.operations.delete).toBe(true);
  expect(app.resolved.resources[0]?.fields.map((field) => field.name)).not.toContain("password");
});

it.each([
  { yes: true, starHint: true, ci: "", expected: false },
  { yes: false, starHint: false, ci: "", expected: false },
  { yes: false, starHint: true, ci: "true", expected: false },
  { yes: false, starHint: true, ci: "", expected: true, tty: true },
])("should_obey_star_hint_controls_when_options_are_%j", async (options) => {
  const { vi } = await import("vitest");
  vi.stubEnv("CI", options.ci);
  const tty = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
  Object.defineProperty(process.stdout, "isTTY", {
    configurable: true,
    value: options.tty ?? false,
  });
  try {
    const cwd = await project();
    const logs: string[] = [];
    const { directory } = await init(
      { cwd, yes: options.yes, starHint: options.starHint },
      {
        log: (message) => logs.push(message),
        execute: async () => ({ stdout: "", stderr: "", exitCode: 0 }),
        prompt: {
          text: async (_, value) => value,
          select: async (_, options) => options[0]!.value,
          confirm: async () => true,
          note: () => {},
        },
      },
    );
    expect(logs.includes(starHint)).toBe(options.expected);
    expect((await loadApp(directory)).installation.starHintShown).toBe(options.expected);
    if (options.expected) expect(logs.at(-1)).toBe(starHint);
    logs.length = 0;
    await init(
      { cwd: directory, refresh: true, yes: true, install: false },
      { log: (message) => logs.push(message) },
    );
    expect(logs).not.toContain(starHint);
  } finally {
    if (tty) Object.defineProperty(process.stdout, "isTTY", tty);
    else Reflect.deleteProperty(process.stdout, "isTTY");
    vi.unstubAllEnvs();
  }
});

it("should_update_decoder_when_probe_envelope_changes", async () => {
  const { createRestAdapter } = await import("@admigo/core/openapi");
  const { createQuery } = await import("@admigo/core");
  const cwd = await project();
  const spec = join(cwd, "probe.json");
  const generated = {
    version: 1,
    dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
    operations: [],
    resources: [
      {
        name: "items",
        label: "Items",
        path: "/items",
        idField: "id",
        source: "probe",
        origin: "probe",
        fields: [],
        operations: { list: true, get: false, create: false, update: false, delete: false },
      },
    ],
  };
  await writeFile(spec, JSON.stringify({ generated, collection: "array" }));
  const { directory } = await init(
    { cwd, source: "probe", input: spec, yes: true, install: false },
    quiet,
  );
  await writeFile(spec, JSON.stringify({ generated, collection: "data" }));
  await init({ cwd: directory, refresh: true, yes: true, install: false }, quiet);
  const app = await loadApp(directory);
  const records = [{ id: 1 }];
  const adapter = createRestAdapter(app.resolved, {
    ...(app.restOptions as RestAdapterOptions),
    fetch: async () => new Response(JSON.stringify({ data: records })),
  });
  expect((await adapter.list(app.resolved.resources[0]!, createQuery())).items).toEqual(records);
});

it("should_report_the_config_update_when_refresh_updates_answers", async () => {
  const cwd = await project();
  const { directory } = await createApp({ cwd });
  const logs: string[] = [];
  await init(
    { cwd: directory, refresh: true, yes: true, baseUrl: "http://localhost:9999", install: false },
    { log: (text) => logs.push(text) },
  );
  expect(logs).toContain("Updated src/admin.config.ts");
});

it("should_restore_generated_outputs_when_refresh_install_fails", async () => {
  const { mkdir } = await import("node:fs/promises");
  const { exists } = await import("../src/project/detect.js");
  const cwd = await project();
  const { directory } = await createApp({ cwd, source: "openapi", input });
  await mkdir(join(directory, "src/shared/api"), { recursive: true });
  await writeFile(join(directory, "src/shared/api/admin.ts"), "original generated output");
  const manifest = await readFile(join(directory, "package.json"), "utf8");
  await expect(
    init(
      { cwd: directory, refresh: true, yes: true, install: true },
      {
        ...quiet,
        execute: async () => {
          await mkdir(join(directory, "public"), { recursive: true });
          await writeFile(join(directory, "src/shared/api/admin.ts"), "partial generated output");
          await writeFile(join(directory, "src/shared/api/new.ts"), "new output");
          await writeFile(join(directory, "public/mockServiceWorker.js"), "partial worker");
          await writeFile(join(directory, "package.json"), "{}");
          throw new Error("generation failed");
        },
      },
    ),
  ).rejects.toThrow("generation failed");
  expect(await readFile(join(directory, "src/shared/api/admin.ts"), "utf8")).toBe(
    "original generated output",
  );
  expect(await readFile(join(directory, "package.json"), "utf8")).toBe(manifest);
  expect(await exists(join(directory, "src/shared/api/new.ts"))).toBe(false);
  expect(await exists(join(directory, "public/mockServiceWorker.js"))).toBe(false);
});

it("should_defer_registration_when_refresh_has_no_interactive_input", async () => {
  const { vi } = await import("vitest");
  const { prompts } = await import("../src/interview/run.js");
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), '{"workspaces":["packages/*"]}');
  const { directory } = await createApp({ cwd });
  const confirm = vi
    .spyOn(prompts, "confirm")
    .mockRejectedValue(new Error("Unexpected interactive confirmation"));
  try {
    await expect(
      init({ cwd: directory, refresh: true, yes: true, install: false }, quiet),
    ).resolves.toHaveProperty("directory", directory);
  } finally {
    confirm.mockRestore();
  }
});

it("should_fail_validation_when_an_override_names_a_field_the_schema_dropped", async () => {
  const { validate } = await import("../src/commands/validate.js");
  const { directory } = await createApp({ source: "openapi", input });
  const path = join(directory, "src/admin.config.ts");
  const app = await loadApp(directory);
  const resource = app.generated.resources[0]!.name;
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      /export const overrides: ConfigOverrides = [\s\S]*?;\n(?=export const restOptions)/,
      `export const overrides: ConfigOverrides = { resources: { "${resource}": { fields: { gone_field: { label: "Gone" } } } } };\n`,
    ),
  );
  await expect(validate({ dir: directory, skipSteiger: true }, quiet)).rejects.toMatchObject({
    code: "validation_failed",
    diagnostics: [expect.stringContaining("override.unknownField")],
  });
});

const CROWDED = `export const display = {
  navigation: [
    { label: "Keys", items: ["api-keys"] },
    { label: "Categories", items: ["categories"] },
    { label: "Customers", items: ["customers"] },
    { label: "Orders", items: ["orders"] },
    { label: "Products", items: ["products"] },
    { label: "Tags", items: ["tags"] },
    { label: "Users", items: ["users"] },
    { label: "Reports", items: ["/reports"] },
    { label: "Payouts", items: ["/payouts"] },
    { label: "Help", items: ["/help"] },
  ],
};
`;

async function crowdedApp() {
  const { directory } = await init(
    { cwd: await project(), input, source: "openapi", yes: true, install: false },
    quiet,
  );
  const menu = join(directory, "src/app/display.ts");
  await writeFile(menu, CROWDED);
  return { directory, menu };
}

it("should_name_the_menu_problems_and_the_fix_in_the_refresh_summary", async () => {
  const { directory, menu } = await crowdedApp();
  const logs: string[] = [];

  await init(
    { cwd: directory, refresh: true, dryRun: true, install: false },
    { log: (text) => logs.push(text) },
  );

  expect(await readFile(menu, "utf8")).toBe(CROWDED);
  expect(logs.join("\n")).toContain("The menu has 10 top-level entries");
  expect(logs.join("\n")).toContain("admigo upgrade --navigation drop");
});

it("should_drop_the_menu_on_refresh_when_the_navigation_choice_is_given", async () => {
  const { directory, menu } = await crowdedApp();

  await init(
    { cwd: directory, refresh: true, yes: true, install: false, navigation: "drop" },
    quiet,
  );

  expect(await readFile(menu, "utf8")).not.toContain("navigation");
});

it("should_plan_the_menu_fix_as_a_reviewable_change", async () => {
  const { directory, menu } = await crowdedApp();

  const planned = await init(
    { cwd: directory, refresh: true, install: false, navigation: "drop" },
    { ...quiet, plan: true },
  );

  const change = planned.changes.find((item) => item.path.endsWith("src/app/display.ts"));
  expect(change?.diff).toContain('-    { label: "Keys", items: ["api-keys"] },');
  expect(await readFile(menu, "utf8")).toBe(CROWDED);
});

async function handBuiltAdmin(): Promise<string> {
  const { directory } = await createApp({ source: "openapi", input });
  const { generated } = await loadApp(directory);
  await writeFile(
    join(directory, "src/admin.config.ts"),
    "export const overrides = {};\nexport const restOptions = {};\n",
  );
  await rm(join(directory, "src/admin.policy.ts"));
  await writeFile(
    join(directory, "src/admin.generated.ts"),
    `export const generated = ${JSON.stringify({
      ...generated,
      resources: generated.resources.map((resource) =>
        Object.fromEntries(Object.entries(resource).filter(([key]) => key !== "source")),
      ),
    })};\n`,
  );
  return directory;
}

it("should_adopt_an_admin_without_saved_answers_when_refresh_names_the_source", async () => {
  const directory = await handBuiltAdmin();

  await init(
    {
      cwd: directory,
      refresh: true,
      yes: true,
      install: false,
      source: "openapi",
      input,
      answers: { audience: "Showcase visitors" },
    },
    quiet,
  );

  const app = await loadApp(directory);
  expect(app.installation.source.kind).toBe("openapi");
  expect(app.installation.audience).toBe("Showcase visitors");
  expect(app.generated.resources.every((resource) => resource.source === "openapi")).toBe(true);
  expect(await readFile(join(directory, "src/admin.policy.ts"), "utf8")).toContain(
    "export const policy",
  );
});

it("should_name_the_source_flags_when_refresh_finds_no_saved_answers", async () => {
  const directory = await handBuiltAdmin();

  await expect(
    init({ cwd: directory, refresh: true, yes: true, install: false }, quiet),
  ).rejects.toThrow(/admigo init --refresh --source <kind> --input <schema>/);
});

it("should_keep_the_editorconfig_indentation_when_refresh_rewrites_the_config", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, ".editorconfig"),
    "root = true\n\n[*]\nindent_style = space\nindent_size = 4\n",
  );
  const { directory } = await createApp({ cwd, source: "openapi", input });

  await init(
    {
      cwd: directory,
      refresh: true,
      yes: true,
      install: false,
      answers: { audience: "Support team" },
    },
    quiet,
  );

  const config = await readFile(join(directory, "src/admin.config.ts"), "utf8");
  expect(config).toMatch(/^ {4}version: 1,$/m);
});

it("should_leave_orval_out_when_refresh_adopts_an_admin_without_it", async () => {
  const directory = await handBuiltAdmin();
  await rm(join(directory, "orval.config.ts"));

  await init(
    { cwd: directory, refresh: true, yes: true, install: false, source: "openapi", input },
    quiet,
  );

  await expect(readFile(join(directory, "orval.config.ts"), "utf8")).rejects.toThrow();
});

it("should_write_the_adopted_answers_as_one_compact_literal", async () => {
  const directory = await handBuiltAdmin();

  await init(
    { cwd: directory, refresh: true, yes: true, install: false, source: "openapi", input },
    quiet,
  );

  const config = await readFile(join(directory, "src/admin.config.ts"), "utf8");
  const answers = config.slice(config.indexOf("export const installation"));
  expect(answers).not.toMatch(/\n\s*\n\s+\S/);
});

it("should_write_the_merged_adapter_options_as_one_compact_literal", async () => {
  const postgrest = fileURLToPath(
    new URL("../../core/test/fixtures/teamflow.postgrest.json", import.meta.url),
  );
  const { directory } = await createApp({
    source: "postgrest",
    input: postgrest,
    baseUrl: "http://localhost:3000",
  });
  await writeFile(
    join(directory, "src/admin.config.ts"),
    "export const overrides = {};\nexport const restOptions = { aggregates: true };\n",
  );

  await init(
    {
      cwd: directory,
      refresh: true,
      yes: true,
      install: false,
      source: "postgrest",
      input: postgrest,
      baseUrl: "http://localhost:3000",
    },
    quiet,
  );

  const config = await readFile(join(directory, "src/admin.config.ts"), "utf8");
  const options = config.slice(
    config.indexOf("export const restOptions"),
    config.indexOf("export const installation"),
  );
  expect(options).toContain("aggregates: true");
  expect(options).toContain("primaryKey");
  expect(options).not.toMatch(/\n\s*\n\s+\S/);
});

it("should_leave_the_config_untouched_when_a_workspace_refresh_finds_nothing_new", async () => {
  const postgrest = fileURLToPath(
    new URL("../../core/test/fixtures/teamflow.postgrest.json", import.meta.url),
  );
  const cwd = await project();
  await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "shop", private: true }));
  await writeFile(join(cwd, "pnpm-workspace.yaml"), 'packages:\n  - "admin"\n');
  const { directory, state } = await createApp({
    cwd,
    source: "postgrest",
    input: postgrest,
    baseUrl: "http://localhost:3000",
    workspace: "member",
    registerWorkspace: true,
  });
  const first = await readFile(join(directory, "src/admin.config.ts"), "utf8");

  await init({ cwd: directory, refresh: true, yes: true, install: false }, quiet);

  expect(state.workspace).toBe("member");
  expect(await readFile(join(directory, "src/admin.config.ts"), "utf8")).toBe(first);
});

it("should_leave_orval_out_when_refresh_finds_no_orval_config", async () => {
  const { directory } = await createApp({ source: "openapi", input });
  await rm(join(directory, "orval.config.ts"));

  await init(
    {
      cwd: directory,
      refresh: true,
      yes: true,
      install: false,
      answers: { audience: "Support team" },
    },
    quiet,
  );

  await expect(readFile(join(directory, "orval.config.ts"), "utf8")).rejects.toThrow();
});
