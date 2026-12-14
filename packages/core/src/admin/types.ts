import type {
  AdapterCapabilities,
  AdapterRequestOptions,
  DataAdapter,
  InvokeInput,
  Permission,
  PermissionGrant,
} from "../adapter/types.js";
import type { ResolvedConfig } from "../config/types.js";
import type { ParsedQuery, QueryUrlOptions } from "../query/url.js";
import type { FormIssue, FormMode, StandardSchema } from "../forms/types.js";
import type { AdminError } from "../errors.js";
import type {
  ActionDef,
  AggregateBucket,
  AggregateRequest,
  BulkResult,
  BulkSelection,
  FieldDef,
  Id,
  ListResult,
  LiveTrigger,
  PlainRecord,
  Query,
  ResourceDef,
  ValidationMode,
} from "../model/index.js";

export interface CreateAdminOptions {
  readonly adapter: DataAdapter<object>;
  readonly batch?: { readonly meta?: AdapterRequestOptions["meta"] };
  readonly formatIssue?: (issue: FormIssue) => string;
  readonly permissions?: (
    resource: ResourceDef,
    opts: { readonly signal?: AbortSignal },
  ) => PermissionGrant | Promise<PermissionGrant>;
}

export interface ResourcePermissions {
  readonly read: Permission;
  readonly create: Permission;
  readonly update: Permission;
  readonly delete: Permission;
  readonly actions: Readonly<Record<string, Permission>>;
}

export interface AdminForm {
  readonly schema: StandardSchema<Record<string, unknown>>;
  readonly fieldSchemas: Readonly<Record<string, StandardSchema<unknown>>>;
  defaults(): Record<string, unknown>;
  readonly fields: readonly FieldDef[];
  readonly validation: {
    readonly mode: ValidationMode;
    readonly server: boolean;
    readonly live: LiveTrigger;
    readonly rules: "none" | "form" | "record";
  };
  validateOnServer(
    values: Record<string, unknown>,
    opts?: {
      readonly id?: Id;
      readonly fields?: readonly string[];
      readonly signal?: AbortSignal;
    },
  ): Promise<void>;
  checkField(
    field: string,
    values: Record<string, unknown>,
    opts?: { readonly id?: Id; readonly signal?: AbortSignal },
  ): Promise<void>;
  withRuntimeRules(input: {
    readonly id?: Id;
    readonly record?: object;
    readonly signal?: AbortSignal;
  }): Promise<{ readonly form: AdminForm; readonly dropped: readonly string[] }>;
}

export interface AdminResource<T extends object = PlainRecord> {
  readonly def: ResourceDef;
  readonly actions: readonly ActionDef[];
  capabilities(): Required<AdapterCapabilities>;
  permissions(opts?: { readonly signal?: AbortSignal }): Promise<ResourcePermissions>;
  list(query: Query, opts?: AdapterRequestOptions): Promise<ListResult<T>>;
  get(id: Id, opts?: AdapterRequestOptions): Promise<T>;
  load(id: Id, opts?: { readonly signal?: AbortSignal }): Promise<T | undefined>;
  create(data: Partial<T>, opts?: AdapterRequestOptions): Promise<T>;
  update(id: Id, data: Partial<T>, opts?: AdapterRequestOptions): Promise<T>;
  delete(id: Id, opts?: AdapterRequestOptions): Promise<void>;
  updateMany(
    selection: BulkSelection,
    data: Partial<T>,
    opts?: AdapterRequestOptions,
  ): Promise<BulkResult>;
  deleteMany(selection: BulkSelection, opts?: AdapterRequestOptions): Promise<BulkResult>;
  aggregate(
    request: AggregateRequest,
    opts?: Pick<AdapterRequestOptions, "signal" | "meta">,
  ): Promise<readonly AggregateBucket[]>;
  related(
    relation: string,
    parentId: Id,
    query: Query,
    opts?: Pick<AdapterRequestOptions, "signal" | "meta">,
  ): Promise<ListResult>;
  parseQuery(params: URLSearchParams, opts?: QueryUrlOptions): ParsedQuery;
  serializeQuery(query: Query, opts?: QueryUrlOptions): URLSearchParams;
  form(mode: FormMode): AdminForm;
}

export interface GlobalSearchOptions {
  readonly signal?: AbortSignal;
  readonly deadlineMs?: number;
}

export interface GlobalSearchResult {
  readonly hits: readonly {
    readonly resource: string;
    readonly id: Id;
    readonly title: string;
    readonly subtitle?: string;
  }[];
  readonly failed: readonly { readonly resource: string; readonly error: AdminError }[];
}

type AdminResources<R extends RecordMap<R>> = { readonly [K in keyof R]: AdminResource<R[K]> };

export type RecordMap<R> = { readonly [K in keyof R]: object };

export type DefaultRecords = Readonly<Record<string, PlainRecord>>;

export interface Admin<R extends RecordMap<R> = DefaultRecords, O extends string = string> {
  readonly config: ResolvedConfig<string, O>;
  readonly resources: readonly AdminResources<R>[keyof R][];
  resource<K extends keyof R & string>(name: K): AdminResource<R[K]>;
  findResource(name: string | undefined): AdminResources<R>[keyof R] | undefined;
  invoke(operationId: O, input?: InvokeInput, opts?: AdapterRequestOptions): Promise<unknown>;
  operationForm(operationId: O, opts?: { readonly variant?: string }): AdminForm;
  search(term: string, opts?: GlobalSearchOptions): Promise<GlobalSearchResult>;
  as(role: string | undefined): Admin<R, O>;
}
