import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { upgrade } from "../src/commands/upgrade.js";
import { exists } from "../src/project/detect.js";
import { resource } from "./config-fixture.js";
import { createApp, project } from "./helpers.js";

const FROM = "1.0.0-beta.0";
const TO = "1.0.0-beta.2";
const CHANGELOG = [
  "# @admigo/core",
  "",
  `## ${TO}`,
  "",
  "### Minor Changes",
  "",
  "- Saved views can be deep-linked.",
  "",
  "  Migration: rename `display.views` to `views` in admin.config.ts.",
  "",
  "## 1.0.0-beta.1",
  "",
  "### Patch Changes",
  "",
  "- Basic auth can keep the sign-in for the tab.",
  "",
  `## ${FROM}`,
  "",
  "- First beta.",
  "",
].join("\n");

const OLD_MAIN = `import { createRoot } from "react-dom/client";
import { App } from "./app";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(<App />);
`;

async function setup() {
  const cwd = await project();
  await mkdir(join(cwd, ".git"));
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ private: true, devDependencies: { "@admigo/mcp": FROM } }, null, 2),
  );
  const { directory } = await createApp({ cwd });
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const name of Object.keys(manifest[group]))
      if (name.startsWith("@admigo/")) manifest[group][name] = FROM;
  await writeFile(join(directory, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const name of ["core", "ui", "cli", "mcp"]) {
    const path = join(directory, "node_modules/@admigo", name);
    await mkdir(path, { recursive: true });
    await writeFile(
      join(path, "package.json"),
      JSON.stringify({ name: `@admigo/${name}`, version: FROM }),
    );
    await writeFile(
      join(path, "CHANGELOG.md"),
      name === "core" ? CHANGELOG : `# @admigo/${name}\n\n## ${TO}\n\n- Faster.\n`,
    );
  }
  await mkdir(join(directory, "node_modules/.vite/deps"), { recursive: true });
  await writeFile(join(directory, "README.md"), "# Admin\n\n**ADMIGO_OPENAPI_README**\n\nRest.\n");
  await writeFile(join(directory, "src/app/main.tsx"), OLD_MAIN);
  return { cwd, directory };
}

function recorder() {
  const calls: { cwd: string; command: string }[] = [];
  return {
    calls,
    execute: async (_manager: string, cwd: string, command: string) => {
      calls.push({ cwd, command });
      return { stdout: "", stderr: "", exitCode: 0 };
    },
  };
}

it("should_move_every_admigo_package_together_and_print_the_migration_notes", async () => {
  const { cwd, directory } = await setup();
  const run = recorder();
  const logs: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: async () => TO },
  );
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const [name, range] of Object.entries(app[group] as Record<string, string>))
      if (name.startsWith("@admigo/")) expect(range, name).toBe(TO);
  const root = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  expect(root.devDependencies["@admigo/mcp"]).toBe(TO);
  expect(run.calls.map((call) => call.cwd).sort()).toEqual([cwd, directory].sort());
  const text = logs.join("\n");
  expect(text).toContain("Migration: rename `display.views` to `views`");
  expect(text).toContain("Basic auth can keep the sign-in for the tab.");
  expect(text).not.toContain("First beta.");
  expect(text).toMatch(/restart your dev server/i);
  expect(await exists(join(directory, "node_modules/.vite"))).toBe(false);
});

it("should_apply_the_config_migrations_to_files_older_versions_generated", async () => {
  const { directory } = await setup();
  await upgrade(
    { dir: directory, yes: true },
    { log: () => {}, execute: recorder().execute, latest: async () => TO },
  );
  expect(await readFile(join(directory, "README.md"), "utf8")).not.toContain("ADMIGO_");
  const main = await readFile(join(directory, "src/app/main.tsx"), "utf8");
  expect(main).toContain("import.meta.hot");
  expect(main).not.toMatch(/createRoot\(root\)\.render/);
});

it("should_change_nothing_when_dry_run_is_set", async () => {
  const { directory } = await setup();
  const before = await readFile(join(directory, "package.json"), "utf8");
  const run = recorder();
  const logs: string[] = [];
  await upgrade(
    { dir: directory, dryRun: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: async () => TO },
  );
  expect(await readFile(join(directory, "package.json"), "utf8")).toBe(before);
  expect(run.calls).toEqual([]);
  expect(logs.join("\n")).toContain(`${FROM} -> ${TO}`);
});

