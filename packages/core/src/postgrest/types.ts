import type { AdminError } from "../errors.js";
import type { StaticAuth } from "../transport/auth.js";

export interface ForeignKey {
  readonly columns: readonly string[];
  readonly resource: string;
  readonly referencedColumns: readonly string[];
}

export interface ResourceOptions {
  readonly primaryKey?: readonly string[];
  readonly foreignKeys?: readonly ForeignKey[];
  readonly select?: string;
  readonly jsonFields?: readonly string[];
  readonly count?: "exact" | "planned" | "estimated";
  readonly aggregates?: boolean;
  readonly patternOperator?: "like" | "ilike";
  readonly arrayOperator?: "cs" | "cd";
  readonly search?: {
    readonly field: string;
    readonly language?: string;
    readonly mode?: "wfts" | "plfts" | "phfts" | "fts";
  };
}

export interface PostgrestIntrospectionOptions {
  readonly baseUrl: string;
  readonly specUrl?: string;
  readonly resources?: Readonly<
    Record<string, Pick<ResourceOptions, "primaryKey" | "foreignKeys">>
  >;
}

interface Session {
  readonly access_token: string;
  readonly refresh_token: string;
}

type RequestValues = Readonly<Record<string, string>>;

export type TenantMapping<N extends string = string> = string | null | { readonly through: N };

export interface PostgrestAdapterOptions<N extends string = string, O extends string = string> {
  readonly resources?: Readonly<Partial<Record<N, ResourceOptions>>>;
  readonly fetch?: typeof fetch;
  readonly headers?: () => RequestValues | Promise<RequestValues>;
  readonly query?: () => RequestValues | Promise<RequestValues>;
  readonly credentials?: RequestCredentials;
  readonly auth?: StaticAuth;
  readonly recover?: (error: AdminError) => Promise<boolean>;
  readonly gotrue?: {
    readonly url: string;
    readonly getSession: () => Session | Promise<Session>;
    readonly setSession: (session: Session) => void | Promise<void>;
    readonly headers?: RequestValues;
  };
  readonly count?: "exact" | "planned" | "estimated";
  readonly aggregates?: boolean;
  readonly pagination?: "range" | "offset";
  readonly maxIdsPerRequest?: number;
  readonly scope?: {
    readonly value: string | (() => string | Promise<string>);
  } & (
    | { readonly kind: "header"; readonly name: string }
    | {
        readonly kind: "filter";
        readonly field: string;
        readonly resources?: Readonly<Partial<Record<N, TenantMapping<N>>>>;
        readonly rpc?: Readonly<Partial<Record<O, string | null>>>;
      }
  );
}
