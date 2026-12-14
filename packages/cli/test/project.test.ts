import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectProject } from "../src/project/detect.js";
import { commandFor } from "../src/project/manager.js";
import fixtures from "./fixtures/layouts.json" with { type: "json" };

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("project layouts", () => {
  for (const fixture of fixtures) {
    it(fixture.name, async () => {
      const root = await mkdtemp(join(tmpdir(), "admigo-detect-"));
      dirs.push(root);
      for (const [name, value] of Object.entries(fixture.files)) {
        if (value === undefined) continue;
        const path = join(root, name);
        await mkdir(join(path, ".."), { recursive: true });
        await writeFile(path, value);
      }
      const project = await detectProject(join(root, fixture.cwd ?? "."), null);
      expect(project.manager).toBe(fixture.manager);
      expect(project.layout).toBe(fixture.layout);
      expect(project.directory).toBe(fixture.directory);
      expect(project.root).toBe(join(root, fixture.expectedRoot ?? "."));
    });
  }
});

it.each(["npm", "pnpm", "yarn", "yarn@berry", "bun"] as const)(
  "should_resolve_commands_when_manager_is_%s",
  (manager) => {
    expect(commandFor(manager, "install", []).command).toBe(manager.split("@")[0]);
    const command = commandFor(manager, "run", ["build"]);
    expect(command.args).toContain("build");
    expect(commandFor(manager, "execute-local", ["orval"]).args).toContain("orval");
  },
);

it("should_use_the_script_runner_when_executing_a_classic_yarn_binary", () => {
  expect(commandFor("yarn", "execute-local", ["create-admigo", "--dir", "admin panel"])).toEqual({
    command: "yarn",
    args: ["run", "create-admigo", "--dir", "admin panel"],
  });
});

it.each([
  [{ description: "express application", dependencies: { "express-session": "1" } }, undefined],
  [{ dependencies: { express: "5" } }, "express"],
  [{ devDependencies: { "@nestjs/core": "11" } }, "nestjs"],
])("should_detect_exact_dependency_when_manifest_is_%j", async (manifest, expected) => {
  const root = await mkdtemp(join(tmpdir(), "admigo-exact-"));
  dirs.push(root);
  await writeFile(join(root, "package.json"), JSON.stringify(manifest));
  expect((await detectProject(root, null)).framework).toBe(expected);
});

it.each(["pnpm", "yarn@berry"] as const)(
  "should_allow_new_importer_when_manager_is_%s",
  (manager) => {
    const command = commandFor(manager, "install", []);
    if (manager === "pnpm") expect(command.args).toContain("--no-frozen-lockfile");
    else expect(command.args).not.toContain("--immutable");
  },
);

it("should_stop_before_home_workspace_when_no_git_boundary_exists", async () => {
  const { vi } = await import("vitest");
  const root = await mkdtemp(join(tmpdir(), "admigo-home-"));
  dirs.push(root);
  await writeFile(join(root, "package.json"), '{"workspaces":["*"]}');
  const child = join(root, "project");
  await mkdir(child);
  await writeFile(join(child, "package.json"), "{}");
  vi.stubEnv(process.platform === "win32" ? "USERPROFILE" : "HOME", root);
  try {
    expect((await detectProject(child, null)).root).toBe(child);
  } finally {
    vi.unstubAllEnvs();
  }
});

async function layout(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), "admigo-detect-"));
  dirs.push(root);
  await mkdir(join(root, ".git"));
  for (const [name, value] of Object.entries(files)) {
    await mkdir(join(root, name, ".."), { recursive: true });
    await writeFile(join(root, name), value);
  }
  return root;
}

it("should_propose_a_fresh_directory_when_the_project_already_has_an_admin_app", async () => {
  const root = await layout({
    "package.json": "{}",
    "admin/package.json": '{"name":"legacy-admin"}',
  });
  expect((await detectProject(root, null)).directory).toBe("admigo-admin");
});

it("should_skip_taken_names_when_proposing_a_fresh_directory", async () => {
  const root = await layout({
    "package.json": '{"workspaces":["apps/*"]}',
    "apps/admin/package.json": "{}",
    "apps/admigo-admin/index.ts": "",
  });
  expect((await detectProject(root, null)).directory).toBe("apps/admigo-admin-2");
});

it("should_keep_the_directory_when_it_already_holds_an_admigo_app", async () => {
  const root = await layout({
    "package.json": "{}",
    "admin/src/admin.config.ts": "export const installation = {};",
  });
  expect((await detectProject(root, null)).directory).toBe("admin");
});

it("should_treat_a_backend_child_folder_as_the_back_of_a_split_repository", async () => {
  const root = await layout({
    ".git/HEAD": "",
    "frontend/package.json": "{}",
    "admin/package.json": '{"name":"legacy-admin"}',
    "backend-laravel/composer.json": '{"require":{"laravel/framework":"^12.0"}}',
    "backend-laravel/artisan": "",
  });

  const project = await detectProject(root, null);

  expect(project.layout).toBe("split");
  expect(project.framework).toBe("laravel");
  expect(project.backend).toBe(join(root, "backend-laravel"));
  expect(project.directory).toBe("admigo-admin");
});

it.each([
  ["yarn@berry", "yarn/4.18.1 npm/? node/v24.16.0 linux x64"],
  ["yarn", "yarn/1.22.22 npm/? node/v24.16.0 linux x64"],
  ["bun", "bun/1.3.12 npm/? node/v24.16.0 linux x64"],
])(
  "should_use_the_invoking_manager_when_a_project_has_no_marker_and_it_is_%s",
  async (manager, userAgent) => {
    const { vi } = await import("vitest");
    const root = await layout({ "package.json": "{}" });
    vi.stubEnv("npm_config_user_agent", userAgent);
    try {
      expect((await detectProject(root)).manager).toBe(manager);
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
