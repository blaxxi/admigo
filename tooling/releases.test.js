import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, it } from "vitest";

const root = new URL("..", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve("@changesets/cli/package.json")), "bin.js");
const checkBeta = new URL("check-beta.mjs", import.meta.url);
const serverPath = "packages/mcp/server.json";

it.each(["@admigo/core", "@admigo/mcp"])(
  "versions every public package with %s and pins internal ranges",
  (changed) => {
    const directory = mkdtempSync(join(tmpdir(), "admigo-release-"));
    const manifest = read("package.json");
    const paths = globSync(
      manifest.workspaces.map((pattern) => `${pattern}/package.json`),
      {
        cwd: root,
      },
    );

    try {
      for (const path of ["package.json", ...paths]) {
        mkdirSync(dirname(join(directory, path)), { recursive: true });
        writeFileSync(join(directory, path), JSON.stringify(read(path)));
      }
      mkdirSync(join(directory, ".changeset"));
      writeFileSync(
        join(directory, ".changeset/config.json"),
        JSON.stringify({ ...read(".changeset/config.json"), changelog: false }),
      );
      writeFileSync(
        join(directory, ".changeset/core.md"),
        `---\n"${changed}": patch\n---\n\nUpdate a package.\n`,
      );

      execFileSync(process.execPath, [cli, "version"], { cwd: directory, stdio: "pipe" });

      const packages = paths.map((path) => JSON.parse(readFileSync(join(directory, path), "utf8")));
      const versions = new Map(packages.map((pkg) => [pkg.name, pkg.version]));
      const core = versions.get("@admigo/core");
      expect(core).not.toBe(read("packages/core/package.json").version);
      expect(packages.filter((pkg) => !pkg.private).map((pkg) => pkg.version)).toEqual(
        packages.filter((pkg) => !pkg.private).map(() => core),
      );
      for (const pkg of packages) {
        for (const field of ["dependencies", "devDependencies"]) {
          for (const [name, range] of Object.entries(pkg[field] ?? {})) {
            if (versions.has(name)) expect(range, `${pkg.name}: ${name}`).toBe(versions.get(name));
          }
        }
      }
      for (const path of paths) {
        const before = read(path);
        if (before.private && before.dependencies?.["@admigo/core"]) {
          expect(versions.get(before.name)).not.toBe(before.version);
        }
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
  30_000,
);

it("advances every public package to the next shared beta from one change", () => {
  const directory = mkdtempSync(join(tmpdir(), "admigo-next-beta-"));
  const paths = globSync(
    read("package.json").workspaces.map((path) => `${path}/package.json`),
    { cwd: root },
  );
  const current = read("packages/core/package.json").version;
  const next = current.replace(/\d+$/, (number) => String(Number(number) + 1));
  try {
    for (const path of ["package.json", serverPath, ...paths]) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), readFileSync(new URL(path, root)));
    }
    mkdirSync(join(directory, ".changeset"));
    writeFileSync(
      join(directory, ".changeset/config.json"),
      JSON.stringify({ ...read(".changeset/config.json"), changelog: false }),
    );
    writeFileSync(
      join(directory, ".changeset/pre.json"),
      JSON.stringify(read(".changeset/pre.json")),
    );
    writeFileSync(
      join(directory, ".changeset/next.md"),
      `---\n"@admigo/core": patch\n---\n\nUpdate a package.\n`,
    );
    execFileSync(process.execPath, [cli, "version"], { cwd: directory, stdio: "pipe" });
    execFileSync(process.execPath, [fileURLToPath(checkBeta), "--sync"], {
      cwd: directory,
      stdio: "pipe",
    });
    const server = JSON.parse(readFileSync(join(directory, serverPath), "utf8"));
    expect(server.version).toBe(next);
    expect(server.packages.map((entry) => entry.version)).toEqual([next]);
    const packages = paths
      .map((path) => JSON.parse(readFileSync(join(directory, path), "utf8")))
      .filter((pkg) => !pkg.private);
    expect(packages).toHaveLength(5);
    for (const pkg of packages) {
      expect(pkg.version, pkg.name).toBe(next);
      for (const [name, range] of Object.entries(pkg.dependencies ?? {}))
        if (name.startsWith("@admigo/")) expect(range, `${pkg.name}: ${name}`).toBe(next);
    }
    const core = JSON.parse(readFileSync(join(directory, "packages/core/package.json")));
    expect(core.exports["./postgrest"]).toEqual({
      types: "./dist/postgrest/index.d.ts",
      default: "./dist/postgrest/index.js",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 30_000);

it("should_sync_the_registry_manifest_after_changesets_versions_packages", () => {
  const steps = read("package.json").scripts["release:version"].split(" && ");

  expect(steps.indexOf("node tooling/check-beta.mjs --sync")).toBe(
    steps.indexOf("changeset version") + 1,
  );
});
