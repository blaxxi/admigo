import { spawnSync } from "node:child_process";
import { fileURLToPath, URL } from "node:url";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { afterEach, expect, it, vi } from "vitest";
import { checkBeta, syncRegistryManifest } from "./check-beta.mjs";
import { publishBeta } from "./publish-beta.mjs";

const directories = [];
const names = ["@admigo/core", "@admigo/ui", "@admigo/cli", "create-admigo", "@admigo/mcp"];
const registryName = "io.github.blaxxi/admigo";
const fixtureVersion = "1.0.0-beta.0";
const serverPath = "packages/mcp/server.json";

function registryManifest(version) {
  return {
    name: registryName,
    version,
    packages: [{ registryType: "npm", identifier: "@admigo/mcp", version }],
  };
}

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), "admigo-beta-"));
  directories.push(cwd);
  mkdirSync(join(cwd, ".changeset"));
  write(cwd, "package.json", { private: true, workspaces: ["packages/*"] });
  write(cwd, ".changeset/pre.json", {
    mode: "pre",
    tag: "beta",
    initialVersions: {},
    changesets: [],
  });
  for (const name of names) {
    const path = `packages/${name.split("/").at(-1)}`;
    mkdirSync(join(cwd, path), { recursive: true });
    const base = JSON.parse(
      readFileSync(new URL("../packages/core/package.json", import.meta.url)),
    );
    write(cwd, `${path}/package.json`, {
      ...base,
      name,
      version: fixtureVersion,
      dependencies: {},
      repository: { ...base.repository, directory: path },
      ...(name === "@admigo/cli" && {
        types: undefined,
        exports: { "./run": { types: "./dist/run.d.mts", default: "./dist/run.mjs" } },
        bin: { admigo: "./dist/bin.mjs" },
      }),
      ...(name === "create-admigo" && {
        types: undefined,
        exports: undefined,
        bin: { "create-admigo": "./dist/bin.mjs" },
      }),
      ...(name === "@admigo/mcp" && { mcpName: registryName }),
    });
  }
  write(cwd, serverPath, registryManifest(fixtureVersion));
  return cwd;
}

function write(cwd, path, value) {
  writeFileSync(join(cwd, path), JSON.stringify(value));
}

function change(cwd, path, edit) {
  const value = JSON.parse(readFileSync(join(cwd, path)));
  edit(value);
  write(cwd, path, value);
}

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

it("discovers all five public packages without requiring absent workspaces", () => {
  const cwd = fixture();
  expect(
    checkBeta(cwd)
      .map(({ manifest }) => manifest.name)
      .sort(),
  ).toEqual([...names].sort());
  rmSync(join(cwd, "packages/mcp"), { recursive: true });
  expect(checkBeta(cwd)).toHaveLength(4);
});

it.each([
  undefined,
  { types: "./dist/postgrest/index.d.ts" },
  { default: "./dist/postgrest/index.js" },
  { types: "./dist/openapi/index.d.ts", default: "./dist/postgrest/index.js" },
  { types: "./dist/postgrest/index.d.ts", default: "./dist/openapi/index.js" },
])("rejects a missing or misdirected PostgREST export: %j", (entry) => {
  const cwd = fixture();
  change(cwd, "packages/core/package.json", (pkg) => {
    pkg.exports["./postgrest"] = entry;
  });
  expect(() => checkBeta(cwd)).toThrow(/postgrest/);
});

it.each(["1.0.0", "0.0.0", "1.0.0-rc.0", "2.0.0-beta.0", "1.0.0-beta.01"])(
  "rejects unsafe publish version %s",
  (version) => {
    const cwd = fixture();
    change(cwd, "packages/core/package.json", (pkg) => {
      pkg.version = version;
    });
    expect(() => checkBeta(cwd)).toThrow(/version/);
  },
);

it("rejects public packages on different versions", () => {
  const cwd = fixture();
  change(cwd, "packages/mcp/package.json", (pkg) => {
    pkg.version = "1.0.0-beta.1";
  });
  expect(() => checkBeta(cwd)).toThrow(/@admigo\/mcp: invalid version/);
});

it.each(["^1.0.0-beta.0", "~1.0.0-beta.0", "1.0.0-beta.1"])(
  "rejects internal dependency range %s that is not the shared version",
  (range) => {
    const cwd = fixture();
    change(cwd, "packages/mcp/package.json", (pkg) => {
      pkg.dependencies = { "@admigo/cli": range };
    });
    expect(() => checkBeta(cwd)).toThrow(/dependencies.@admigo\/cli/);
  },
);

