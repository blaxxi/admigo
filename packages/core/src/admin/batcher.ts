import type { Id, ResourceDef } from "../model/index.js";
import type { AdapterRequestOptions, DataAdapter, GetManyResult } from "../adapter/types.js";
import { abortError } from "../internal/abort-error.js";
import { recordKey } from "../internal/record-key.js";
import { getEach } from "../query/get-each.js";

type Loaded = Record<string, unknown> | undefined;

interface BatchLoadOptions {
  readonly signal?: AbortSignal;
}

interface BatcherOptions {
  readonly meta?: AdapterRequestOptions["meta"];
}

export interface Batcher {
  load(r: ResourceDef, id: Id, opts?: BatchLoadOptions): Promise<Loaded>;
}

interface Waiter {
  readonly id: Id;
  readonly key: string;
  readonly resolve: (record: Loaded) => void;
  readonly reject: (error: unknown) => void;
}

interface Batch {
  readonly resource: ResourceDef;
  readonly waiters: Set<Waiter>;
  inFlight?: AbortController;
}

function pairByRequestOrder(
  keys: readonly string[],
  result: GetManyResult,
): Map<string, Record<string, unknown>> {
  const missing = new Set(result.missing.map(String));
  const found = [...new Set(keys)].filter((key) => !missing.has(key));
  const paired = new Map<string, Record<string, unknown>>();
  found.forEach((key, index) => {
    const record = result.records[index];
    if (record !== undefined) paired.set(key, record);
  });
  return paired;
}

function watchAbort(
  signal: AbortSignal | undefined,
  listener: (signal: AbortSignal) => void,
): () => void {
  if (signal === undefined) return () => undefined;
  const handle = () => listener(signal);
  signal.addEventListener("abort", handle, { once: true });
  return () => signal.removeEventListener("abort", handle);
}

function abandon(batch: Batch, waiter: Waiter, signal: AbortSignal): void {
  batch.waiters.delete(waiter);
  waiter.reject(abortError(signal));
  if (batch.waiters.size === 0) batch.inFlight?.abort(signal.reason);
}

function getMany(
  adapter: DataAdapter,
  r: ResourceDef,
  ids: readonly Id[],
  call: AdapterRequestOptions,
): Promise<GetManyResult> {
  return adapter.getMany === undefined
    ? getEach(adapter, r, ids, call)
    : adapter.getMany(r, ids, call);
}

export function createBatcher(adapter: DataAdapter, opts: BatcherOptions = {}): Batcher {
  const pending = new Map<string, Batch>();

  async function run(batch: Batch): Promise<void> {
    if (batch.waiters.size === 0) return;
    const controller = new AbortController();
    batch.inFlight = controller;
    const waiters = [...batch.waiters];
    const ids = waiters.map((waiter) => waiter.id);
    const keys = waiters.map((waiter) => waiter.key);
    try {
      const call = {
        signal: controller.signal,
        ...(opts.meta !== undefined && { meta: opts.meta }),
      };
      const result = await getMany(adapter, batch.resource, ids, call);
      const found = pairByRequestOrder(keys, result);
      for (const waiter of batch.waiters) waiter.resolve(found.get(waiter.key));
    } catch (error) {
      for (const waiter of batch.waiters) waiter.reject(error);
    }
  }

  function batchFor(r: ResourceDef): Batch {
    const existing = pending.get(r.name);
    if (existing !== undefined) return existing;
    const batch: Batch = { resource: r, waiters: new Set() };
    pending.set(r.name, batch);
    queueMicrotask(() => {
      pending.delete(r.name);
      void run(batch);
    });
    return batch;
  }

  function enqueue(
    batch: Batch,
    id: Id,
    key: string,
    signal: AbortSignal | undefined,
  ): Promise<Loaded> {
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        id,
        key,
        resolve: (record) => {
          unwatch();
          resolve(record);
        },
        reject: (error) => {
          unwatch();
          reject(error);
        },
      };
      const unwatch = watchAbort(signal, (aborted) => abandon(batch, waiter, aborted));
      batch.waiters.add(waiter);
    });
  }

  return {
    async load(r, id, opts = {}) {
      const { signal } = opts;
      if (signal?.aborted) throw abortError(signal);
      const key = recordKey(id);
      return enqueue(batchFor(r), id, key, signal);
    },
  };
}
