import type {
  AggregateBucket,
  AggregateRequest,
  BulkResult,
  BulkSelection,
  FilterOp,
  Id,
  OperationDef,
  ListResult,
  PlainRecord,
  Query,
  RelationDef,
  ResourceDef,
} from "../model/index.js";

export interface AdapterRequestOptions {
  readonly signal?: AbortSignal;
  readonly meta?: Readonly<Record<string, unknown>>;
  readonly previousData?: Readonly<Record<string, unknown>>;
  readonly onUploadProgress?: (loaded: number, total: number) => void;
}

export interface AdapterCapabilities {
  readonly getMany: "native" | "filterIn" | "fanout" | (string & {});
  readonly bulk: "native" | "fanout" | "none" | (string & {});
  readonly selectAllMatching: boolean;
  readonly search: boolean;
  readonly cursor: boolean;
  readonly total: boolean;
  readonly writes?: boolean;
  readonly validateOnly?: boolean;
  readonly filterOps?: readonly FilterOp[];
  readonly aggregate?: "native" | "counts" | "none" | (string & {});
  readonly hourBuckets?: boolean;
}

export interface RelatedListRequest extends Pick<AdapterRequestOptions, "signal" | "meta"> {
  readonly parent: ResourceDef;
  readonly parentId: Id;
  readonly relation: RelationDef;
  readonly child: ResourceDef;
  readonly query: Query;
}

export interface GetManyResult<T extends object = PlainRecord> {
  readonly records: readonly T[];
  readonly missing: readonly Id[];
}

export interface InvokeInput {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

export interface Permission {
  readonly allowed: boolean;
  readonly reason?: string;
}

export interface PermissionGrant {
  readonly read?: boolean | Permission;
  readonly create?: boolean | Permission;
  readonly update?: boolean | Permission;
  readonly delete?: boolean | Permission;
  readonly actions?: Readonly<Record<string, boolean | Permission>>;
}

export interface DataAdapter<T extends object = PlainRecord> {
  capabilities(r: ResourceDef): AdapterCapabilities;
  diagnostics?(r: ResourceDef): readonly { readonly path: string; readonly message: string }[];
  list(r: ResourceDef, q: Query, opts?: AdapterRequestOptions): Promise<ListResult<T>>;
  get(r: ResourceDef, id: Id, opts?: AdapterRequestOptions): Promise<T>;
  getMany?(
    r: ResourceDef,
    ids: readonly Id[],
    opts?: AdapterRequestOptions,
  ): Promise<GetManyResult<T>>;
  create?(r: ResourceDef, data: Partial<T>, opts?: AdapterRequestOptions): Promise<T>;
  update?(r: ResourceDef, id: Id, data: Partial<T>, opts?: AdapterRequestOptions): Promise<T>;
  delete?(r: ResourceDef, id: Id, opts?: AdapterRequestOptions): Promise<void>;
  updateMany?(
    r: ResourceDef,
    selection: BulkSelection,
    data: Partial<T>,
    opts?: AdapterRequestOptions,
  ): Promise<BulkResult>;
  deleteMany?(
    r: ResourceDef,
    selection: BulkSelection,
    opts?: AdapterRequestOptions,
  ): Promise<BulkResult>;
  listRelated?(request: RelatedListRequest): Promise<ListResult<T>>;
  invoke?(op: OperationDef, input?: InvokeInput, opts?: AdapterRequestOptions): Promise<unknown>;
  aggregate?(
    r: ResourceDef,
    request: AggregateRequest,
    opts?: AdapterRequestOptions,
  ): Promise<readonly AggregateBucket[]>;
  permissions?(
    r: ResourceDef,
    opts?: Pick<AdapterRequestOptions, "signal">,
  ): Promise<PermissionGrant>;
  validate?(
    r: ResourceDef,
    request: {
      readonly mode: "create" | "update";
      readonly id?: Id;
      readonly data: Partial<T>;
      readonly fields?: readonly string[];
    },
    opts?: AdapterRequestOptions,
  ): Promise<void>;
}