it("should_say_so_when_the_app_is_already_current", async () => {
  const { directory } = await setup();
  const run = recorder();
  const logs: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: async () => FROM },
  );
  expect(run.calls).toEqual([]);
  expect(logs.join("\n")).toContain(`already on ${FROM}`);
});

const PINNED = "1.0.0-beta.2-local.one.19";
const LATEST = "1.0.0-beta.2-local.two.1";

async function installed(directory: string, version: string) {
  for (const name of ["core", "ui", "cli", "mcp"])
    await writeFile(
      join(directory, "node_modules/@admigo", name, "package.json"),
      JSON.stringify({ name: `@admigo/${name}`, version }),
    );
}

async function pinned(cwd: string, directory: string, version: string) {
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const name of Object.keys(manifest[group]))
      if (name.startsWith("@admigo/")) manifest[group][name] = version;
  await writeFile(join(directory, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ private: true, devDependencies: { "@admigo/mcp": version } }, null, 2),
  );
}

it("should_install_the_exact_version_given_with_to_when_another_prerelease_is_installed", async () => {
  const { cwd, directory } = await setup();
  await installed(directory, PINNED);
  await pinned(cwd, directory, LATEST);
  const run = recorder();
  const logs: string[] = [];

  const result = await upgrade(
    { dir: directory, to: LATEST, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: noRegistry },
  );

  expect(result).toEqual({ from: PINNED, to: LATEST, upgraded: true });
  expect(run.calls.filter((call) => call.command === "install")).not.toEqual([]);
  expect(logs.join("\n")).not.toContain("nothing to upgrade");
});

it("should_note_a_downgrade_and_install_it_when_to_is_older", async () => {
  const { directory } = await setup();
  await installed(directory, TO);
  const run = recorder();
  const logs: string[] = [];

  const result = await upgrade(
    { dir: directory, to: FROM, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: noRegistry },
  );

  expect(result).toEqual({ from: TO, to: FROM, upgraded: true });
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  expect(app.dependencies["@admigo/core"]).toBe(FROM);
  expect(logs.join("\n")).toContain(`${FROM} is older than the installed ${TO}`);
});

it("should_say_so_when_to_names_the_installed_version", async () => {
  const { directory } = await setup();
  const run = recorder();
  const logs: string[] = [];

  await upgrade(
    { dir: directory, to: FROM, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: noRegistry },
  );

  expect(run.calls).toEqual([]);
  expect(logs.join("\n")).toContain(`already on ${FROM}`);
});

it("should_move_registry_ranges_and_drop_local_tarball_overrides", async () => {
  const { cwd, directory } = await setup();
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  manifest.overrides = {
    "@admigo/core": "file:../tarballs/admigo-core.tgz",
    "@admigo/ui": { ".": "file:../tarballs/admigo-ui.tgz" },
    "@admigo/mcp": "^1.0.0",
    react: "19.3.1",
  };
  manifest.resolutions = { "**/@admigo/core": "file:../tarballs/admigo-core.tgz" };
  manifest.pnpm = { overrides: { "@admigo/cli@<2": "file:../tarballs/admigo-cli.tgz" } };
  await writeFile(join(directory, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(
    join(cwd, "pnpm-workspace.yaml"),
    "packages:\n  - admin\noverrides:\n  '@admigo/mcp': file:./admigo-mcp.tgz\n  lodash: 4.17.21\n",
  );
  const logs: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => TO },
  );
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  expect(app.dependencies["@admigo/ui"]).toBe(TO);
  expect(app.overrides).toEqual({ "@admigo/mcp": TO, react: "19.3.1" });
  expect(app).not.toHaveProperty("resolutions");
  expect(app).not.toHaveProperty("pnpm");
  expect(await readFile(join(cwd, "pnpm-workspace.yaml"), "utf8")).toBe(
    "packages:\n  - admin\noverrides:\n  lodash: 4.17.21\n",
  );
  expect(logs.join("\n")).toContain(
    "admin/package.json overrides: @admigo/core file:../tarballs/admigo-core.tgz dropped: the registry version replaces the local tarball",
  );
});

it("should_restore_the_overrides_when_the_install_fails", async () => {
  const { cwd, directory } = await setup();
  const yaml = "packages:\n  - admin\noverrides:\n  '@admigo/mcp': file:./admigo-mcp.tgz\n";
  await writeFile(join(cwd, "pnpm-workspace.yaml"), yaml);
  await expect(
    upgrade(
      { dir: directory, yes: true },
      {
        log: () => {},
        latest: async () => TO,
        execute: async () => {
          throw new Error("EOVERRIDE");
        },
      },
    ),
  ).rejects.toThrow("EOVERRIDE");
  expect(await readFile(join(cwd, "pnpm-workspace.yaml"), "utf8")).toBe(yaml);
});

