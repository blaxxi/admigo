import type { ConfigOverrides } from "@admigo/core";
import type { GraphqlAdapterOptions } from "@admigo/core/graphql";

export const installation = __ADMIGO_INSTALLATION__;
export const overrides: ConfigOverrides = __ADMIGO_OVERRIDES__;
export const restOptions = __ADMIGO_GRAPHQL_OPTIONS__ satisfies GraphqlAdapterOptions;
