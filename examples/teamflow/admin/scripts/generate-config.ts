import { readFileSync } from "node:fs";
import { introspectPostgrest } from "@admigo/core/postgrest";
import type { PostgrestIntrospectionOptions } from "@admigo/core/postgrest";

const FIXTURE = new URL(
  "../../../../packages/core/test/fixtures/teamflow.postgrest.json",
  import.meta.url,
);
const RESOURCES = new URL("../../postgrest.config.ts", import.meta.url);
const REST_PATH = "/rest";

const { teamflowPostgrestResources } = (await import(RESOURCES.href)) as {
  readonly teamflowPostgrestResources: PostgrestIntrospectionOptions["resources"];
};
const spec: unknown = JSON.parse(readFileSync(FIXTURE, "utf8"));
const { config } = introspectPostgrest(spec, {
  baseUrl: REST_PATH,
  specUrl: `${REST_PATH}/`,
  ...(teamflowPostgrestResources === undefined ? {} : { resources: teamflowPostgrestResources }),
});

process.stdout.write(
  [
    'import type { GeneratedConfig } from "@admigo/core";',
    "",
    `export const generated = ${JSON.stringify(config)} as const satisfies GeneratedConfig;`,
    "",
  ].join("\n"),
);