it.each(["exit", "missing", "alpha"])("rejects prerelease state %s", (state) => {
  const cwd = fixture();
  if (state === "missing") rmSync(join(cwd, ".changeset/pre.json"));
  else
    change(cwd, ".changeset/pre.json", (pre) => {
      if (state === "exit") pre.mode = state;
      else pre.tag = state;
    });
  expect(() => checkBeta(cwd)).toThrow();
});

it("rejects a stable tag or missing provenance before publishing any package", () => {
  const cwd = fixture();
  change(cwd, "packages/ui/package.json", (pkg) => {
    pkg.publishConfig.tag = "latest";
  });
  expect(() => checkBeta(cwd)).toThrow(/tag/);
  change(cwd, "packages/ui/package.json", (pkg) => {
    pkg.publishConfig.tag = "beta";
    pkg.publishConfig.provenance = false;
  });
  expect(() => checkBeta(cwd)).toThrow(/provenance/);
});

const environment = {
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: "blaxxi/admigo",
  GITHUB_REF: "refs/heads/main",
  BETA_RELEASE_ENABLED: "true",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://example.com/oidc",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "test-only",
};

it("refuses publication outside the authorized workflow", () => {
  const run = vi.fn();
  expect(() => publishBeta({ cwd: fixture(), run, env: {} })).toThrow(/workflow/);
  expect(run).not.toHaveBeenCalled();
});

it("publishes explicitly to beta with provenance and emits release tags", () => {
  const run = vi.fn((command, args) => {
    if (command === "npm" && args[0] === "view")
      return { status: 1, stdout: JSON.stringify({ error: { code: "E404" } }) };
    return { status: 0, stdout: "" };
  });
  publishBeta({ cwd: fixture(), run, env: environment });
  const publications = run.mock.calls.filter(
    ([command, args]) => command === "npm" && args[0] === "publish",
  );
  expect(publications).toHaveLength(5);
  for (const [, args] of publications) {
    expect(args).toContain("--provenance");
    expect(args[args.indexOf("--tag") + 1]).toBe("beta");
  }
  expect(
    run.mock.calls.filter(
      ([command, args]) => command === "git" && args[0] === "tag" && args[1] !== "--list",
    ),
  ).toHaveLength(5);
});

it("stops on registry errors and never interprets them as unpublished versions", () => {
  const run = vi.fn(() => ({ status: 1, stdout: JSON.stringify({ error: { code: "E403" } }) }));
  expect(() => publishBeta({ cwd: fixture(), run, env: environment })).toThrow(/registry/);
  expect(run.mock.calls.some(([, args]) => args[0] === "publish")).toBe(false);
});

it("recovers tags after an interrupted publish without republishing versions", () => {
  const run = vi.fn((command, args) => ({
    status: 0,
    stdout: command === "npm" && args[0] === "view" ? '"1.0.0-beta.0"' : "",
  }));
  publishBeta({ cwd: fixture(), run, env: environment });
  expect(run.mock.calls.some(([, args]) => args[0] === "publish")).toBe(false);
  expect(
    run.mock.calls.filter(
      ([command, args]) => command === "git" && args[0] === "tag" && args[1] !== "--list",
    ),
  ).toHaveLength(5);
});

it("recovers missing release notes when a tag was already pushed", () => {
  const run = vi.fn((command, args) => {
    if (command === "npm") return { status: 0, stdout: '"1.0.0-beta.0"' };
    if (command === "gh") return { status: 1, stdout: '{"status":"404"}' };
    return { status: 0, stdout: args[1] === "--list" ? args[2] : "" };
  });
  expect(publishBeta({ cwd: fixture(), run, env: environment })).toHaveLength(5);
  expect(run.mock.calls.some(([, args]) => args[0] === "publish")).toBe(false);
});

it("does not recreate existing release notes", () => {
  const run = vi.fn((command) => ({
    status: 0,
    stdout: command === "npm" ? '"1.0.0-beta.0"' : "existing",
  }));
  expect(publishBeta({ cwd: fixture(), run, env: environment })).toEqual([]);
});

it("should_accept_binary_packages_when_only_the_run_subpath_has_types", () => {
  const cwd = fixture();
  change(cwd, "packages/cli/package.json", (pkg) => {
    delete pkg.types;
    pkg.exports = { "./run": { types: "./dist/run.d.mts", default: "./dist/run.mjs" } };
    pkg.bin = { admigo: "./dist/bin.mjs" };
  });
  change(cwd, "packages/create-admigo/package.json", (pkg) => {
    delete pkg.types;
    delete pkg.exports;
    pkg.bin = { "create-admigo": "./dist/bin.mjs" };
  });
  expect(checkBeta(cwd)).toHaveLength(5);
});