it("should_say_the_notes_are_missing_when_the_build_has_no_changelog_entry", async () => {
  const { directory } = await setup();
  const build = "1.0.0-beta.3-dev.1";
  const logs: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => build },
  );
  expect(logs).toContain(
    `Release notes are not available for ${build}: its changelogs have no entry for it (a build from unreleased sources).`,
  );
});

it("should_upgrade_when_the_config_already_uses_settings_of_the_new_version", async () => {
  const { directory } = await setup();
  const path = join(directory, "src/admin.config.ts");
  const config = await readFile(path, "utf8");
  await writeFile(
    path,
    config.replace(
      /export const overrides: ConfigOverrides = \{\};/,
      "export const overrides = { resources: { orders: { settingFromTheNextVersion: true } } } as unknown as ConfigOverrides;",
    ),
  );
  const run = recorder();
  await upgrade(
    { dir: directory, yes: true },
    { log: () => undefined, execute: run.execute, latest: async () => TO },
  );
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  expect(app.dependencies["@admigo/ui"]).toBe(TO);
});

async function tarballs(where: string, version: string) {
  await mkdir(where, { recursive: true });
  for (const name of ["core", "ui", "cli", "mcp"])
    await writeFile(join(where, `admigo-${name}-${version}.tgz`), "");
  return where;
}

async function localApp(version: string) {
  const { cwd, directory } = await setup();
  const packed = await tarballs(join(cwd, "tarballs"), version);
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const name of Object.keys(manifest[group]))
      if (name.startsWith("@admigo/"))
        manifest[group][name] = `file:../tarballs/admigo-${name.slice(8)}-${version}.tgz`;
  await writeFile(join(directory, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify(
      {
        private: true,
        devDependencies: { "@admigo/mcp": `file:./tarballs/admigo-mcp-${version}.tgz` },
      },
      null,
      2,
    ),
  );
  return { cwd, directory, packed };
}

const noRegistry = async (): Promise<string> => {
  throw new Error("the registry must not be asked");
};

it("should_reinstall_rebuilt_tarballs_given_with_from_when_the_version_is_unchanged", async () => {
  const { cwd, directory, packed } = await localApp(FROM);
  const before = await readFile(join(directory, "package.json"), "utf8");
  await writeFile(
    join(directory, "package-lock.json"),
    JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "": { name: "admin" },
        "node_modules/@admigo/core": { version: FROM, integrity: "sha512-stale" },
        "node_modules/@admigo/ui": { version: FROM, integrity: "sha512-stale" },
        "node_modules/react": { version: "19.3.1", integrity: "sha512-kept" },
      },
    }),
  );
  const run = recorder();
  const logs: string[] = [];
  const result = await upgrade(
    { dir: directory, from: packed, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: noRegistry },
  );
  expect(result).toEqual({ from: FROM, to: FROM, upgraded: true });
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  expect(app).toMatchObject(JSON.parse(before));
  expect(app.overrides["@admigo/core"]).toBe(`file:../tarballs/admigo-core-${FROM}.tgz`);
  expect(JSON.parse(await readFile(join(cwd, "package.json"), "utf8")).devDependencies).toEqual({
    "@admigo/mcp": `file:./tarballs/admigo-mcp-${FROM}.tgz`,
  });
  const lock = JSON.parse(await readFile(join(directory, "package-lock.json"), "utf8"));
  expect(Object.keys(lock.packages)).toEqual(["", "node_modules/react"]);
  expect(run.calls.map((call) => call.command)).toContain("install");
  expect(await exists(join(directory, "node_modules/.vite"))).toBe(false);
  const text = logs.join("\n");
  expect(text).toContain(
    `admin/package.json: @admigo/ui file:../tarballs/admigo-ui-${FROM}.tgz (local tarball, reinstalled)`,
  );
  expect(text).toMatch(/restart your dev server/i);
});

