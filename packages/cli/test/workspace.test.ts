import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { detectProject } from "../src/project/detect.js";
import { registerWorkspace } from "../src/project/workspace.js";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
async function project(manifest: string, yaml?: string) {
  const root = await mkdtemp(join(tmpdir(), "admigo-workspace-"));
  dirs.push(root);
  await writeFile(join(root, "package.json"), manifest);
  if (yaml) await writeFile(join(root, "pnpm-workspace.yaml"), yaml);
  return detectProject(root, null);
}

it("should_preserve_manifest_when_confirmation_is_absent", async () => {
  const before = '{\n\t"workspaces": ["packages/*"]\n}\n';
  const context = await project(before);
  await registerWorkspace(context, join(context.root, "apps/admin"));
  expect(await readFile(join(context.root, "package.json"), "utf8")).toBe(before);
});
it.each(["\t", "    "])("should_preserve_indentation_when_confirmed_%s", async (indent) => {
  const before = `{\n${indent}"name": "project",\n${indent}"workspaces": [\n${indent}${indent}"packages/*"\n${indent}]\n}\n`;
  const context = await project(before);
  const logs: string[] = [];
  await registerWorkspace(context, join(context.root, "apps/admin"), {
    confirm: async () => true,
    log: (text) => logs.push(text),
  });
  const after = await readFile(join(context.root, "package.json"), "utf8");
  expect(after).toBe(
    before.replace('"packages/*"', `"packages/*",\n${indent}${indent}"apps/admin"`),
  );
  expect(logs.join("\n")).toContain("+");
});
it.each([false, true])("should_skip_covered_path_when_pnpm_is_%s", async (pnpm) => {
  const before = '{"workspaces":["apps/*"]}\n';
  const yaml = "packages:\n    - apps/*\n";
  const context = await project(before, pnpm ? yaml : undefined);
  await registerWorkspace(context, join(context.root, "apps/admin"), {
    confirm: async () => {
      throw new Error("Unnecessary confirmation");
    },
  });
  expect(await readFile(join(context.root, "package.json"), "utf8")).toBe(before);
  if (pnpm) expect(await readFile(join(context.root, "pnpm-workspace.yaml"), "utf8")).toBe(yaml);
});
it("should_keep_standalone_manifest_when_nx_has_no_package_workspaces", async () => {
  const before = '{"name":"project"}\n';
  const context = await project(before);
  await writeFile(join(context.root, "nx.json"), '{"projects":{}}');
  await registerWorkspace(
    await detectProject(context.root, null),
    join(context.root, "apps/admin"),
    { confirm: async () => true },
  );
  expect(await readFile(join(context.root, "package.json"), "utf8")).toBe(before);
});
it("should_restore_workspace_when_rollback_is_requested", async () => {
  const before = '{"workspaces":["packages/*"]}\n';
  const context = await project(before);
  const rollback = await registerWorkspace(context, join(context.root, "apps/admin"), {
    confirm: async () => true,
    log: () => {},
  });
  if (typeof rollback === "function") await rollback();
  expect(await readFile(join(context.root, "package.json"), "utf8")).toBe(before);
});

it("should_preserve_unrelated_yaml_bytes_when_registering_an_app", async () => {
  const before = 'packages:\r\n  - packages/*\r\n\r\noverrides: {react: "^19",   zod: "^4"}\r\n';
  const context = await project("{}\n", before);
  await registerWorkspace(context, join(context.root, "apps/admin"), {
    confirm: async () => true,
    log: () => {},
  });
  expect(await readFile(join(context.root, "pnpm-workspace.yaml"), "utf8")).toBe(
    before.replace("  - packages/*\r\n", '  - packages/*\r\n  - "apps/admin"\r\n'),
  );
});

it("should_reuse_separator_when_yaml_flow_sequence_has_trailing_comma", async () => {
  const context = await project("{}\n", "packages: [packages/*,]\n");
  await registerWorkspace(context, join(context.root, "apps/admin"), {
    confirm: async () => true,
    log: () => {},
  });
  const { parse } = await import("yaml");
  expect(parse(await readFile(join(context.root, "pnpm-workspace.yaml"), "utf8"))).toEqual({
    packages: ["packages/*", "apps/admin"],
  });
});
