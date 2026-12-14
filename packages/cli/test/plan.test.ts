import { readFile, writeFile, symlink, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { init } from "../src/commands/init.js";
import { applyChanges } from "../src/generation/changes.js";
import { loadApp } from "../src/config/load.js";
import { defaults } from "../src/interview/state.js";
import { exists } from "../src/project/detect.js";
import { project, quiet } from "./helpers.js";

it("should_capture_files_without_writes_when_plan_mode_is_enabled", async () => {
  const cwd = await project();
  const answers = {
    ...defaults("admin", "http://localhost:8000"),
    auth: "basic" as const,
    audience: "Support",
  };
  const planned = await init({ cwd, yes: true, install: false, answers }, { ...quiet, plan: true });
  expect(await exists(join(cwd, "admin"))).toBe(false);
  expect(
    planned.changes.some(
      (change) => change.path.endsWith("admin.config.ts") && change.diff.includes("Support"),
    ),
  ).toBe(true);
  await applyChanges(planned.changes);
  const app = await loadApp(planned.directory);
  expect(app.installation.auth).toBe("basic");
  expect(app.installation.audience).toBe("Support");
});

it("should_plan_workspace_registration_when_requested", async () => {
  const cwd = await project();
  const before = '{"workspaces":["packages/*"]}\n';
  await writeFile(join(cwd, "package.json"), before);
  const planned = await init(
    { cwd, yes: true, install: false, registerWorkspace: true },
    { ...quiet, plan: true },
  );
  expect(await readFile(join(cwd, "package.json"), "utf8")).toBe(before);
  await applyChanges(planned.changes);
  expect(JSON.parse(await readFile(join(cwd, "package.json"), "utf8")).workspaces).toContain(
    "apps/admin",
  );
});

it("should_refuse_all_writes_when_plan_is_stale", async () => {
  const cwd = await project();
  const planned = await init({ cwd, yes: true, install: false }, { ...quiet, plan: true });
  await mkdir(join(cwd, "admin/src"), { recursive: true });
  await writeFile(join(cwd, "admin/src/admin.config.ts"), "keep");
  await expect(applyChanges(planned.changes)).rejects.toThrow(/changed/i);
  expect(await exists(join(cwd, "admin/package.json"))).toBe(false);
  expect(await readFile(join(cwd, "admin/src/admin.config.ts"), "utf8")).toBe("keep");
});

it("should_refuse_apply_when_symlink_replaces_target", async () => {
  const cwd = await project();
  const outside = await project();
  const planned = await init({ cwd, yes: true, install: false }, { ...quiet, plan: true });
  await symlink(outside, join(cwd, "admin"), "dir");
  await expect(applyChanges(planned.changes)).rejects.toThrow(/symbolic/i);
  expect(await exists(join(outside, "package.json"))).toBe(false);
});

it("should_preserve_overrides_when_planning_refresh", async () => {
  const cwd = await project();
  const app = await init({ cwd, yes: true, install: false }, quiet);
  const path = join(app.directory, "src/admin.config.ts");
  const before = await readFile(path, "utf8");
  const planned = await init(
    { cwd, dir: app.directory, refresh: true, install: false, baseUrl: "http://localhost:9000" },
    { ...quiet, plan: true },
  );
  expect(await readFile(path, "utf8")).toBe(before);
  await applyChanges(planned.changes);
  expect((await loadApp(app.directory)).installation.source.baseUrl).toBe("http://localhost:9000");
});

it("should_hide_secrets_when_structured_answers_omit_them", async () => {
  const cwd = await project();
  const planned = await init(
    { cwd, yes: true, install: false, answers: { sensitiveFields: [] } },
    { ...quiet, plan: true },
  );
  expect(planned.state.sensitiveFields).toEqual(
    expect.arrayContaining(["password", "token", "secret"]),
  );
});

it("should_omit_changes_when_init_writes_directly", async () => {
  const cwd = await project();
  const result = await init({ cwd, yes: true, install: false }, quiet);
  expect(result).not.toHaveProperty("changes");
});

it("should_use_normal_permissions_when_refresh_creates_a_file", async () => {
  const { stat } = await import("node:fs/promises");
  const { replaceGenerated } = await import("../src/generation/write.js");
  const cwd = await project();
  await writeFile(join(cwd, "normal.txt"), "normal");
  await replaceGenerated(cwd, "new.txt", "generated");
  expect((await stat(join(cwd, "new.txt"))).mode & 0o777).toBe(
    (await stat(join(cwd, "normal.txt"))).mode & 0o777,
  );
});

it("should_report_directory_conflict_when_init_target_is_not_empty", async () => {
  const cwd = await project();
  await mkdir(join(cwd, "admin"));
  await writeFile(join(cwd, "admin/keep.txt"), "keep");
  await expect(
    init({ cwd, dir: "admin", yes: true, install: false }, quiet),
  ).rejects.toHaveProperty("code", "directory_not_empty");
});

it("should_name_directory_when_cli_init_target_is_not_empty", async () => {
  const cwd = await project();
  await mkdir(join(cwd, "admin"));
  await writeFile(join(cwd, "admin/keep.txt"), "keep");
  const error = await init({ cwd, dir: "admin", yes: true, install: false }, quiet).catch(
    (error) => error,
  );
  expect(error.message).toContain(join(cwd, "admin"));
  expect(error.safeMessage).not.toContain(cwd);
});

it.each(["rails", undefined])(
  "should_name_recipe_when_cli_code_source_has_no_recipe_%s",
  async (recipe) => {
    const cwd = await project();
    const error = await init(
      { cwd, source: "code", input: cwd, yes: true, install: false, ...(recipe && { recipe }) },
      quiet,
    ).catch((error) => error);
    expect(error).toHaveProperty("code", "unsupported_recipe");
    expect(error.message).toContain(`No static recipe for ${recipe ?? "this backend"}`);
    expect(error.safeMessage).not.toContain(recipe ?? "this backend");
  },
);

it("should_report_missing_input_when_schema_is_unspecified", async () => {
  const cwd = await project();
  await expect(
    init({ cwd, source: "openapi", yes: true, install: false }, quiet),
  ).rejects.toHaveProperty("code", "input_required");
});

it("should_report_missing_file_when_schema_does_not_exist", async () => {
  const cwd = await project();
  await expect(
    init({ cwd, source: "openapi", input: "missing.json", yes: true, install: false }, quiet),
  ).rejects.toHaveProperty("code", "input_not_found");
});

it("should_report_invalid_answers_when_interview_values_are_invalid", async () => {
  const cwd = await project();
  await expect(
    init({ cwd, yes: true, install: false, answers: { auth: "invalid" as "cookie" } }, quiet),
  ).rejects.toHaveProperty("code", "invalid_answers");
});

it("should_print_the_sensitive_fields_it_will_hide", async () => {
  const cwd = await project();
  const { copyFile } = await import("node:fs/promises");
  await copyFile(
    new URL("../../core/test/fixtures/scramble-catalog.openapi.json", import.meta.url),
    join(cwd, "openapi.json"),
  );
  const lines: string[] = [];
  const answers = {
    ...defaults("admin", "http://127.0.0.1:8000/admin-api"),
    source: {
      kind: "openapi" as const,
      input: "openapi.json",
      baseUrl: "http://127.0.0.1:8000/admin-api",
    },
    sensitiveFields: ["email"],
  };
  await init(
    { cwd, yes: true, install: false, answers },
    { log: (line: string) => lines.push(line), plan: true },
  );
  expect(lines.join("\n")).toContain("sources.owner.email");
});