it("should_move_local_tarball_specs_to_the_newest_release_when_neither_to_nor_from_is_given", async () => {
  const { cwd, directory } = await localApp(FROM);
  const asked: string[] = [];
  const result = await upgrade(
    { dir: directory, yes: true },
    {
      log: () => {},
      execute: recorder().execute,
      latest: async (_manager, _cwd, tag) => {
        asked.push(tag);
        return TO;
      },
    },
  );
  expect(result).toEqual({ from: FROM, to: TO, upgraded: true });
  expect(asked).toEqual(["beta"]);
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const [name, range] of Object.entries(app[group] as Record<string, string>))
      if (name.startsWith("@admigo/")) expect(range, name).toBe(TO);
  const root = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  expect(root.devDependencies["@admigo/mcp"]).toBe(TO);
});

it("should_point_every_admigo_package_at_the_tarballs_given_with_from", async () => {
  const { cwd, directory } = await setup();
  const packed = await tarballs(join(cwd, "next"), TO);
  const logs: string[] = [];
  const result = await upgrade(
    { dir: directory, from: packed, yes: true },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: noRegistry },
  );
  expect(result).toEqual({ from: FROM, to: TO, upgraded: true });
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const [name, range] of Object.entries(app[group] as Record<string, string>))
      if (name.startsWith("@admigo/"))
        expect(range, name).toBe(`file:../next/admigo-${name.slice(8)}-${TO}.tgz`);
  const root = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  expect(root.devDependencies["@admigo/mcp"]).toBe(`file:./next/admigo-mcp-${TO}.tgz`);
  expect(logs.join("\n")).toContain(
    `admin/package.json: @admigo/core ${FROM} -> file:../next/admigo-core-${TO}.tgz`,
  );
  expect(logs.join("\n")).toContain("Migration: rename `display.views` to `views`");
});

it("should_take_single_tarball_paths_with_from_and_keep_the_rest_in_the_registry", async () => {
  const { cwd, directory } = await setup();
  const packed = await tarballs(join(cwd, "next"), TO);
  await upgrade(
    {
      dir: directory,
      from: `${join(packed, `admigo-ui-${TO}.tgz`)},${join(packed, `admigo-core-${TO}.tgz`)}`,
      yes: true,
    },
    { log: () => {}, execute: recorder().execute, latest: noRegistry },
  );
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  expect(app.dependencies["@admigo/ui"]).toBe(`file:../next/admigo-ui-${TO}.tgz`);
  expect(app.dependencies["@admigo/core"]).toBe(`file:../next/admigo-core-${TO}.tgz`);
  expect(app.devDependencies["@admigo/cli"]).toBe(TO);
});

it("should_refuse_a_path_given_as_the_target_version", async () => {
  const { cwd, directory } = await setup();
  const packed = await tarballs(join(cwd, "next"), TO);
  const before = await readFile(join(directory, "package.json"), "utf8");
  await expect(
    upgrade(
      { dir: directory, to: packed, yes: true },
      { log: () => {}, execute: recorder().execute, latest: noRegistry },
    ),
  ).rejects.toThrow(
    `--to takes a version such as 1.2.0; pass --from ${packed} to install local tarballs.`,
  );
  expect(await readFile(join(directory, "package.json"), "utf8")).toBe(before);
});

it("should_drop_the_yarn_classic_lock_and_cache_entries_of_local_tarballs", async () => {
  const { cwd, directory } = await localApp(FROM);
  const root = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ ...root, packageManager: "yarn@1.22.22", workspaces: ["admin"] }, null, 2),
  );
  const spec = `file:../tarballs/admigo-core-${FROM}.tgz`;
  const lock = [
    "# yarn lockfile v1",
    "",
    "",
    `"@admigo/core@${spec}":`,
    `  version "${FROM}"`,
    `  resolved "${spec}#0123"`,
    "",
    "react@19.3.1:",
    '  version "19.3.1"',
    "",
  ].join("\n");
  await writeFile(join(cwd, "yarn.lock"), lock);
  const cache = join(cwd, "yarn-cache");
  const stale = join(cache, ".tmp", createHash("md5").update(spec).digest("hex"));
  await mkdir(stale, { recursive: true });
  const calls: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    {
      log: () => {},
      latest: async () => TO,
      execute: async (_manager, _cwd, command, args = []) => {
        calls.push([command, ...args].join(" "));
        return { stdout: command === "agent" ? `${cache}\n` : "", stderr: "", exitCode: 0 };
      },
    },
  );
  const text = await readFile(join(cwd, "yarn.lock"), "utf8");
  expect(text).not.toContain("@admigo/core");
  expect(text).toContain("react@19.3.1:");
  expect(await exists(stale)).toBe(false);
  expect(await exists(dirname(stale))).toBe(true);
  expect(calls).toContain("agent cache dir");
});

