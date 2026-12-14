import type { PostgrestIntrospectionOptions } from "../../src/postgrest/types.js";

const example = new URL("../../../../examples/teamflow/postgrest.config.ts", import.meta.url);
export const { teamflowPostgrestResources } = (await import(example.href)) as {
  readonly teamflowPostgrestResources: NonNullable<PostgrestIntrospectionOptions["resources"]>;
};
