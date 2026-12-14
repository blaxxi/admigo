import type { DataAdapter } from "../adapter/types.js";
import type { Id, PlainRecord, Query, ResourceDef } from "../model/index.js";

interface ContractQuery<T extends object> {
  readonly query: Query;
  readonly records: readonly T[];
  readonly total?: number;
}

interface ContractWrites<T extends object> {
  readonly create?: Partial<T>;
  readonly update?: Partial<T>;
}

interface ContractWire<T extends object> {
  readonly records: readonly unknown[];
  readonly decode: (raw: unknown) => T;
  readonly encode: (record: T) => unknown;
}

interface ContractGetMany<T extends object> {
  readonly ids: readonly Id[];
  readonly records: readonly T[];
  readonly missing: readonly Id[];
}

interface ContractBulk {
  readonly query: Query;
  readonly except: readonly Id[];
  readonly ids: readonly Id[];
}

interface ContractSetup {
  readonly prepare: () => void | Promise<void>;
}

interface ContractFailures<T extends object> {
  readonly unauthorized?: ContractSetup & { readonly recoveries: () => number };
  readonly abort?: ContractSetup & {
    readonly sent: () => Promise<void>;
    readonly requests: () => number;
  };
  readonly validation?: ContractSetup & {
    readonly data: Partial<T>;
    readonly status?: number;
    readonly fields: Readonly<Record<string, readonly string[]>>;
  };
  readonly bulk?: ContractSetup & {
    readonly succeeded: readonly Id[];
    readonly failed: readonly Id[];
    readonly unconfirmed: readonly Id[];
  };
}

export interface AdapterContractHarness<T extends object = PlainRecord> {
  readonly mode?: "readOnly" | "fixture";
  readonly adapter: DataAdapter<T>;
  readonly resource: ResourceDef;
  readonly records: readonly T[];
  readonly missingId?: Id;
  readonly queries?: readonly ContractQuery<T>[];
  readonly wire?: ContractWire<T>;
  readonly getMany?: ContractGetMany<T>;
  readonly bulk?: ContractBulk;
  readonly failures?: ContractFailures<T>;
  readonly writes?: ContractWrites<T>;
  readonly observeState?: () => unknown | Promise<unknown>;
}