it("should_drop_bun_lock_entries_of_local_tarballs", async () => {
  const { cwd, directory } = await localApp(FROM);
  const root = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ ...root, packageManager: "bun@1.3.12" }),
  );
  await writeFile(
    join(cwd, "bun.lock"),
    `{\n  "lockfileVersion": 1,\n  "packages": {\n    "@admigo/mcp": ["@admigo/mcp@./tarballs/admigo-mcp-${FROM}.tgz", {}, "sha512-stale"],\n    "react": ["react@19.3.1", "", {}, "sha512-kept"],\n  },\n}\n`,
  );
  await upgrade(
    { dir: directory, yes: true },
    { log: () => {}, execute: recorder().execute, latest: async () => TO },
  );
  const text = await readFile(join(cwd, "bun.lock"), "utf8");
  expect(text).not.toContain("@admigo/mcp");
  expect(text).toContain('"react": ["react@19.3.1"');
});

const VENDORED = "1.0.0-beta.2-dg.farego.3";
const RELEASED = "1.0.0-beta.0";

async function vendoredApp() {
  const { cwd, directory } = await setup();
  await installed(directory, VENDORED);
  const vendor = join(cwd, "vendor/admigo");
  await tarballs(vendor, VENDORED);
  const spec = (name: string) => `file:../vendor/admigo/admigo-${name}-${VENDORED}.tgz`;
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const name of Object.keys(manifest[group]))
      if (name.startsWith("@admigo/")) manifest[group][name] = spec(name.slice(8));
  manifest.packageManager = "yarn@1.22.22";
  manifest.resolutions = {
    ...Object.fromEntries(
      ["core", "ui", "cli", "mcp"].map((name) => [`@admigo/${name}`, spec(name)]),
    ),
    react: "19.3.1",
  };
  await writeFile(join(directory, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(join(cwd, "package.json"), JSON.stringify({ private: true }, null, 2));
  await writeFile(
    join(directory, "yarn.lock"),
    [
      "# yarn lockfile v1",
      "",
      "",
      `"@admigo/core@${spec("core")}":`,
      `  version "${VENDORED}"`,
      `  resolved "${spec("core")}#0123"`,
      "",
      "react@19.3.1:",
      '  version "19.3.1"',
      "",
    ].join("\n"),
  );
  return { cwd, directory, spec };
}

it("should_move_a_vendored_tarball_app_to_the_registry_version_given_with_to", async () => {
  const { directory } = await vendoredApp();
  const run = recorder();
  const logs: string[] = [];

  const result = await upgrade(
    { dir: directory, to: RELEASED, yes: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: noRegistry },
  );

  expect(result).toEqual({ from: VENDORED, to: RELEASED, upgraded: true });
  const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
  for (const group of ["dependencies", "devDependencies"])
    for (const [name, range] of Object.entries(app[group] as Record<string, string>))
      if (name.startsWith("@admigo/")) expect(range, name).toBe(RELEASED);
  expect(app.resolutions).toEqual({ react: "19.3.1" });
  const lock = await readFile(join(directory, "yarn.lock"), "utf8");
  expect(lock).not.toContain("@admigo/core");
  expect(lock).toContain("react@19.3.1:");
  expect(run.calls.map((call) => call.command)).toContain("install");
  expect(logs.join("\n")).toContain(`${RELEASED} is older than the installed ${VENDORED}`);
});

it("should_plan_the_move_from_the_local_tarball_to_the_registry_on_a_dry_run", async () => {
  const { directory, spec } = await vendoredApp();
  const before = await readFile(join(directory, "package.json"), "utf8");
  const run = recorder();
  const logs: string[] = [];

  await upgrade(
    { dir: directory, to: RELEASED, dryRun: true },
    { log: (text) => logs.push(text), execute: run.execute, latest: noRegistry },
  );

  expect(await readFile(join(directory, "package.json"), "utf8")).toBe(before);
  expect(run.calls).toEqual([]);
  const text = logs.join("\n");
  expect(text).not.toContain("reinstalled");
  expect(text).toContain(
    `admin/package.json: @admigo/core ${spec("core")} -> ${RELEASED} (from the local tarball to the registry)`,
  );
  expect(text).toContain(
    `admin/package.json resolutions: @admigo/ui ${spec("ui")} dropped: the registry version replaces the local tarball`,
  );
});

it("should_wait_for_confirmation_before_moving_a_vendored_app_to_an_older_release", async () => {
  const { directory } = await vendoredApp();
  const before = await readFile(join(directory, "package.json"), "utf8");
  const run = recorder();
  const questions: string[] = [];

  const result = await upgrade(
    { dir: directory, to: RELEASED },
    {
      log: () => {},
      execute: run.execute,
      latest: noRegistry,
      prompt: {
        text: async (_message, value) => value,
        select: async (_message, _options, initialValue) => initialValue ?? "keep",
        confirm: async (question) => {
          questions.push(question);
          return false;
        },
        note: () => {},
      },
    },
  );

  expect(result.upgraded).toBe(false);
  expect(questions).toEqual([`Upgrade Admigo to ${RELEASED}?`]);
  expect(await readFile(join(directory, "package.json"), "utf8")).toBe(before);
  expect(run.calls).toEqual([]);
});

it("should_write_absolute_root_pins_only_where_they_resolve_from_the_dependents", async () => {
  const { cwd, directory } = await setup();
  const packed = await tarballs(join(cwd, "next"), TO);
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({
      private: true,
      devDependencies: { "@admigo/mcp": "file:/old/admigo-mcp.tgz" },
      overrides: { "@admigo/core": "file:./old/admigo-core.tgz" },
      resolutions: { "@admigo/ui": "file:/old/admigo-ui.tgz" },
    }),
  );
  await upgrade(
    { dir: directory, from: packed, yes: true },
    { log: () => {}, execute: recorder().execute, latest: noRegistry },
  );
  const root = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  expect(root.devDependencies["@admigo/mcp"]).toBe(`file:${join(packed, `admigo-mcp-${TO}.tgz`)}`);
  expect(root.overrides["@admigo/core"]).toBe(`file:${join(packed, `admigo-core-${TO}.tgz`)}`);
  expect(root.resolutions["@admigo/ui"]).toBe(`file:./next/admigo-ui-${TO}.tgz`);
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

const PROBED_PORTS = 10;
const LOOPBACK = ["127.0.0.1", "::1"];
const ABSENT_FAMILY = new Set(["EADDRNOTAVAIL", "EAFNOSUPPORT"]);

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

function forbidden(_request: IncomingMessage, response: ServerResponse) {
  response.writeHead(403).end();
}

function manifestOf(directory: string): Handler {
  const manifest = join(directory, "package.json");
  return (request, response) => {
    if (request.url !== `/@fs${pathToFileURL(manifest).pathname}`) {
      forbidden(request, response);
      return;
    }
    void readFile(manifest).then((body) => response.end(body));
  };
}

function bind(server: Server, port: number, host: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE") resolve(false);
      else if (ABSENT_FAMILY.has(error.code ?? "")) resolve(true);
      else reject(error);
    });
    server.listen(port, host, () => resolve(true));
  });
}

