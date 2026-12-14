import { globSync, readFileSync } from "node:fs";
import { URL } from "node:url";
import { expect, it } from "vitest";
import { parse } from "yaml";

const directory = new URL("..", import.meta.url);
const read = (path) => readFileSync(new URL(path, directory), "utf8");
const root = JSON.parse(read("package.json"));
const manifests = globSync(
  root.workspaces.map((pattern) => `${pattern}/package.json`),
  {
    cwd: directory,
  },
).map((path) => ({ path, ...JSON.parse(read(path)) }));

it("keeps the pnpm workspace list aligned with the root manifest", () => {
  expect(root.workspaces.length).toBeGreaterThan(0);
  expect(parse(read("pnpm-workspace.yaml")).packages).toEqual(root.workspaces);
});

it("pins every internal dependency to the exact workspace version", () => {
  const versions = new Map(manifests.map((manifest) => [manifest.name, manifest.version]));

  for (const manifest of manifests) {
    for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
      for (const [name, range] of Object.entries(manifest[field] ?? {})) {
        expect(range).not.toMatch(/^workspace:/);
        if (versions.has(name)) expect(range, `${manifest.name}: ${name}`).toBe(versions.get(name));
      }
    }
  }
});

it.each([
  ["@admigo/cli", "@admigo/core"],
  ["@admigo/mcp", "@admigo/cli"],
  ["create-admigo", "@admigo/cli"],
])("declares in %s the runtime dependencies of the inlined %s", (name, inlined) => {
  const manifest = manifests.find((entry) => entry.name === name);
  const source = manifests.find((entry) => entry.name === inlined);

  expect(manifest.dependencies).toMatchObject(source.dependencies);
});

it("versions every public package together", () => {
  const published = manifests.filter((manifest) => !manifest.private);
  const config = JSON.parse(read(".changeset/config.json"));

  expect(new Set(published.map((manifest) => manifest.version)).size).toBe(1);
  expect(config.fixed).toEqual([["@admigo/*", "create-admigo"]]);
  expect(
    published.every(({ name }) => name === "create-admigo" || name.startsWith("@admigo/")),
  ).toBe(true);
});

it.each(["build", "typecheck"])("includes every workspace %s in the root task", (script) => {
  const tasks = manifests
    .filter((manifest) => manifest.scripts?.[script])
    .map(({ path }) => `./${path.replace(/\/package.json$/, "")}:${script}`);

  expect(root.wireit[script].dependencies.toSorted()).toEqual(tasks.toSorted());
});
