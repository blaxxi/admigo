import type { AdapterRequestOptions, GetManyResult } from "../adapter/types.js";
import type { Id, ResourceDef } from "../model/index.js";
import { beforeSending } from "../internal/delivery.js";
import { MAX_IDS_PER_REQUEST } from "../internal/limits.js";
import { recordKey } from "../internal/record-key.js";
import { isRecord } from "../primitives/value.js";
import { unsupported } from "../internal/unsupported.js";
import { responseError } from "./errors.js";
import type { GraphqlClient } from "./client.js";

export async function getMany(
  client: GraphqlClient,
  r: ResourceDef,
  requested: readonly Id[],
  call?: AdapterRequestOptions,
): Promise<GetManyResult> {
  if (!r.operations.get) unsupported(`Get is disabled for ${r.name}`);
  const ids = beforeSending(() => [
    ...new Map(requested.map((id) => [recordKey(id), id])).values(),
  ]);
  const byNodes = !client.binding(r).get && Boolean(client.queries[client.conventions.nodes]);
  const found = new Map<string, Record<string, unknown>>();
  for (let start = 0; start < ids.length; start += MAX_IDS_PER_REQUEST) {
    const chunk = ids.slice(start, start + MAX_IDS_PER_REQUEST);
    const values = byNodes
      ? await nodes(client, r, chunk, call)
      : await aliased(client, r, chunk, call);
    for (const [index, value] of values.entries()) {
      const decoded = client.decodeNode(value, r);
      if (!decoded) continue;
      const key = String(decoded[r.idField]);
      if (
        !chunk.some((id) => String(id) === key) ||
        found.has(key) ||
        (!byNodes && key !== String(chunk[index]))
      )
        throw responseError("Node response does not match requested IDs");
      found.set(key, decoded);
    }
  }
  return {
    records: ids.flatMap((id) => {
      const value = found.get(String(id));
      return value ? [value] : [];
    }),
    missing: ids.filter((id) => !found.has(String(id))),
  };
}

async function nodes(
  client: GraphqlClient,
  r: ResourceDef,
  chunk: readonly Id[],
  call: AdapterRequestOptions | undefined,
): Promise<unknown[]> {
  const field = client.lookup(client.conventions.nodes);
  const result = await client.one(
    field,
    { ids: chunk },
    false,
    client.selectionFor(field, r),
    call,
  );
  if (!Array.isArray(result) || result.length !== chunk.length)
    throw responseError("nodes must return one entry per requested ID");
  return result;
}

async function aliased(
  client: GraphqlClient,
  r: ResourceDef,
  chunk: readonly Id[],
  call: AdapterRequestOptions | undefined,
): Promise<unknown[]> {
  const field = client.lookup(client.binding(r).get ?? client.conventions.node);
  const result = await client.run(
    false,
    chunk.map((id) => ({ field, values: { id }, selection: client.selectionFor(field, r) })),
    call,
    true,
  );
  const missing = new Set(
    result.errors.flatMap((entry: unknown) =>
      isRecord(entry) && Array.isArray(entry["path"]) ? [entry["path"][0]] : [],
    ),
  );
  return chunk.map((_, i) => (missing.has(`r${i}`) ? null : result.data[`r${i}`]));
}
