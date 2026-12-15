import { existsSync, globSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { publishGuard } from "./release-guard.mjs";

export const releaseNames = [
  "@admigo/core",
  "@admigo/ui",
  "@admigo/cli",
  "create-admigo",
  "@admigo/mcp",
];
const keywords = [
  "admin",
  "admin-panel",
  "dashboard",
  "back-office",
  "crud",
  "openapi",
  "graphql",
  "postgrest",
  "mcp",
  "shadcn",
  "react",
];
const betaVersion = /^1\.0\.0-beta\.(0|[1-9]\d*)$/;
const registryName = "io.github.blaxxi/admigo";
const registryPackage = "@admigo/mcp";
const registryManifestPath = (cwd, path) => join(cwd, path, "server.json");

export function publicPackages(cwd) {
  const root = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
  return globSync(
    root.workspaces.map((path) => `${path}/package.json`),
    { cwd },
  )
    .map((path) => ({
      path: path.replace(/\/package.json$/, ""),
      manifest: JSON.parse(readFileSync(join(cwd, path), "utf8")),
    }))
    .filter(({ manifest }) => !manifest.private)
    .sort((a, b) => releaseNames.indexOf(a.manifest.name) - releaseNames.indexOf(b.manifest.name));
}

function readRegistryManifest(cwd, path) {
  const file = registryManifestPath(cwd, path);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
}

function matchesRegistryManifest(server, pkg) {
  return (
    server?.name === registryName &&
    server.version === pkg.version &&
    server.packages?.length === 1 &&
    server.packages[0].identifier === pkg.name &&
    server.packages[0].version === pkg.version
  );
}

export function syncRegistryManifest(cwd) {
  const registry = publicPackages(cwd).find(({ manifest }) => manifest.name === registryPackage);
  if (!registry) return;
  const { version } = registry.manifest;
  const server = readRegistryManifest(cwd, registry.path);
  const synced = {
    ...server,
    version,
    packages: server.packages.map((entry) => ({ ...entry, version })),
  };
  writeFileSync(registryManifestPath(cwd, registry.path), `${JSON.stringify(synced, null, 2)}\n`);
}

export function checkBeta(cwd) {
  const pre = JSON.parse(readFileSync(join(cwd, ".changeset/pre.json"), "utf8"));
  if (pre.mode !== "pre" || pre.tag !== "beta")
    throw new Error("Release requires active beta prerelease mode");
  const packages = publicPackages(cwd);
  if (!packages.length) throw new Error("No public packages found");
  const version = packages[0].manifest.version;
  for (const { path, manifest: pkg } of packages) {
    const require = (condition, field) => {
      if (!condition) throw new Error(`${pkg.name}: invalid ${field}`);
    };
    require(releaseNames.includes(pkg.name), "package name");
    require(betaVersion.test(pkg.version) &&
      pkg.version === version, "version (expected the shared 1.0.0-beta.N)");
    require(pkg.description?.startsWith(
      "Admin panel your AI agent installs for any existing API",
    ), "description");
    require(keywords.every((keyword) => pkg.keywords?.includes(keyword)), "keywords");
    require(pkg.homepage === "https://admigo.dev", "homepage");
    require(pkg.bugs?.url === "https://github.com/blaxxi/admigo/issues", "bugs");
    require(pkg.repository?.url === "git+https://github.com/blaxxi/admigo.git" &&
      pkg.repository.type === "git" &&
      pkg.repository.directory === path, "repository");
    require(pkg.license === "MIT", "license");
    require(pkg.scripts?.prepublishOnly === publishGuard, "prepublishOnly");
    require(pkg.publishConfig?.access === "public", "access");
    require(pkg.publishConfig?.tag === "beta", "tag");
    require(pkg.publishConfig?.provenance === true, "provenance");
    require(pkg.publishConfig?.registry === "https://registry.npmjs.org", "registry");
    require(pkg.files?.includes("dist") &&
      pkg.files.includes("LICENSE") &&
      pkg.files.includes("README.md") &&
      pkg.files.includes("CHANGELOG.md"), "files");
    if (pkg.name === "@admigo/cli" || pkg.name === "create-admigo") {
      const executable = pkg.name === "@admigo/cli" ? "admigo" : "create-admigo";
      require(pkg.bin?.[executable] === "./dist/bin.mjs", "bin");
      require(!pkg.types && !pkg.exports?.["."], "binary package root");
      if (pkg.name === "@admigo/cli")
        require(pkg.exports?.["./run"]?.types === "./dist/run.d.mts" &&
          pkg.exports["./run"].default === "./dist/run.mjs", "run export");
      else require(!pkg.exports, "binary package exports");
    } else
      require(pkg.exports?.["."]?.types && pkg.types === pkg.exports["."].types, "types/exports");
    if (pkg.name === "@admigo/core")
      require(pkg.exports?.["./postgrest"]?.types === "./dist/postgrest/index.d.ts" &&
        pkg.exports["./postgrest"].default === "./dist/postgrest/index.js", "postgrest export");
    if (pkg.name === registryPackage) {
      require(pkg.mcpName === registryName, "mcpName");
      require(matchesRegistryManifest(readRegistryManifest(cwd, path), pkg), "server.json");
    }
    require(pkg.sideEffects === false || Array.isArray(pkg.sideEffects), "sideEffects");
    require(pkg.engines?.node === ">=24", "engines");
    for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
      for (const [name, range] of Object.entries(pkg[field] ?? {})) {
        const dependency = packages.find(({ manifest }) => manifest.name === name);
        if (dependency) require(range === dependency.manifest.version, `${field}.${name}`);
      }
    }
  }
  return packages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--sync")) syncRegistryManifest(process.cwd());
  const packages = checkBeta(process.cwd());
  process.stdout.write(`Beta release policy passed for ${packages.length} packages.\n`);
}
