import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { afterEach, expect, it } from "vitest";
import { undeclaredImports } from "./check-imports.mjs";

const directories = [];

function workspace(files) {
  const cwd = mkdtempSync(join(tmpdir(), "admigo-imports-"));
  directories.push(cwd);
  const all = {
    "package.json": JSON.stringify({ private: true, workspaces: ["packages/*"] }),
    "packages/cli/package.json": JSON.stringify({
      name: "@admigo/cli",
      files: ["dist"],
      dependencies: { "@admigo/core": "1.0.0-beta.0" },
      peerDependencies: { playwright: ">=1" },
    }),
    "packages/example/package.json": JSON.stringify({ name: "example", private: true }),
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
  return cwd;
}

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

it("should_accept_declared_and_own_imports_when_scanning_built_output", () => {
  const cwd = workspace({
    "packages/cli/dist/run.mjs": [
      'import { a } from "@admigo/core/openapi";',
      'export * from "@admigo/cli/operations";',
      'const text = `import { Shell } from "@admigo/ui";`;',
      "const quoted = 'from \"@admigo/ui\"';",
    ].join("\n"),
  });

  expect(undeclaredImports(cwd)).toEqual([]);
});

it.each([
  ["static", 'import { BUILDING_BLOCKS } from "@admigo/ui/catalog";', "run.mjs"],
  ["dynamic", 'await import("@admigo/ui/theme");', "run.mjs"],
  ["side effect", 'import "@admigo/mcp";', "chunk-1.mjs"],
  ["type", 'import { BuildingBlock } from "@admigo/ui/catalog";', "operations.d.mts"],
  ["unscoped", 'import "create-admigo";', "bin.mjs"],
])("should_report_an_undeclared_%s_import", (_kind, source, file) => {
  const cwd = workspace({ [`packages/cli/dist/${file}`]: source });

  const [problem, ...others] = undeclaredImports(cwd);

  expect(others).toEqual([]);
  expect(problem).toMatchObject({ name: "@admigo/cli", file: `packages/cli/dist/${file}` });
  expect(problem.specifier).toMatch(/^(@admigo\/(ui|mcp)|create-admigo)/);
});

it("should_skip_private_packages_and_unpublished_files", () => {
  const cwd = workspace({
    "packages/example/dist/index.js": 'import "@admigo/ui";',
    "packages/cli/test/run.test.ts": 'import "@admigo/ui";',
  });

  expect(undeclaredImports(cwd)).toEqual([]);
});

it("should_find_no_undeclared_internal_imports_in_the_built_packages", () => {
  expect(undeclaredImports(fileURLToPath(new URL("..", import.meta.url)))).toEqual([]);
});
