import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ConfigOverrides } from "@admigo/core";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { introspectOpenApi } from "@admigo/core/openapi";

const FIXTURE = new URL(
  "../../../../packages/core/test/fixtures/lumen-store.openapi.json",
  import.meta.url,
);
const DEFAULT_LUMEN_URL = "http://localhost:8080";

const [configPath] = process.argv.slice(2);
if (configPath === undefined) throw new Error("Pass the path of the module exporting overrides");
const {
  restOptions,
}: { readonly overrides: ConfigOverrides; readonly restOptions?: RestAdapterOptions } =
  await import(pathToFileURL(resolve(configPath)).href);

const spec: unknown = JSON.parse(readFileSync(FIXTURE, "utf8"));
const generated = introspectOpenApi(spec, {
  specUrl: `${DEFAULT_LUMEN_URL}/docs/api.json`,
  baseUrl: `${DEFAULT_LUMEN_URL}/api`,
  ...(restOptions?.mapping !== undefined && { mapping: restOptions.mapping }),
});

process.stdout.write(
  [
    'import type { GeneratedConfig } from "@admigo/core";',
    "",
    `export const generated = ${JSON.stringify(generated)} as const satisfies GeneratedConfig;`,
    "",
  ].join("\n"),
);
