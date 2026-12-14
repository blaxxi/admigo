import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { expect, it } from "vitest";
import { init } from "../src/commands/init.js";
import { loadApp } from "../src/config/load.js";
import { commandFor, installStep } from "../src/project/manager.js";
import type { Prompter } from "../src/interview/run.js";
import { project, quiet } from "./helpers.js";

interface Call {
  manager: string;
  cwd: string;
  command: string;
  args: string[];
}

function recorder() {
  const calls: Call[] = [];
  return {
    calls,
    execute: async (manager: string, cwd: string, command: string, args: string[] = []) => {
      calls.push({ manager, cwd, command, args });
      return { stdout: "", stderr: "", exitCode: 0 };
    },
  };
}

async function monorepo(manifest: object, files: Record<string, string> = {}) {
  const cwd = await project();
  await mkdir(join(cwd, ".git"));
  await writeFile(join(cwd, "package.json"), JSON.stringify(manifest));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(cwd, path, ".."), { recursive: true });
    await writeFile(join(cwd, path), text);
  }
  return cwd;
}

it("should_install_standalone_outside_the_workspace_when_yarn_classic_runs_the_repo", async () => {
  const cwd = await monorepo(
    { private: true, workspaces: ["apps/*", "mobile"], packageManager: "yarn@1.22.22" },
    { "yarn.lock": "", "mobile/package.json": "{}" },
  );
  const root = await readFile(join(cwd, "package.json"), "utf8");
  const run = recorder();
  const { directory, state } = await init({ cwd, yes: true }, { ...quiet, execute: run.execute });
  expect(state.workspace).toBe("standalone");
  expect(relative(cwd, directory)).not.toMatch(/^apps\//);
  expect(await readFile(join(cwd, "package.json"), "utf8")).toBe(root);
  expect(run.calls[0]).toMatchObject({ cwd: directory, command: "install" });
});

it("should_install_only_the_admin_when_it_joins_a_pnpm_workspace", async () => {
  const cwd = await monorepo(
    { private: true, packageManager: "pnpm@10.0.0" },
    { "pnpm-workspace.yaml": "packages:\n  - apps/*\n", "pnpm-lock.yaml": "" },
  );
  const run = recorder();
  const { directory, state } = await init(
    { cwd, yes: true, registerWorkspace: true },
    { ...quiet, execute: run.execute },
  );
  expect(state.workspace).toBe("member");
  expect(relative(cwd, directory)).toBe("apps/admin");
  const install = run.calls.find((call) => call.command === "install")!;
  expect(install.cwd).toBe(cwd);
  const resolved = commandFor("pnpm", "install", install.args);
  expect([resolved.command, ...resolved.args].join(" ")).toContain(
    "install --no-frozen-lockfile --filter admigo-admin...",
  );
});

it("should_focus_the_install_from_the_app_when_yarn_berry_runs_the_workspace", () => {
  const step = installStep(
    { root: "/repo", manager: "yarn@berry", layout: "workspace" },
    "/repo/apps/admin",
    "member",
  );
  expect(step.cwd).toBe("/repo/apps/admin");
  const resolved = commandFor("yarn@berry", "install", step.args);
  expect([resolved.command, ...resolved.args].join(" ")).toBe("yarn workspaces focus");
});

it("should_ignore_the_pnpm_workspace_when_the_user_picks_standalone", async () => {
  const cwd = await monorepo(
    { private: true, packageManager: "pnpm@10.0.0" },
    { "pnpm-workspace.yaml": "packages:\n  - apps/*\n", "pnpm-lock.yaml": "" },
  );
  const yaml = await readFile(join(cwd, "pnpm-workspace.yaml"), "utf8");
  const run = recorder();
  const { directory } = await init(
    { cwd, yes: true, workspace: "standalone" },
    { ...quiet, execute: run.execute },
  );
  expect(await readFile(join(cwd, "pnpm-workspace.yaml"), "utf8")).toBe(yaml);
  const install = run.calls.find((call) => call.command === "install")!;
  expect(install.cwd).toBe(directory);
  expect(install.args).toContain("--ignore-workspace");
});

it("should_not_ask_about_registration_again_when_the_app_was_installed_standalone", async () => {
  const cwd = await monorepo(
    { private: true, workspaces: ["apps/*"], packageManager: "yarn@1.22.22" },
    { "yarn.lock": "" },
  );
  const { directory } = await init({ cwd, yes: true, install: false }, quiet);
  const logs: string[] = [];
  await init(
    { cwd: directory, refresh: true, yes: true, install: false },
    { log: (text) => logs.push(text) },
  );
  expect(logs.join("\n")).not.toMatch(/regist/i);
  expect((await loadApp(directory)).installation.workspace).toBe("standalone");
});

it("should_treat_a_chosen_directory_inside_the_workspace_globs_as_a_member", async () => {
  const cwd = await monorepo(
    { private: true, workspaces: ["admin*"], packageManager: "yarn@1.22.22" },
    { "yarn.lock": "" },
  );
  const run = recorder();
  const { state } = await init(
    { cwd, dir: "admin", yes: true },
    { ...quiet, execute: run.execute },
  );
  expect(state.workspace).toBe("member");
  expect(run.calls[0]).toMatchObject({ cwd, command: "install" });
});

it("should_refuse_standalone_when_the_workspace_globs_cover_the_chosen_directory", async () => {
  const cwd = await monorepo(
    { private: true, workspaces: ["apps/*", "packages/*"], packageManager: "yarn@1.22.22" },
    { "yarn.lock": "" },
  );
  const root = await readFile(join(cwd, "package.json"), "utf8");
  const run = recorder();
  await expect(
    init(
      { cwd, dir: "apps/admigo", yes: true, workspace: "standalone" },
      { ...quiet, execute: run.execute },
    ),
  ).rejects.toThrow(
    'apps/admigo is matched by the workspace pattern "apps/*", so it can only install as a workspace member',
  );
  expect(await readFile(join(cwd, "package.json"), "utf8")).toBe(root);
  expect(await readFile(join(cwd, "yarn.lock"), "utf8")).toBe("");
  expect(run.calls).toEqual([]);
});

it("should_explain_membership_when_the_workspace_globs_cover_the_chosen_directory", async () => {
  const cwd = await monorepo(
    { private: true, workspaces: ["apps/*"], packageManager: "yarn@1.22.22" },
    { "yarn.lock": "" },
  );
  const logs: string[] = [];
  const { state } = await init(
    { cwd, dir: "apps/admigo", yes: true, install: false },
    { log: (text) => logs.push(text) },
  );
  expect(state.workspace).toBe("member");
  expect(logs.join("\n")).toContain(
    'apps/admigo is matched by the workspace pattern "apps/*", so it installs as a workspace member',
  );
});

it("should_refuse_standalone_when_the_interview_moves_the_app_into_the_workspace_globs", async () => {
  const cwd = await monorepo(
    { private: true, workspaces: ["apps/*"], packageManager: "yarn@1.22.22" },
    { "yarn.lock": "" },
  );
  const prompt: Prompter = {
    text: async (message, value) => (message.startsWith("Admin location") ? "apps/admigo" : value),
    select: async (_, choices, initial) => initial ?? choices[0]!.value,
    confirm: async () => false,
    note: () => {},
  };
  await expect(
    init({ cwd, workspace: "standalone", install: false }, { ...quiet, prompt }),
  ).rejects.toThrow('apps/admigo is matched by the workspace pattern "apps/*"');
});
