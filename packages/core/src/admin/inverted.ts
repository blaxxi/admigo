import type { DataAdapter } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import type {
  AggregateBucket,
  AggregateRequest,
  BulkSelection,
  Filter,
  FilterOp,
  ListResult,
  PlainRecord,
  Query,
  ResourceDef,
  Sort,
} from "../model/index.js";

type Names = ReadonlySet<string>;

const VALUE_OPS: ReadonlySet<FilterOp> = new Set(["eq", "neq", "in", "notIn"]);
const KEPT_OPS: ReadonlySet<FilterOp> = new Set(["isNull"]);
const TEXT_BOOLEANS: Readonly<Record<string, boolean>> = { true: true, false: false };
const BUCKETS: Readonly<Record<string, string>> = { true: "false", false: "true" };
const known = new WeakMap<ResourceDef, Names>();

function invertedNames(def: ResourceDef): Names {
  const cached = known.get(def);
  if (cached !== undefined) return cached;
  const names = new Set(
    def.fields.filter((field) => field.invert === true).map((field) => field.name),
  );
  known.set(def, names);
  return names;
}

function refused(field: string, detail: string): AdminError {
  return new AdminError("unsupported", `Inverted field "${field}" ${detail}`, {
    delivery: "notSent",
  });
}

function flipped(field: string, value: unknown): boolean {
  const flag = typeof value === "string" ? TEXT_BOOLEANS[value] : value;
  if (typeof flag !== "boolean") throw refused(field, `cannot flip ${JSON.stringify(value)}`);
  return !flag;
}

function flipData(names: Names, data: PlainRecord): PlainRecord {
  if (names.size === 0) return data;
  const copy: PlainRecord = { ...data };
  for (const name of names) {
    const value = copy[name];
    if (value !== undefined && value !== null) copy[name] = flipped(name, value);
  }
  return copy;
}

function flipRecord(names: Names, record: PlainRecord): PlainRecord {
  if (names.size === 0) return record;
  const copy: PlainRecord = { ...record };
  for (const name of names) if (typeof copy[name] === "boolean") copy[name] = !copy[name];
  return copy;
}

function flipFilter(names: Names, filter: Filter): Filter {
  const { field, op, value } = filter;
  if (!names.has(field) || KEPT_OPS.has(op)) return filter;
  if (!VALUE_OPS.has(op)) throw refused(field, `cannot be filtered with "${op}"`);
  return {
    ...filter,
    value: Array.isArray(value) ? value.map((item) => flipped(field, item)) : flipped(field, value),
  };
}

function flipSort(names: Names, sort: Sort): Sort {
  return names.has(sort.field) ? { ...sort, dir: sort.dir === "asc" ? "desc" : "asc" } : sort;
}

function flipQuery(names: Names, query: Query): Query {
  if (names.size === 0) return query;
  return {
    ...query,
    filters: query.filters.map((filter) => flipFilter(names, filter)),
    sort: query.sort.map((sort) => flipSort(names, sort)),
  };
}

function flipSelection(names: Names, selection: BulkSelection): BulkSelection {
  return selection.kind === "query"
    ? { ...selection, query: flipQuery(names, selection.query) }
    : selection;
}

function flipList(names: Names, result: ListResult): ListResult {
  return names.size === 0
    ? result
    : { ...result, items: result.items.map((item) => flipRecord(names, item)) };
}

function flipAggregate(names: Names, request: AggregateRequest): AggregateRequest {
  return request.filters === undefined
    ? request
    : { ...request, filters: request.filters.map((filter) => flipFilter(names, filter)) };
}

function flipBuckets(
  names: Names,
  request: AggregateRequest,
  buckets: readonly AggregateBucket[],
): readonly AggregateBucket[] {
  const group = request.groupBy;
  if (group === undefined || !names.has(group.field)) return buckets;
  return buckets.map((bucket) =>
    bucket.key === null ? bucket : { ...bucket, key: BUCKETS[bucket.key] ?? bucket.key },
  );
}

export function storedData(def: ResourceDef, data: PlainRecord): PlainRecord {
  return flipData(invertedNames(def), data);
}

export function shownRecord(def: ResourceDef, record: PlainRecord): PlainRecord {
  return flipRecord(invertedNames(def), record);
}

export function hasInvertedFields(resources: readonly ResourceDef[]): boolean {
  return resources.some((def) => invertedNames(def).size > 0);
}

export function invertingAdapter(adapter: DataAdapter): DataAdapter {
  const {
    getMany,
    create,
    update,
    updateMany,
    validate,
    listRelated,
    aggregate,
    delete: remove,
    deleteMany,
    diagnostics,
    invoke,
    permissions,
  } = adapter;
  return {
    capabilities: (r) => adapter.capabilities(r),
    list: async (r, q, opts) => {
      const names = invertedNames(r);
      return flipList(names, await adapter.list(r, flipQuery(names, q), opts));
    },
    get: async (r, id, opts) => flipRecord(invertedNames(r), await adapter.get(r, id, opts)),
    ...(diagnostics !== undefined && { diagnostics: (r) => diagnostics.call(adapter, r) }),
    ...(getMany !== undefined && {
      getMany: async (r, ids, opts) => {
        const result = await getMany.call(adapter, r, ids, opts);
        const names = invertedNames(r);
        return { ...result, records: result.records.map((record) => flipRecord(names, record)) };
      },
    }),
    ...(create !== undefined && {
      create: async (r, data, opts) => {
        const names = invertedNames(r);
        return flipRecord(names, await create.call(adapter, r, flipData(names, data), opts));
      },
    }),
    ...(update !== undefined && {
      update: async (r, id, data, opts) => {
        const names = invertedNames(r);
        return flipRecord(names, await update.call(adapter, r, id, flipData(names, data), opts));
      },
    }),
    ...(remove !== undefined && { delete: (r, id, opts) => remove.call(adapter, r, id, opts) }),
    ...(updateMany !== undefined && {
      updateMany: (r, selection, data, opts) => {
        const names = invertedNames(r);
        return updateMany.call(
          adapter,
          r,
          flipSelection(names, selection),
          flipData(names, data),
          opts,
        );
      },
    }),
    ...(deleteMany !== undefined && {
      deleteMany: (r, selection, opts) =>
        deleteMany.call(adapter, r, flipSelection(invertedNames(r), selection), opts),
    }),
    ...(listRelated !== undefined && {
      listRelated: async (request) => {
        const names = invertedNames(request.child);
        const result = await listRelated.call(adapter, {
          ...request,
          query: flipQuery(names, request.query),
        });
        return flipList(names, result);
      },
    }),
    ...(invoke !== undefined && {
      invoke: (op, input, opts) => invoke.call(adapter, op, input, opts),
    }),
    ...(aggregate !== undefined && {
      aggregate: async (r, request, opts) => {
        const names = invertedNames(r);
        const buckets = await aggregate.call(adapter, r, flipAggregate(names, request), opts);
        return flipBuckets(names, request, buckets);
      },
    }),
    ...(permissions !== undefined && {
      permissions: (r, opts) => permissions.call(adapter, r, opts),
    }),
    ...(validate !== undefined && {
      validate: (r, request, opts) =>
        validate.call(
          adapter,
          r,
          { ...request, data: flipData(invertedNames(r), request.data) },
          opts,
        ),
    }),
  };
}
