import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { loadApp, writeInstallation } from "../src/config/load.js";
import { createApp } from "./config-fixture.js";

it("should_return_a_config_diff_when_installation_changes_preserve_overrides", async () => {
  const { directory, installation } = await createApp();
  const patch = await writeInstallation(directory, { ...installation, auth: "bearer" });
  expect(patch).toContain("src/admin.config.ts");
  expect(patch).toMatch(/^-.*auth.*cookie/m);
  expect(patch).toMatch(/^\+.*auth.*bearer/m);
  const app = await loadApp(directory);
  expect(app.installation.auth).toBe("bearer");
  expect(app.overrides.exclude).toEqual(["internal"]);
});

it("should_keep_config_text_when_installation_is_unchanged", async () => {
  const { directory, installation } = await createApp();
  const path = join(directory, "src/admin.config.ts");
  const before = await readFile(path, "utf8");
  expect(await writeInstallation(directory, installation)).toBe("");
  expect(await readFile(path, "utf8")).toBe(before);
});

it("should_refresh_adapter_metadata_when_postgrest_primary_keys_change", async () => {
  const { directory, installation } = await createApp({
    source: { kind: "postgrest", baseUrl: "http://localhost:8000", input: "schema.json" },
  });
  const path = join(directory, "src/admin.config.ts");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "export const restOptions = {};",
      'import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";\nexport const restOptions = { count: "estimated", resources: { items: { primaryKey: ["id"], select: "id,title" }, removed: { primaryKey: ["id"] } } } satisfies PostgrestAdapterOptions;',
    ),
  );
  const patch = await writeInstallation(directory, installation, {
    resources: { items: { primaryKey: ["uuid"] } },
  });
  expect(patch).toContain("uuid");
  const app = await loadApp(directory);
  expect(app.restOptions).toEqual({
    count: "estimated",
    resources: { items: { primaryKey: ["uuid"], select: "id,title" } },
  });
  expect(app.overrides.exclude).toEqual(["internal"]);
});

it("should_preserve_adapter_functions_when_postgrest_metadata_is_refreshed", async () => {
  const { directory, installation } = await createApp({
    source: { kind: "postgrest", baseUrl: "http://localhost:8000", input: "schema.json" },
  });
  const path = join(directory, "src/admin.config.ts");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "export const restOptions = {};",
      'export const restOptions = { headers: () => ({ "x-tenant": "support" }), resources: { items: { primaryKey: ["id"] } } };',
    ),
  );
  await writeInstallation(directory, installation, {
    resources: { items: { primaryKey: ["uuid"] } },
  });
  const app = await loadApp(directory);
  expect(await app.restOptions.headers?.()).toEqual({ "x-tenant": "support" });
  expect((app.restOptions as PostgrestAdapterOptions).resources?.items).toEqual({
    primaryKey: ["uuid"],
  });
});
