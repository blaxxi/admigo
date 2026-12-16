import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { defaults } from "../src/interview/state.js";
import { renderApp } from "../src/generation/render.js";
import { extendOrval } from "../src/generation/orval.js";
import { migrateApp } from "../src/config/migrations.js";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const binarySpec = {
  openapi: "3.1.0",
  info: { title: "Files", version: "1" },
  paths: {
    "/attachments/{id}": {
      get: {
        operationId: "showAttachment",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
        responses: {
          "200": {
            description: "The file",
            content: { "image/jpeg": { schema: { type: ["string", "null"] } } },
          },
        },
      },
    },
  },
};

async function app() {
  const dir = await mkdtemp(join(import.meta.dirname, "../.generated-orval-"));
  dirs.push(dir);
  const state = defaults("admin", "http://localhost:8000");
  state.source.kind = "openapi";
  const files = await renderApp({
    state,
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [],
      operations: [],
    },
    projectRoot: dir,
    directory: dir,
  });
  files["openapi.json"] = JSON.stringify(binarySpec);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  await extendOrval(dir);
  await symlink(join(import.meta.dirname, "../node_modules"), join(dir, "node_modules"));
  return dir;
}

it("should_mock_binary_responses_as_blobs_when_the_schema_types_them_as_strings", async () => {
  const dir = await app();
  const { generate } = await import("orval");
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await generate(join(dir, "orval.config.ts"), dir);
  } finally {
    process.chdir(cwd);
  }
  const mocks = await readFile(join(dir, "src/shared/api/admin.faker.ts"), "utf8");
  expect(mocks).toMatch(/getShowAttachmentResponseMock = \(\): Blob => \(?new Blob/);
});

it("should_add_the_binary_transformer_when_extending_an_existing_orval_config", async () => {
  const dir = await mkdtemp(join(import.meta.dirname, "../.generated-orval-"));
  dirs.push(dir);
  await writeFile(
    join(dir, "orval.config.ts"),
    'import { defineConfig } from "orval";\nexport default defineConfig({ existing: { input: "./old.json", output: "./old.ts" } });\n',
  );
  const written: Record<string, string> = {};
  await extendOrval(dir, async (path, text) => {
    written[path] = text;
  });
  expect(written[join(dir, "orval.config.ts")]).toContain("binary-responses");
  expect(written[join(dir, "scripts/binary-responses.ts")]).toContain("format");
});

const account = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    email: { type: "string" },
    website: { type: ["string", "null"] },
    created_at: { type: "string" },
    balance: { type: "number" },
    title: { type: "object", properties: { en: { type: "string" } } },
  },
  required: ["id", "name", "email", "website", "created_at", "balance", "title"],
};

