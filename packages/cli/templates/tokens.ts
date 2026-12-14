import type { ConfigOverrides } from "@admigo/core";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import type { GraphqlAdapterOptions } from "@admigo/core/graphql";
import type { AuthConfig } from "@admigo/ui";
import type { Installation } from "../src/interview/state.js";
import type { Metadata } from "../src/sources/load.js";

declare global {
  const __ADMIGO_INSTALLATION__: Installation;
  const __ADMIGO_MAPPING__: NonNullable<RestAdapterOptions["mapping"]>;
  const __ADMIGO_POSTGREST_OPTIONS__: PostgrestAdapterOptions;
  const __ADMIGO_GRAPHQL_OPTIONS__: GraphqlAdapterOptions;
  const __ADMIGO_METADATA__: Metadata;
  const __ADMIGO_POLICY__: ConfigOverrides;
  const __ADMIGO_OVERRIDES__: ConfigOverrides;
  const __ADMIGO_BRAND__: { name: string; logoUrl?: string };
  const __ADMIGO_FORMAT__: Exclude<NonNullable<Installation["defaults"]["format"]>, "browser">;
  const __ADMIGO_DISPLAY__: { navigation: { label: string; items: string[] }[] };
  function __ADMIGO_AUTH_CONFIG__(baseUrl: string, fetch: typeof globalThis.fetch): AuthConfig;
  function __ADMIGO_START_MOCKS__(): Promise<void>;
}
