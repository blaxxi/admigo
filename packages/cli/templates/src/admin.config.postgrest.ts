import type { ConfigOverrides } from "@admigo/core";
import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";

export const installation = __ADMIGO_INSTALLATION__;
export const overrides: ConfigOverrides = __ADMIGO_OVERRIDES__;
export const restOptions = __ADMIGO_POSTGREST_OPTIONS__ satisfies PostgrestAdapterOptions;
