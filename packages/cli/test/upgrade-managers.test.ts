import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { x } from "tinyexec";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { upgrade } from "../src/commands/upgrade.js";
import { createApp } from "./helpers.js";

const FROM = "1.0.0-beta.0";
const TO = "1.0.0-beta.2";
const INSTALL_TIMEOUT = 120_000;
const NAMES = ["core", "ui", "cli", "mcp"] as const;
const MEMBER = "apps/admin";
const COREPACK = "corepack@0.37.0";
const YARN = "yarn@1.22.22";
const NPM = "npm@11.0.0";
const PNPM = "pnpm@12.18.0";

const ROOTS = {
  yarn: { packageManager: YARN, workspaces: ["apps/*"] },
  npm: { packageManager: NPM, workspaces: ["apps/*"] },
  pnpm: { packageManager: PNPM },
} as const;

let sandbox = "";

beforeAll(async () => {
  sandbox = await mkdtemp(join(tmpdir(), "admigo-managers-"));
  const bin = join(sandbox, "node_modules", ".bin");
  await mkdir(bin, { recursive: true });
  await x(
    "npm",
    [
      "exec",
      "--yes",
      `--package=${COREPACK}`,
      "--",
      "corepack",
      "enable",
      "--install-directory",
      bin,
      "pnpm",
      "yarn",
    ],
    {
      nodeOptions: { env: { ...process.env, npm_config_user_agent: undefined } },
      throwOnError: true,
    },
  );
  vi.stubEnv("COREPACK_ENABLE_DOWNLOAD_PROMPT", "0");
}, INSTALL_TIMEOUT);

afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(sandbox, { recursive: true, force: true });
});

function project() {
  return mkdtemp(join(sandbox, "case-"));
}

type Manager = keyof typeof ROOTS;

async function pack(where: string, name: string, version: string): Promise<void> {
  const source = join(where, "source", name);
  await mkdir(source, { recursive: true });
  const dependencies =
    name === "core" ? {} : { [`@admigo/${name === "mcp" ? "cli" : "core"}`]: version };
  await writeFile(
    join(source, "package.json"),
    JSON.stringify({ name: `@admigo/${name}`, version, main: "index.js", dependencies }),
  );
  await writeFile(join(source, "index.js"), "export {};\n");
  await x("npm", ["pack", "--silent", "--pack-destination", where], {
    nodeOptions: { cwd: source },
    throwOnError: true,
  });
}

async function workspace(manager: Manager) {
  const base = await project();
  const repo = join(base, "repo");
  await mkdir(join(repo, ".git"), { recursive: true });
  await writeFile(
    join(repo, "package.json"),
    JSON.stringify({ name: "repo", private: true, ...ROOTS[manager] }, null, 2),
  );
  if (manager === "pnpm")
    await writeFile(join(repo, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");
  const { directory } = await createApp({ cwd: repo, dir: MEMBER, workspace: "member" });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name: "admigo-admin",
        version: "0.0.0",
        private: true,
        dependencies: { "@admigo/core": FROM, "@admigo/ui": FROM },
        devDependencies: { "@admigo/cli": FROM, "@admigo/mcp": FROM },
      },
      null,
      2,
    ),
  );
  const tarballs = join(base, "tarballs");
  await mkdir(tarballs);
  for (const name of NAMES) await pack(tarballs, name, TO);
  return { repo, directory, tarballs };
}

async function installedVersion(repo: string, directory: string, name: string) {
  for (const where of [directory, repo]) {
    try {
      const manifest = JSON.parse(
        await readFile(join(where, "node_modules/@admigo", name, "package.json"), "utf8"),
      ) as { version: string };
      return manifest.version;
    } catch {
      continue;
    }
  }
  return undefined;
}

it.each(Object.keys(ROOTS) as Manager[])(
  "should_install_local_tarballs_into_a_workspace_member_when_manager_is_%s",
  async (manager) => {
    const { repo, directory, tarballs } = await workspace(manager);

    await upgrade({ dir: directory, from: tarballs, yes: true }, { log: () => undefined });

    const app = JSON.parse(await readFile(join(directory, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(app.dependencies["@admigo/core"]).toBe(`file:../../../tarballs/admigo-core-${TO}.tgz`);
    for (const name of NAMES) expect(await installedVersion(repo, directory, name), name).toBe(TO);
  },
  INSTALL_TIMEOUT,
);

it.each([
  ["yarn", YARN, "package.json"],
  ["npm", NPM, "package.json"],
  ["pnpm", PNPM, "pnpm-workspace.yaml"],
])(
  "should_keep_a_standalone_app_portable_when_manager_is_%s",
  async (_manager, packageManager, pins) => {
    const base = await project();
    const repo = join(base, "repo");
    await mkdir(join(repo, ".git"), { recursive: true });
    const { directory } = await createApp({ cwd: repo, workspace: "standalone" });
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify({
        name: "admigo-admin",
        version: "0.0.0",
        private: true,
        packageManager,
        dependencies: Object.fromEntries(NAMES.map((name) => [`@admigo/${name}`, FROM])),
      }),
    );
    const tarballs = join(repo, "vendor");
    await mkdir(tarballs);
    for (const name of NAMES) await pack(tarballs, name, TO);

    await upgrade({ dir: directory, from: tarballs, yes: true }, { log: () => undefined });

    const { overrides, resolutions } = parse(await readFile(join(directory, pins), "utf8")) as {
      overrides?: Record<string, string>;
      resolutions?: Record<string, string>;
    };
    expect((overrides ?? resolutions)?.["@admigo/core"]).toBe(
      `file:${relative(directory, tarballs)}/admigo-core-${TO}.tgz`,
    );
    for (const file of await readdir(directory))
      if (/^(?:package|pnpm-|yarn\.lock)/.test(file))
        expect(await readFile(join(directory, file), "utf8"), file).not.toContain(base);
    for (const name of NAMES) expect(await installedVersion(repo, directory, name), name).toBe(TO);
  },
  INSTALL_TIMEOUT,
);

it(
  "should_install_from_the_workspace_root_when_a_member_says_it_is_standalone",
  async () => {
    const { repo, directory, tarballs } = await workspace("yarn");
    const config = join(directory, "src/admin.config.ts");
    await writeFile(
      config,
      (await readFile(config, "utf8")).replace(
        /(["']?workspace["']?\s*:\s*)["']member["']/,
        '$1"standalone"',
      ),
    );

    await upgrade({ cwd: directory, from: tarballs, yes: true }, { log: () => undefined });

    const root = JSON.parse(await readFile(join(repo, "package.json"), "utf8")) as {
      resolutions: Record<string, string>;
    };
    expect(root.resolutions["@admigo/core"]).toBe(`file:../tarballs/admigo-core-${TO}.tgz`);
    for (const name of NAMES) expect(await installedVersion(repo, directory, name), name).toBe(TO);
  },
  INSTALL_TIMEOUT,
);
