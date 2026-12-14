import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadApp } from "../src/config/load.js";
import { init } from "../src/commands/init.js";
import { inferMapping } from "../src/sources/mapping.js";
import { laravel } from "../src/sources/recipes/laravel.js";
import { project } from "./helpers.js";

const INVENTORY_HINT = "Inventory exports its schema with inventory export";

function recipeModule(marker: string) {
  return `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(marker)}, "ran");
export default {
  name: "inventory",
  patterns: ["*.inventory"],
  extract: () => [],
  mapping: { filter: { param: "{field}", ops: { eq: "" }, opStyle: "suffix", arraySeparator: "," }, sort: { param: "sort", descPrefix: "-", separator: "," }, page: { kind: "offset", pageParam: "page", perPageParam: "per_page" }, response: { itemsPath: "inventory" } },
  collection: "array",
  adminDirectory: "inventory-admin",
  auth: { sessionPreset: "betterAuth" },
  emptyHints: () => [${JSON.stringify(INVENTORY_HINT)}],
};
`;
}

async function ran(marker: string): Promise<boolean> {
  return access(marker).then(
    () => true,
    () => false,
  );
}

it("should_apply_every_convention_when_a_backend_is_one_recipe_file", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "inventory.ts"), recipeModule(join(cwd, "ran.txt")));
  const logs: string[] = [];

  const result = await init(
    { cwd, source: "code", recipe: "./inventory.ts", yes: true, install: false },
    { log: (message) => logs.push(message) },
  );

  expect(result.directory).toBe(join(cwd, "inventory-admin"));
  expect(logs.join("\n")).toContain(INVENTORY_HINT);
  expect(result.state.source.collection).toBe("array");
  const app = await loadApp(result.directory);
  expect(app.restOptions).toMatchObject({ mapping: { response: { itemsPath: "inventory" } } });
  expect(await readFile(join(result.directory, "src/app/auth.ts"), "utf8")).toContain(
    'preset: "betterAuth"',
  );
});

it("should_keep_workspace_placement_when_a_recipe_has_a_directory_default", async () => {
  const cwd = await project();
  await writeFile(join(cwd, "inventory.ts"), recipeModule(join(cwd, "ran.txt")));
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ private: true, packageManager: "pnpm@12.18.0" }),
  );
  await writeFile(join(cwd, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");

  const result = await init(
    {
      cwd,
      source: "code",
      recipe: "./inventory.ts",
      yes: true,
      install: false,
      registerWorkspace: true,
    },
    { log: () => {} },
  );

  expect(result.directory).toBe(join(cwd, "apps/admin"));
});

it("should_not_run_a_recipe_module_when_it_lies_outside_the_project", async () => {
  const outside = await project();
  const cwd = join(await project(), "app");
  await mkdir(cwd);
  const marker = join(outside, "ran.txt");
  await writeFile(join(outside, "inventory.ts"), recipeModule(marker));

  const act = init(
    { cwd, source: "code", recipe: join(outside, "inventory.ts"), yes: true, install: false },
    { log: () => {} },
  );

  await expect(act).rejects.toThrow("Recipe modules must be inside the project.");
  expect(await ran(marker)).toBe(false);
});

it("should_check_the_source_before_running_a_recipe_module", async () => {
  const cwd = await project();
  const marker = join(cwd, "ran.txt");
  await writeFile(join(cwd, "inventory.ts"), recipeModule(marker));
  const refused = new Error("Use a local source snapshot");

  const act = init(
    { cwd, source: "code", recipe: "./inventory.ts", yes: true, install: false },
    {
      log: () => {},
      checkSource: async () => {
        throw refused;
      },
    },
  );

  await expect(act).rejects.toBe(refused);
  expect(await ran(marker)).toBe(false);
});

it("should_use_the_selected_recipe_mapping_when_it_recognizes_the_openapi_document", async () => {
  const cwd = await project();
  await writeFile(
    join(cwd, "inventory.ts"),
    `export default {
  name: "inventory",
  patterns: ["*.inventory"],
  extract: () => [],
  inferMapping: (document) =>
    document.info.title === "Inventory"
      ? { filter: { param: "{field}", ops: { eq: "" }, opStyle: "suffix", arraySeparator: "," }, sort: { param: "order", descPrefix: "-", separator: "," }, page: { kind: "offset", pageParam: "page", perPageParam: "size" }, response: { itemsPath: "items" } }
      : undefined,
};
`,
  );
  await writeFile(
    join(cwd, "openapi.json"),
    JSON.stringify({ openapi: "3.1.0", info: { title: "Inventory", version: "1" }, paths: {} }),
  );

  const result = await init(
    {
      cwd,
      source: "openapi",
      input: "openapi.json",
      recipe: "./inventory.ts",
      yes: true,
      install: false,
    },
    { log: () => {} },
  );

  const app = await loadApp(result.directory);
  expect(app.restOptions).toMatchObject({ mapping: { sort: { param: "order" } } });
});

describe("malformed schemas", () => {
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a number", 42],
    ["a string", "openapi: 3.0.0"],
    ["an array", []],
    ["an object without paths", { openapi: "3.0.0" }],
  ])("should_infer_the_generic_mapping_when_the_schema_is_%s", (_, document) => {
    expect(() => inferMapping(document)).not.toThrow();
    expect(laravel.inferMapping?.(document)).toBeUndefined();
  });
});
