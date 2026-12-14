import type { GeneratedConfig, ResourceDef } from "@admigo/core";

type Source = "openapi" | "postgrest" | "graphql" | "code" | "probe" | "manual";
type Metadata = Omit<GeneratedConfig, "resources"> & {
  readonly resources: readonly (ResourceDef & { readonly source: Source })[];
};

export const generated = __ADMIGO_METADATA__ satisfies Metadata;
