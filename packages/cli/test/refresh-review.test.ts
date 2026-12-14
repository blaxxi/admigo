import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { format, resolveConfig } from "prettier";
import { expect, it, vi } from "vitest";
import { init } from "../src/commands/init.js";
import type { Prompter } from "../src/interview/run.js";
import { loadApp } from "../src/config/load.js";
import { createApp, project, quiet } from "./helpers.js";

function spec(fields: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const item = { type: "object", properties: { id: { type: "integer" }, ...fields } };
  const json = (schema: unknown) => ({
    "200": { description: "ok", content: { "application/json": { schema } } },
  });
  return JSON.stringify({
    openapi: "3.0.0",
    info: { title: "Products", version: "1" },
    paths: {
      "/products": {
        get: { operationId: "products.index", responses: json({ type: "array", items: item }) },
      },
      "/products/{id}": {
        get: {
          operationId: "products.show",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          responses: json(item),
        },
      },
      ...extra,
    },
  });
}

const BEFORE = spec({
  name: { type: "string" },
  catalog_id: { type: "integer" },
  image_url: { type: "string" },
});
const AFTER = spec({ name: { type: "string" }, vendor_id: { type: "integer" } });
const SELLER = {
  type: "object",
  properties: { id: { type: "integer" }, name: { type: "string" } },
};
const SELLERS = {
  "/sellers": {
    get: {
      operationId: "sellers.index",
      responses: {
        "200": {
          description: "ok",
          content: { "application/json": { schema: { type: "array", items: SELLER } } },
        },
      },
    },
  },
  "/sellers/{id}": {
    get: {
      operationId: "sellers.show",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      responses: {
        "200": { description: "ok", content: { "application/json": { schema: SELLER } } },
      },
    },
  },
};

async function app(overrides: string) {
  const cwd = await project();
  const schema = join(cwd, "openapi.json");
  await writeFile(schema, BEFORE);
  const { directory } = await createApp({ cwd, source: "openapi", input: schema });
  const config = join(directory, "src/admin.config.ts");
  await writeFile(
    config,
    (await readFile(config, "utf8")).replace(
      "export const overrides: ConfigOverrides = {};",
      `export const overrides: ConfigOverrides = ${overrides};`,
    ),
  );
  return { cwd, schema, directory, config };
}

const RENAMED_OVERRIDE =
  '{ resources: { products: { fields: { catalog_id: { label: "Catalog id" } } } } }';

function answering(confirm: (message: string) => boolean): Prompter {
  return {
    text: async (_, value) => value,
    select: async (_, options) => options[0]!.value,
    confirm: async (message) => confirm(message),
    note: () => {},
  };
}

it("should_only_report_when_refresh_runs_without_yes_or_a_terminal", async () => {
  const { schema, directory, config } = await app(RENAMED_OVERRIDE);
  await writeFile(schema, AFTER);
  const before = await readFile(join(directory, "src/admin.generated.ts"), "utf8");
  const logs: string[] = [];
  await init({ cwd: directory, refresh: true }, { log: (text) => logs.push(text) });
  expect(await readFile(join(directory, "src/admin.generated.ts"), "utf8")).toBe(before);
  const text = logs.join("\n");
  expect(text).toContain("products: -image_url, catalog_id -> vendor_id");
  expect(text).toContain("products.fields.catalog_id: renamed to vendor_id");
  expect(text).toContain("--yes");
  expect(text).not.toMatch(/^@@|^Index: /m);
  expect(await readFile(config, "utf8")).toContain("catalog_id");
});

it("should_write_nothing_when_dry_run_is_set_even_with_yes", async () => {
  const { schema, directory } = await app("{}");
  await writeFile(schema, AFTER);
  const before = await readFile(join(directory, "src/admin.generated.ts"), "utf8");
  await init({ cwd: directory, refresh: true, yes: true, dryRun: true }, quiet);
  expect(await readFile(join(directory, "src/admin.generated.ts"), "utf8")).toBe(before);
});