async function portWindow(size = PROBED_PORTS) {
  const handlers = new Map<number, Handler>();
  for (;;) {
    const first = await freePort();
    const servers: Server[] = [];
    const close = async () => {
      await Promise.all(
        servers
          .filter((server) => server.listening)
          .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
      );
    };
    let owned = first + size <= 65536;
    for (let port = first; owned && port < first + size; port += 1)
      for (const host of LOOPBACK) {
        const server = createHttpServer((request, response) =>
          (handlers.get(port) ?? forbidden)(request, response),
        );
        servers.push(server);
        owned = owned && (await bind(server, port, host));
      }
    if (owned)
      return {
        first,
        serve: (port: number, directory: string) => handlers.set(port, manifestOf(directory)),
        close,
      };
    await close();
  }
}

async function servedOn(directory: string, port: number) {
  const path = join(directory, "vite.config.ts");
  const config = await readFile(path, "utf8");
  await writeFile(path, config.replace(/port: [^,\n]+/, `port: Number(env.PORT ?? ${port})`));
}

async function upgradeLogs(directory: string): Promise<string> {
  const logs: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => TO },
  );
  return logs.join("\n");
}

it("should_name_a_dev_server_still_running_on_the_app_port_after_an_upgrade", async () => {
  const { directory } = await setup();
  const ports = await portWindow();
  ports.serve(ports.first, directory);
  await servedOn(directory, ports.first);

  const text = await upgradeLogs(directory).finally(ports.close);

  expect(text).toContain(
    `A dev server is running on :${String(ports.first)} and still serves the old packages; restart it.`,
  );
  expect(text).toMatch(/^Restart your dev server/m);
});

