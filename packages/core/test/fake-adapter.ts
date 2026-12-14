import type { AdapterCapabilities, DataAdapter, GetManyResult } from "../src/adapter/index.js";
import type { BulkResult, ListResult } from "../src/model/index.js";

export interface RecordedCall {
  readonly method: keyof DataAdapter;
  readonly args: readonly unknown[];
}

export interface FakeAdapter {
  readonly adapter: DataAdapter;
  readonly calls: RecordedCall[];
}

export const FAKE_CAPABILITIES: AdapterCapabilities = {
  getMany: "filterIn",
  bulk: "fanout",
  selectAllMatching: false,
  search: true,
  cursor: false,
  total: true,
};

const EMPTY_LIST: ListResult = { items: [], total: 0 };
const EMPTY_MANY: GetManyResult = { records: [], missing: [] };
const EMPTY_BULK: BulkResult = { succeeded: [], failed: [], unconfirmed: [] };

type FullAdapter = Required<
  Omit<DataAdapter, "listRelated" | "aggregate" | "diagnostics" | "permissions">
> &
  Pick<DataAdapter, "listRelated">;

const DEFAULTS: FullAdapter = {
  capabilities: () => FAKE_CAPABILITIES,
  list: () => Promise.resolve(EMPTY_LIST),
  get: () => Promise.resolve({}),
  getMany: () => Promise.resolve(EMPTY_MANY),
  create: (_resource, data) => Promise.resolve({ ...data }),
  update: (_resource, _id, data) => Promise.resolve({ ...data }),
  delete: () => Promise.resolve(),
  updateMany: () => Promise.resolve(EMPTY_BULK),
  deleteMany: () => Promise.resolve(EMPTY_BULK),
  invoke: () => Promise.resolve(undefined),
  validate: () => Promise.resolve(),
};

export function fakeAdapter(overrides: Partial<FullAdapter> = {}): FakeAdapter {
  const calls: RecordedCall[] = [];
  const impl: FullAdapter = { ...DEFAULTS, ...overrides };

  function recorded<A extends unknown[], R>(
    method: keyof DataAdapter,
    fn: (...args: A) => R,
  ): (...args: A) => R {
    return (...args) => {
      calls.push({ method, args });
      return fn(...args);
    };
  }

  const { listRelated } = impl;
  const adapter: DataAdapter = {
    capabilities: recorded("capabilities", impl.capabilities),
    list: recorded("list", impl.list),
    get: recorded("get", impl.get),
    getMany: recorded("getMany", impl.getMany),
    create: recorded("create", impl.create),
    update: recorded("update", impl.update),
    delete: recorded("delete", impl.delete),
    updateMany: recorded("updateMany", impl.updateMany),
    deleteMany: recorded("deleteMany", impl.deleteMany),
    invoke: recorded("invoke", impl.invoke),
    validate: recorded("validate", impl.validate),
    ...(listRelated !== undefined && { listRelated: recorded("listRelated", listRelated) }),
  };
  return { adapter, calls };
}
