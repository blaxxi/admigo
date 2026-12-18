import type { PostgrestIntrospectionOptions } from "@admigo/core/postgrest";

const RESOURCES = new URL("../../postgrest.config.ts", import.meta.url);

const { teamflowPostgrestResources } = (await import(RESOURCES.href)) as {
  readonly teamflowPostgrestResources: PostgrestIntrospectionOptions["resources"];
};

export default {
  name: "teamflow",
  resourceHints: () => teamflowPostgrestResources ?? {},
};