it("should_still_ask_for_a_restart_when_no_dev_server_answers", async () => {
  const { directory } = await setup();
  const ports = await portWindow();
  await servedOn(directory, ports.first);

  const text = await upgradeLogs(directory).finally(ports.close);

  expect(text).not.toContain("A dev server is running");
  expect(text).toMatch(/^Restart your dev server/m);
});

it("should_read_the_dev_server_port_from_the_env_files", async () => {
  const { directory } = await setup();
  const ports = await portWindow(2 * PROBED_PORTS);
  const served = ports.first + PROBED_PORTS;
  ports.serve(served, directory);
  await servedOn(directory, ports.first);
  await writeFile(join(directory, ".env.local"), `PORT=${String(served)}\n`);

  const text = await upgradeLogs(directory).finally(ports.close);

  expect(text).toContain(`A dev server is running on :${String(served)}`);
});

it("should_not_name_another_app_that_answers_on_the_same_port", async () => {
  const { directory } = await setup();
  const ports = await portWindow();
  ports.serve(ports.first, join(directory, "../another"));
  await servedOn(directory, ports.first);

  const text = await upgradeLogs(directory).finally(ports.close);

  expect(text).not.toContain("A dev server is running");
  expect(text).toMatch(/^Restart your dev server/m);
});

it("should_find_the_dev_server_when_its_port_was_taken_and_it_moved_up", async () => {
  const { directory } = await setup();
  const ports = await portWindow();
  ports.serve(ports.first + 1, directory);
  await servedOn(directory, ports.first);

  const text = await upgradeLogs(directory).finally(ports.close);

  expect(text).toContain(`A dev server is running on :${String(ports.first + 1)}`);
});

const MENU = `export const display = {
  navigation: [
    { label: "People", items: ["users", "trips", "invites"] },
    { label: "Data", items: ["cars"] },
  ],
};
`;

async function withMenu(navigation = MENU) {
  const app = await setup();
  const names = ["users", "trips", "invites", "cars", "orders"];
  await writeFile(
    join(app.directory, "src/admin.generated.ts"),
    `export const generated = ${JSON.stringify({
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: names.map((name) => resource(name, ["id", "name", "tripId"])),
      operations: [],
    })};\n`,
  );
  const config = join(app.directory, "src/admin.config.ts");
  const text = await readFile(config, "utf8");
  const roles = {
    invites: { role: "child", parent: { resource: "trips", field: "tripId" } },
    cars: { role: "monitor" },
  };
  await writeFile(
    config,
    text.replace(
      /export const overrides[\s\S]*?(?=export const restOptions)/,
      `export const overrides = { resources: ${JSON.stringify(roles)} };\n`,
    ),
  );
  const menu = join(app.directory, "src/app/display.ts");
  await writeFile(menu, navigation);
  return { ...app, menu };
}

it("should_rewrite_the_menu_from_roles_when_the_agent_passes_the_navigation_choice", async () => {
  const { directory, menu } = await withMenu();

  await upgrade(
    { dir: directory, yes: true, navigation: "rewrite" },
    { log: () => {}, execute: recorder().execute, latest: async () => TO },
  );

  const after = await readFile(menu, "utf8");
  expect(after).toContain('items: ["users", "trips"]');
  expect(after).not.toContain("cars");
});

it("should_write_the_rewritten_menu_when_every_group_keeps_an_entry", async () => {
  const { directory, menu } = await withMenu(`export const display = {
  navigation: [
    { label: "People", items: ["users", "trips", "invites"] },
    { label: "Ops", items: ["orders", "cars"] },
  ],
};
`);
  const logs: string[] = [];

  await upgrade(
    { dir: directory, yes: true, navigation: "rewrite" },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => TO },
  );

  const after = await readFile(menu, "utf8");
  expect(after).toContain('{ label: "People", items: ["users", "trips"] }');
  expect(after).toContain('{ label: "Ops", items: ["orders"] }');
  expect(logs.join("\n")).toContain("menu rewritten from roles");
});

it("should_keep_the_menu_and_name_the_navigation_flag_when_no_choice_is_given", async () => {
  const { directory, menu } = await withMenu();
  const logs: string[] = [];

  await upgrade(
    { dir: directory, yes: true },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => TO },
  );

  expect(await readFile(menu, "utf8")).toBe(MENU);
  expect(logs.join("\n")).toContain('"invites" belongs inside "trips"');
  expect(logs.join("\n")).toContain("admigo upgrade --navigation rewrite");
});