it("should_rewrite_renamed_fields_in_overrides_and_keep_the_project_format_when_applied", async () => {
  const { schema, directory, config } = await app(RENAMED_OVERRIDE);
  await writeFile(schema, AFTER);
  const execute = vi.fn(async () => ({ stdout: "", stderr: "", exitCode: 0 }));
  await init({ cwd: directory, refresh: true, yes: true }, { ...quiet, execute });
  const text = await readFile(config, "utf8");
  expect(text).toContain("vendor_id");
  expect(text).not.toContain("catalog_id");
  const options = (await resolveConfig(config)) ?? {};
  expect(await format(text, { ...options, filepath: config })).toBe(text);
  expect(execute).not.toHaveBeenCalled();
  expect((await loadApp(directory)).installation.source.input).toBe("openapi.json");
});

it("should_fail_after_applying_when_overrides_name_a_removed_field", async () => {
  const { schema, directory } = await app(
    '{ resources: { products: { fields: { image_url: { label: "Cover" } } } } }',
  );
  await writeFile(schema, AFTER);
  await expect(init({ cwd: directory, refresh: true, yes: true }, quiet)).rejects.toMatchObject({
    code: "validation_failed",
    diagnostics: [expect.stringContaining("image_url")],
  });
  expect(await readFile(join(directory, "src/admin.generated.ts"), "utf8")).toContain("vendor_id");
});

it("should_ask_before_adding_a_new_resource_and_exclude_it_when_declined", async () => {
  const { schema, directory } = await app("{}");
  await writeFile(schema, spec({ name: { type: "string" } }, SELLERS));
  const asked: string[] = [];
  await init(
    { cwd: directory, refresh: true },
    {
      ...quiet,
      prompt: answering((message) => {
        asked.push(message);
        return !message.includes("sellers") && !/install/i.test(message);
      }),
    },
  );
  expect(asked.some((message) => message.includes("sellers"))).toBe(true);
  expect(asked.some((message) => /install/i.test(message))).toBe(true);
  const app2 = await loadApp(directory);
  expect(app2.resolved.resources.map((resource) => resource.name)).not.toContain("sellers");
});

it("should_name_the_source_and_the_snapshot_when_refreshing", async () => {
  const { directory } = await app("{}");
  const logs: string[] = [];
  await init({ cwd: directory, refresh: true, yes: true }, { log: (text) => logs.push(text) });
  expect(logs.join("\n")).toContain("Source schema: openapi.json");
  expect(logs.join("\n")).toContain("generated snapshot");
});

it("should_report_regenerated_metadata_changes_on_a_dry_run_when_the_schema_is_the_same", async () => {
  const { directory } = await app("{}");
  const file = join(directory, "src/admin.generated.ts");
  const before = (await readFile(file, "utf8")).replace('label: "Name"', 'label: "Title"');
  await writeFile(file, before);
  const logs: string[] = [];
  await init(
    { cwd: directory, refresh: true, yes: true, dryRun: true },
    { log: (text) => logs.push(text) },
  );
  expect(logs).toContain(
    "Schema unchanged, but regenerated metadata differs (applying rewrites src/admin.generated.ts): fields.label changed on 1 field in 1 resource.",
  );
  expect(await readFile(file, "utf8")).toBe(before);
});

const REVIEWS = {
  "/products/{id}/reviews": {
    get: {
      operationId: "products.reviews",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      responses: {
        "200": {
          description: "ok",
          content: { "application/json": { schema: { type: "array", items: SELLER } } },
        },
      },
    },
  },
};

it("should_report_only_real_orphans_and_role_notes_from_the_overrides_on_refresh", async () => {
  const { schema, directory } = await app(
    '{ resources: { sellers: { role: "monitor" }, "products-reviews": { role: "entity" } } }',
  );
  const buyers = JSON.parse(JSON.stringify(SELLERS).replaceAll("seller", "buyer")) as object;
  await writeFile(
    schema,
    spec({ name: { type: "string" } }, { ...SELLERS, ...buyers, ...REVIEWS }),
  );
  await writeFile(
    join(directory, "src/app/display.ts"),
    'export const display = { navigation: [{ label: "Catalog", items: ["products"] }] };\n',
  );
  const logs: string[] = [];

  await init(
    { cwd: directory, refresh: true, yes: true, dryRun: true },
    { log: (text) => logs.push(text) },
  );

  const text = logs.join("\n");
  expect(text).toContain(
    "Not in display.navigation (shown ungrouped):\n  buyers (src/app/display.ts)\nDry run",
  );
  expect(text).not.toMatch(/^ {2}sellers \(/m);
  expect(text).not.toContain("products-reviews opens inside");
});
