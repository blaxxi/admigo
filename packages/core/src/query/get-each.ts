import { uniqBy } from "es-toolkit";
import type { AdapterRequestOptions, DataAdapter, GetManyResult } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { FANOUT_CONCURRENCY } from "../internal/limits.js";
import { mapWithConcurrency } from "../internal/map-with-concurrency.js";
import { recordKey } from "../internal/record-key.js";
import type { Id, ResourceDef } from "../model/index.js";

type RecordGetter = Pick<DataAdapter, "get">;

export async function getOrMissing(
  getter: RecordGetter,
  r: ResourceDef,
  id: Id,
  call: AdapterRequestOptions | undefined,
): Promise<Record<string, unknown> | undefined> {
  try {
    return await getter.get(r, id, call);
  } catch (error) {
    if (error instanceof AdminError && error.kind === "notFound") return undefined;
    throw error;
  }
}

export async function getEach(
  getter: RecordGetter,
  r: ResourceDef,
  ids: readonly Id[],
  call: AdapterRequestOptions | undefined,
): Promise<GetManyResult> {
  const unique = uniqBy(ids, recordKey);
  const loaded = await mapWithConcurrency(unique, FANOUT_CONCURRENCY, (id) =>
    getOrMissing(getter, r, id, call),
  );
  const records = loaded.filter((record) => record !== undefined);
  const missing = unique.filter((_id, index) => loaded[index] === undefined);
  return { records, missing };
}
