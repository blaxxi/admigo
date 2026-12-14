import type { GeneratedConfig, ResolvedConfig } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { createPostgrestAdapter, introspectPostgrest } from "@admigo/core/postgrest";
import { createGraphqlAdapter, introspectGraphql } from "@admigo/core/graphql";
import type { GraphqlAdapterOptions } from "@admigo/core/graphql";
import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";

export interface AdapterIntrospection<Options> {
  config: GeneratedConfig;
  adapterOptions?: Options;
  warnings: string[];
}

export interface SourceAdapter<Options> {
  introspect(
    document: unknown,
    options: { baseUrl: string; specUrl?: string },
  ): AdapterIntrospection<Options> | Promise<AdapterIntrospection<Options>>;
  create(config: ResolvedConfig, options: Options): DataAdapter;
}

export type SourceAdapterOptions = PostgrestAdapterOptions | GraphqlAdapterOptions;

const postgrest: SourceAdapter<PostgrestAdapterOptions> = {
  introspect(document, options) {
    const result = introspectPostgrest(document, options);
    return {
      config: result.config,
      adapterOptions: { resources: result.resources },
      warnings: result.issues.map((issue) =>
        [issue.resource, issue.field, issue.message].filter(Boolean).join(": "),
      ),
    };
  },
  create: createPostgrestAdapter,
};

const graphql: SourceAdapter<GraphqlAdapterOptions> = {
  introspect(document, { baseUrl }) {
    const result = introspectGraphql(document, { endpoint: baseUrl });
    return {
      config: result.config,
      adapterOptions: { metadata: result.metadata, issues: result.issues },
      warnings: result.issues.map((issue) =>
        [issue.resource, issue.field, issue.path, issue.message].filter(Boolean).join(": "),
      ),
    };
  },
  create: createGraphqlAdapter,
};

export function sourceAdapter(kind: "postgrest"): SourceAdapter<PostgrestAdapterOptions>;
export function sourceAdapter(kind: "graphql"): SourceAdapter<GraphqlAdapterOptions>;
export function sourceAdapter(kind: "postgrest" | "graphql"): SourceAdapter<SourceAdapterOptions>;
export function sourceAdapter(kind: "postgrest" | "graphql"): SourceAdapter<SourceAdapterOptions> {
  return kind === "postgrest" ? postgrest : graphql;
}