const accountsSpec = {
  openapi: "3.1.0",
  info: { title: "Accounts", version: "1" },
  paths: {
    "/accounts": {
      get: {
        operationId: "listAccounts",
        responses: {
          "200": {
            description: "Accounts",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    data: { type: "array", items: { $ref: "#/components/schemas/Account" } },
                    meta: {
                      type: "object",
                      properties: { total: { type: "integer" }, per_page: { type: "integer" } },
                      required: ["total", "per_page"],
                    },
                  },
                  required: ["data", "meta"],
                },
              },
            },
          },
        },
      },
    },
    "/plans": {
      get: {
        operationId: "listPlans",
        responses: {
          "200": {
            description: "Plans",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { title: { type: "string" } },
                    required: ["title"],
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  components: { schemas: { Account: account } },
};

async function generatedDir(spec: unknown): Promise<string> {
  const dir = await app();
  await writeFile(join(dir, "openapi.json"), JSON.stringify(spec));
  const { generate } = await import("orval");
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    await generate(join(dir, "orval.config.ts"), dir);
  } finally {
    process.chdir(cwd);
  }
  return dir;
}

async function generatedMocks(spec: unknown): Promise<string> {
  return readFile(join(await generatedDir(spec), MOCKS), "utf8");
}

const NEAR = 48;
const MOCKS = "src/shared/api/admin.faker.ts";
const DRAWS = 20;
const MAX_MOCK_NUMBER = 500;

function fakes(mocks: string, field: string, call: string): boolean {
  const escaped = call.replaceAll(/[.()[\]{}]/g, "\\$&").replaceAll(" ", "\\s*");
  return new RegExp(`\\b${field}: [^\\n]{0,${NEAR}}?${escaped}`).test(mocks);
}

it("should_keep_mocked_totals_and_amounts_in_a_small_realistic_range", async () => {
  const mocks = await generatedMocks(accountsSpec);

  for (const field of ["total", "per_page", "id"])
    expect(fakes(mocks, field, "faker.number.int({ min: 0, max: 500 })")).toBe(true);
  expect(
    fakes(mocks, "balance", "faker.number.float({ min: 0, max: 500, fractionDigits: 2 })"),
  ).toBe(true);
});

it("should_fake_strings_by_their_field_name_only_where_the_field_is_always_a_string", async () => {
  const mocks = await generatedMocks(accountsSpec);

  expect(fakes(mocks, "name", "faker.person.fullName()")).toBe(true);
  expect(fakes(mocks, "email", "faker.internet.email()")).toBe(true);
  expect(fakes(mocks, "website", "faker.internet.url()")).toBe(true);
  expect(fakes(mocks, "created_at", "faker.date.recent(")).toBe(true);
  expect(mocks).not.toContain("faker.lorem.sentence");
});

it("should_add_the_mock_values_when_extending_an_existing_orval_config", async () => {
  const dir = await mkdtemp(join(import.meta.dirname, "../.generated-orval-"));
  dirs.push(dir);
  await writeFile(
    join(dir, "orval.config.ts"),
    'import { defineConfig } from "orval";\nexport default defineConfig({ existing: { input: "./old.json", output: "./old.ts" } });\n',
  );
  const written: Record<string, string> = {};
  await extendOrval(dir, async (path, text) => {
    written[path] = text;
  });

  expect(written[join(dir, "orval.config.ts")]).toMatch(
    /import \{ mockValues \} from "\.\/scripts\/mock-values"/,
  );
  expect(written[join(dir, "orval.config.ts")]).toContain("...mockValues");
  expect(written[join(dir, "scripts/mock-values.ts")]).toContain("numberMax");
});

it("should_migrate_an_older_orval_config_to_the_mock_values", async () => {
  const dir = await mkdtemp(join(import.meta.dirname, "../.generated-orval-"));
  dirs.push(dir);
  await writeFile(
    join(dir, "orval.config.ts"),
    [
      'import { defineConfig } from "orval";',
      "export default defineConfig({",
      '  admigoTypes: { input: { target: "./openapi.json", override: { transformer: "./scripts/binary-responses.ts" } },',
      '    output: { target: "./src/shared/api/admin.ts", mock: true, override: { header: false, mock: { useExamples: true } } } },',
      "});",
      "",
    ].join("\n"),
  );

  const applied = await migrateApp(dir);

  const config = await readFile(join(dir, "orval.config.ts"), "utf8");
  expect(config).toMatch(/import \{ mockValues \} from "\.\/scripts\/mock-values"/);
  expect(config).toContain("...mockValues");
  expect(await readFile(join(dir, "scripts/mock-values.ts"), "utf8")).toContain("numberMax");
  expect(applied).toHaveLength(1);
  expect(await migrateApp(dir)).toHaveLength(0);
});

it("should_draw_small_totals_and_plausible_strings_from_the_generated_mocks", async () => {
  const dir = await generatedDir(accountsSpec);
  const mocks: { readonly getListAccountsResponseMock: () => unknown } = await import(
    join(dir, MOCKS)
  );

  const pages = Array.from({ length: DRAWS }, () =>
    z
      .object({
        data: z.array(z.object({ email: z.string(), website: z.string().nullable() })),
        meta: z.object({ total: z.number(), per_page: z.number() }),
      })
      .parse(mocks.getListAccountsResponseMock()),
  );

  for (const page of pages) {
    expect(page.meta.total).toBeGreaterThanOrEqual(0);
    expect(page.meta.total).toBeLessThanOrEqual(MAX_MOCK_NUMBER);
    for (const row of page.data) {
      expect(row.email).toContain("@");
      if (row.website !== null) expect(row.website).toMatch(/^https?:\/\//);
    }
  }
});

it("should_format_migrated_files_with_the_project_prettier_config", async () => {
  const { check, resolveConfig } = await import("prettier");
  const dir = await mkdtemp(join(import.meta.dirname, "../.generated-orval-"));
  dirs.push(dir);
  await writeFile(
    join(dir, ".prettierrc"),
    JSON.stringify({ singleQuote: true, semi: false, printWidth: 80 }),
  );
  await writeFile(
    join(dir, "orval.config.ts"),
    [
      'import { defineConfig } from "orval";',
      "export default defineConfig({",
      '  admigoTypes: { input: "./openapi.json", output: { target: "./src/shared/api/admin.ts", mock: true } },',
      '  admigoZod: { input: "./openapi.json", output: { target: "./src/shared/api/schemas.ts", client: "zod" } },',
      "});",
      "",
    ].join("\n"),
  );

  const applied = await migrateApp(dir);

  expect(applied.length).toBeGreaterThan(0);
  const unformatted: string[] = [];
  for (const file of ["orval.config.ts", "scripts/binary-responses.ts", "scripts/mock-values.ts"]) {
    const path = join(dir, file);
    const options = (await resolveConfig(path)) ?? {};
    if (!(await check(await readFile(path, "utf8"), { ...options, filepath: path })))
      unformatted.push(file);
  }
  expect(unformatted).toEqual([]);
});

it("should_register_an_existing_mock_worker_under_the_app_base_when_upgrading", async () => {
  const dir = await mkdtemp(join(tmpdir(), "admigo-mocks-"));
  dirs.push(dir);
  const mocks = join(dir, "src/app/mocks.ts");
  await mkdir(dirname(mocks), { recursive: true });
  await writeFile(
    mocks,
    [
      'import { setupWorker } from "msw/browser";',
      "export async function startMocks() {",
      "  const worker = setupWorker();",
      '  await worker.start({ onUnhandledFrame: "bypass", quiet: true });',
      "}",
      "",
    ].join("\n"),
  );

  const applied = await migrateApp(dir);

  expect(await readFile(mocks, "utf8")).toContain(
    "serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` }",
  );
  expect(applied).toHaveLength(1);
  expect(await migrateApp(dir)).toHaveLength(0);
});