const guard = fileURLToPath(new URL("./release-guard.mjs", import.meta.url));

it("should_refuse_npm_publish_when_run_outside_the_release_workflow", () => {
  const result = spawnSync(process.execPath, [guard], {
    env: { PATH: process.env.PATH },
    encoding: "utf8",
  });

  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(/release workflow/);
});

it("should_allow_npm_publish_when_run_by_the_release_workflow", () => {
  const result = spawnSync(process.execPath, [guard], {
    env: { PATH: process.env.PATH, ...environment },
    encoding: "utf8",
  });

  expect(result.status).toBe(0);
});

it.each([undefined, "node ../../tooling/check-beta.mjs"])(
  "should_reject_a_package_when_its_publish_guard_is_%s",
  (script) => {
    const cwd = fixture();
    change(cwd, "packages/mcp/package.json", (pkg) => {
      pkg.scripts = { ...pkg.scripts, prepublishOnly: script };
    });
    expect(() => checkBeta(cwd)).toThrow(/@admigo\/mcp: invalid prepublishOnly/);
  },
);

it.each(names)("should_reject_a_package_that_does_not_ship_its_changelog: %s", (name) => {
  const cwd = fixture();
  change(cwd, `packages/${name.split("/").at(-1)}/package.json`, (pkg) => {
    pkg.files = pkg.files.filter((file) => file !== "CHANGELOG.md");
  });
  expect(() => checkBeta(cwd)).toThrow(new RegExp(`${name}: invalid files`));
});

it("should_ship_a_changelog_with_every_public_package", () => {
  for (const name of names) {
    const path = new URL(`../packages/${name.split("/").at(-1)}/`, import.meta.url);
    const pkg = JSON.parse(readFileSync(new URL("package.json", path)));
    expect(pkg.files, name).toContain("CHANGELOG.md");
    expect(readFileSync(new URL("CHANGELOG.md", path), "utf8")).toMatch(
      new RegExp(`^# ${name}\\n`),
    );
  }
});

it.each([
  ["version", (server) => (server.version = "1.0.0-beta.1")],
  ["package version", (server) => (server.packages[0].version = "1.0.0-beta.1")],
  ["package identifier", (server) => (server.packages[0].identifier = "@admigo/cli")],
  ["name", (server) => (server.name = "io.github.blaxxi/other")],
])("should_reject_a_registry_manifest_when_its_%s_drifts", (_, edit) => {
  const cwd = fixture();
  change(cwd, serverPath, edit);

  expect(() => checkBeta(cwd)).toThrow(/@admigo\/mcp: invalid server.json/);
});

it("should_reject_the_mcp_package_when_its_registry_name_is_missing", () => {
  const cwd = fixture();
  change(cwd, "packages/mcp/package.json", (pkg) => {
    delete pkg.mcpName;
  });

  expect(() => checkBeta(cwd)).toThrow(/@admigo\/mcp: invalid mcpName/);
});

it("should_reject_the_mcp_package_when_its_registry_manifest_is_missing", () => {
  const cwd = fixture();
  rmSync(join(cwd, serverPath));

  expect(() => checkBeta(cwd)).toThrow(/@admigo\/mcp: invalid server.json/);
});

it("should_move_the_registry_manifest_to_the_mcp_version_when_synced", () => {
  const cwd = fixture();
  const next = "1.0.0-beta.1";
  for (const name of names)
    change(cwd, `packages/${name.split("/").at(-1)}/package.json`, (pkg) => {
      pkg.version = next;
    });

  syncRegistryManifest(cwd);

  expect(JSON.parse(readFileSync(join(cwd, serverPath), "utf8"))).toEqual(registryManifest(next));
  expect(checkBeta(cwd)).toHaveLength(5);
});

it("should_keep_the_committed_registry_manifest_on_the_mcp_version", () => {
  const root = new URL("../", import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL("packages/mcp/package.json", root)));
  const server = JSON.parse(readFileSync(new URL(serverPath, root)));

  expect(pkg.mcpName).toBe(registryName);
  expect(server).toMatchObject({
    name: registryName,
    version: pkg.version,
    packages: [{ registryType: "npm", identifier: pkg.name, version: pkg.version }],
  });
});