it("should_fix_the_menu_even_when_admigo_is_already_current", async () => {
  const { directory, menu } = await withMenu();

  await upgrade(
    { dir: directory, yes: true, navigation: "drop" },
    { log: () => {}, execute: recorder().execute, latest: async () => FROM },
  );

  expect(await readFile(menu, "utf8")).not.toContain("navigation");
});

it("should_show_the_menu_diff_and_change_nothing_on_a_dry_run", async () => {
  const { directory, menu } = await withMenu();
  const logs: string[] = [];

  await upgrade(
    { dir: directory, dryRun: true, navigation: "rewrite" },
    { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => TO },
  );

  expect(await readFile(menu, "utf8")).toBe(MENU);
  expect(logs.join("\n")).toContain('-    { label: "Data", items: ["cars"] },');
});

const FOLLOWING = `export const display = {
  navigation: [
    { label: "People", items: ["users", "trips"] },
    { label: "Ops", items: ["orders"] },
  ],
};
`;

it.each([
  ["rewrite", false],
  ["drop", false],
  ["rewrite", true],
] as const)(
  "should_say_the_menu_follows_the_roles_when_navigation_%s_meets_a_compliant_menu_and_dry_run_is_%s",
  async (navigation, dryRun) => {
    const { directory, menu } = await withMenu(FOLLOWING);
    const logs: string[] = [];

    await upgrade(
      { dir: directory, yes: true, navigation, dryRun },
      { log: (text) => logs.push(text), execute: recorder().execute, latest: async () => TO },
    );

    expect(await readFile(menu, "utf8")).toBe(FOLLOWING);
    expect(logs.join("\n")).toContain(
      "display.navigation in src/app/display.ts already follows the roles: nothing to change.",
    );
    expect(logs.join("\n")).not.toContain("breaks the menu rules");
  },
);

it("should_ask_how_to_fix_the_menu_when_someone_answers", async () => {
  const { directory, menu } = await withMenu();
  const asked: string[] = [];

  await upgrade(
    { dir: directory },
    {
      log: () => {},
      execute: recorder().execute,
      latest: async () => TO,
      prompt: {
        text: async (_message, value) => value,
        select: async (message) => {
          asked.push(message);
          return "drop";
        },
        confirm: async () => true,
        note: () => {},
      },
    },
  );

  expect(asked).toHaveLength(1);
  expect(await readFile(menu, "utf8")).not.toContain("navigation");
});

const OLD_SHIM =
  '@SETLOCAL\r\n@SET "NODE_PATH=C:\\app\\node_modules\\.pnpm\\@admigo+cli@1.0.0-beta.0\\node_modules"\r\nnode "%~dp0\\..\\@admigo\\cli\\dist\\bin.mjs" %*\r\n';
const NEW_SHIM = OLD_SHIM.replace("1.0.0-beta.0", "1.0.0-beta.2_typescript@6.0.3");

async function upgradeWithShim(platform: NodeJS.Platform) {
  const { directory } = await setup();
  const shim = join(directory, "node_modules/.bin/admigo.cmd");
  await mkdir(dirname(shim), { recursive: true });
  await writeFile(shim, OLD_SHIM);
  const deferred: { path: string; text: string }[] = [];
  const duringInstall: string[] = [];
  await upgrade(
    { dir: directory, yes: true },
    {
      log: () => {},
      latest: async () => TO,
      platform,
      deferWrite: (path, text) => {
        deferred.push({ path, text });
      },
      execute: async () => {
        await writeFile(shim, NEW_SHIM);
        duringInstall.push(await readFile(shim, "utf8"));
        return { stdout: "", stderr: "", exitCode: 0 };
      },
    },
  );
  return { shim, deferred, duringInstall };
}

it("should_leave_the_running_windows_launcher_as_it_was_and_write_the_new_one_after_exit", async () => {
  const { shim, deferred } = await upgradeWithShim("win32");

  expect(await readFile(shim, "utf8")).toBe(OLD_SHIM);
  expect(deferred).toEqual([{ path: shim, text: NEW_SHIM }]);
});

it("should_keep_the_installed_launcher_when_the_platform_is_not_windows", async () => {
  const { shim, deferred } = await upgradeWithShim("linux");

  expect(await readFile(shim, "utf8")).toBe(NEW_SHIM);
  expect(deferred).toEqual([]);
});
