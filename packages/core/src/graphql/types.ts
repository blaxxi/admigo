import type { GraphqlConventions } from "./conventions.js";
import type { ConfigIssue, GeneratedConfig } from "../config/types.js";
import type { AggregateRequest, FieldDef, RelationDef } from "../model/index.js";
import type { AdminError } from "../errors.js";
import type { StaticAuth } from "../transport/auth.js";

interface AggregateBinding {
  readonly query: string;
  readonly metric: AggregateRequest["metric"];
  readonly groupBy?: AggregateRequest["groupBy"];
  readonly arguments?: Readonly<Record<string, unknown>>;
  readonly filterArgument?: string;
  readonly key?: string;
  readonly value: string;
}

export interface ResourceBinding {
  readonly type: string;
  readonly list?: string;
  readonly get?: string;
  readonly create?: string;
  readonly update?: string;
  readonly delete?: string;
  readonly bulkUpdate?: string;
  readonly bulkDelete?: string;
  readonly filterValues?: Readonly<
    Record<string, Readonly<Record<string, string | number | boolean>>>
  >;
  readonly maxPageSize?: number;
  readonly displayFields?: readonly string[];
  readonly relations?: Readonly<
    Record<
      string,
      | { readonly kind: "belongsTo"; readonly resource: string }
      | Pick<RelationDef, "kind" | "resource" | "foreignKey">
    >
  >;
  readonly aggregates?: readonly AggregateBinding[];
}

export interface GraphqlIntrospectOptions {
  readonly conventions?: Partial<GraphqlConventions>;
  readonly endpoint: string;
  readonly scalars?: Readonly<Record<string, Pick<FieldDef, "type" | "money" | "fields">>>;
  readonly resources?: Readonly<Record<string, Partial<ResourceBinding>>>;
}

export interface GraphqlIntrospection {
  readonly config: GeneratedConfig;
  readonly metadata: {
    readonly schema: string;
    readonly conventions?: GraphqlConventions;
    readonly mutations: Readonly<Record<string, MutationPayload>>;
    readonly resources: Readonly<Record<string, ResourceBinding>>;
  };
  readonly issues: readonly ConfigIssue[];
}

export interface TransportOptions {
  readonly fetch?: typeof fetch;
  readonly headers?: () =>
    Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>;
  readonly query?: () =>
    Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>;
  readonly credentials?: RequestCredentials;
  readonly recover?: (error: AdminError) => Promise<boolean>;
  readonly auth?: StaticAuth;
}

export interface MutationPayload {
  readonly errors: readonly string[];
  readonly rowErrors: readonly string[];
  readonly inputArguments: readonly string[];
  readonly node?: string;
}

export interface GraphqlAdapterOptions extends TransportOptions {
  readonly metadata: GraphqlIntrospection["metadata"];
  readonly issues?: readonly GraphqlIntrospection["issues"][number][];
}
