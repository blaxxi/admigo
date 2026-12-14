import { chunk, uniqBy } from "es-toolkit";
import type { Id, ListResult, Query, ResourceDef } from "../model/index.js";
import type { AdapterRequestOptions, DataAdapter, GetManyResult } from "../adapter/types.js";
import { FANOUT_CONCURRENCY, MAX_IDS_PER_REQUEST } from "../internal/limits.js";
import { mapWithConcurrency } from "../internal/map-with-concurrency.js";
import { recordKey } from "../internal/record-key.js";
import { getOrMissing } from "../query/get-each.js";
import { getManyStrategy } from "./capabilities.js";
import { firstPage } from "./first-page.js";
import type { RestQueryMapping } from "./mapping-types.js";

type RecordReader = Pick<DataAdapter, "list" | "get">;
type RecordsByKey = ReadonlyMap<string, Record<string, unknown>>;

interface GetManyContext {
  readonly reader: RecordReader;
  readonly mapping: RestQueryMapping;
  readonly fanout?: boolean;
}

interface Lookup {
  readonly context: GetManyContext;
  readonly resource: ResourceDef;
  readonly call: AdapterRequestOptions | undefined;
}

interface ChunkOutcome {
  readonly found: RecordsByKey;
  readonly unresolved: readonly Id[];
}

function idQuery(r: ResourceDef, ids: readonly Id[], mapping: RestQueryMapping): Query {
  return {
    filters: [{ field: r.idField, op: "in", value: ids }],
    sort: [],
    page: firstPage(ids.length, mapping),
  };
}

function keyOf(record: Record<string, unknown>, idField: string): string | undefined {
  const id = record[idField];
  return typeof id === "string" || typeof id === "number" ? String(id) : undefined;
}

function isTruncated(page: ListResult): boolean {
  return (
    page.pagination?.next !== undefined ||
    page.nextCursor !== undefined ||
    (page.total ?? 0) > page.items.length
  );
}

async function findByGet(lookup: Lookup, ids: readonly Id[]): Promise<RecordsByKey> {
  const { context, resource, call } = lookup;
  const records = await mapWithConcurrency(ids, FANOUT_CONCURRENCY, (id) =>
    getOrMissing(context.reader, resource, id, call),
  );
  const found = new Map<string, Record<string, unknown>>();
  ids.forEach((id, index) => {
    const record = records[index];
    if (record !== undefined) found.set(String(id), record);
  });
  return found;
}

async function findChunk(lookup: Lookup, ids: readonly Id[]): Promise<ChunkOutcome> {
  const { context, resource, call } = lookup;
  const page = await context.reader.list(resource, idQuery(resource, ids, context.mapping), call);
  const found = new Map<string, Record<string, unknown>>();
  for (const record of page.items) {
    const key = keyOf(record, resource.idField);
    if (key !== undefined) found.set(key, record);
  }
  const unresolved = isTruncated(page) ? ids.filter((id) => !found.has(String(id))) : [];
  return { found, unresolved };
}

async function findByFilter(lookup: Lookup, ids: readonly Id[]): Promise<RecordsByKey> {
  const separator = lookup.context.mapping.filter.arraySeparator;
  const splits = (id: Id) => String(id).includes(separator);
  const filterable = ids.filter((id) => !splits(id));
  const chunks = await mapWithConcurrency(
    chunk(filterable, MAX_IDS_PER_REQUEST),
    FANOUT_CONCURRENCY,
    (part) => findChunk(lookup, part),
  );
  const single = [...ids.filter(splits), ...chunks.flatMap((outcome) => outcome.unresolved)];
  const fetched = await findByGet(lookup, single);
  return new Map([...chunks.flatMap((outcome) => [...outcome.found]), ...fetched]);
}

function inRequestOrder(ids: readonly Id[], found: RecordsByKey): GetManyResult {
  const records: Record<string, unknown>[] = [];
  const missing: Id[] = [];
  for (const id of ids) {
    const record = found.get(String(id));
    if (record === undefined) missing.push(id);
    else records.push(record);
  }
  return { records, missing };
}

export async function getMany(
  context: GetManyContext,
  r: ResourceDef,
  ids: readonly Id[],
  call: AdapterRequestOptions | undefined,
): Promise<GetManyResult> {
  const unique = uniqBy(ids, recordKey);
  if (unique.length === 0) return { records: [], missing: [] };
  const lookup: Lookup = { context, resource: r, call };
  const find =
    !context.fanout && getManyStrategy(context.mapping) === "filterIn" ? findByFilter : findByGet;
  return inRequestOrder(unique, await find(lookup, unique));
}
