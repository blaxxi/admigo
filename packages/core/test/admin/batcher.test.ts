import { describe, expect, it } from "vitest";
import { createBatcher } from "../../src/admin/batcher.js";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";
import type { RestQueryMapping } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const MISSING_ID = 404;
const FAILING_STATUS = 500;
const PADDED_ID = "01";
const ID_WITHOUT_FIELD = 7;
const LOCALE = "de-CH";
const withoutInFilter: RestQueryMapping = {
  ...presets.laravel,
  filter: { ...presets.laravel.filter, ops: { eq: "" } },
};
const products = makeResource({ name: "products", path: "/products" });
const categories = makeResource({ name: "categories", path: "/categories" });

interface HeldRequest {
  readonly path: string;
  readonly ids: readonly string[];
  readonly signal: AbortSignal | undefined;
}

function idsOf(url: URL): string[] {
  return (url.searchParams.get("filter[id]") ?? "").split(",");
}

function rowsFor(ids: readonly string[]): { id: number }[] {
  return ids.filter((id) => Number(id) !== MISSING_ID).map((id) => ({ id: Number(id) }));
}

function heldBackend(failingPath?: string) {
  const requests: HeldRequest[] = [];
  const releases: (() => void)[] = [];
  const impl = (input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const ids = idsOf(url);
    const signal = init?.signal ?? undefined;
    requests.push({ path: url.pathname, ids, signal });
    return new Promise((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
      releases.push(() =>
        resolve(
          url.pathname === failingPath
            ? jsonResponse({ message: "Boom" }, FAILING_STATUS)
            : jsonResponse({ data: rowsFor(ids) }),
        ),
      );
    });
  };
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: impl as typeof fetch,
  });
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const releaseAll = () => {
    for (const release of releases.splice(0)) release();
  };
  return { batcher: createBatcher(adapter), requests, flush, releaseAll };
}

async function settle<T>(promise: Promise<T>): Promise<PromiseSettledResult<T>> {
  const [outcome] = await Promise.allSettled([promise]);
  if (outcome === undefined) throw new Error("expected an outcome");
  return outcome;
}

describe("createBatcher", () => {
  it("should_send_one_request_when_loads_share_a_resource_and_tick", async () => {
    const backend = heldBackend();

    const loads = [
      backend.batcher.load(products, 1),
      backend.batcher.load(products, 2),
      backend.batcher.load(products, 1),
    ];
    await backend.flush();
    backend.releaseAll();

    expect(await Promise.all(loads)).toEqual([{ id: 1 }, { id: 2 }, { id: 1 }]);
    expect(backend.requests.map((r) => r.ids)).toEqual([["1", "2"]]);
  });

  it("should_resolve_undefined_when_the_record_is_missing", async () => {
    const backend = heldBackend();

    const load = backend.batcher.load(products, MISSING_ID);
    await backend.flush();
    backend.releaseAll();

    expect(await load).toBeUndefined();
  });

  it("should_send_separate_requests_when_resources_differ", async () => {
    const backend = heldBackend();

    const loads = [backend.batcher.load(products, 1), backend.batcher.load(categories, 1)];
    await backend.flush();
    backend.releaseAll();
    await Promise.all(loads);

    expect(backend.requests.map((r) => r.path)).toEqual(["/products", "/categories"]);
  });

  it("should_send_separate_requests_when_loads_happen_in_different_ticks", async () => {
    const backend = heldBackend();

    const first = backend.batcher.load(products, 1);
    await backend.flush();
    backend.releaseAll();
    await first;
    const second = backend.batcher.load(products, 2);
    await backend.flush();
    backend.releaseAll();
    await second;

    expect(backend.requests.map((r) => r.ids)).toEqual([["1"], ["2"]]);
  });

  it("should_reject_only_the_aborted_caller_when_others_still_wait", async () => {
    const backend = heldBackend();
    const controller = new AbortController();

    const aborted = settle(backend.batcher.load(products, 1, { signal: controller.signal }));
    const waiting = backend.batcher.load(products, 2);
    await backend.flush();
    controller.abort();
    backend.releaseAll();

    const outcome = await aborted;
    expect(outcome.status).toBe("rejected");
    const reason: unknown = outcome.status === "rejected" ? outcome.reason : undefined;
    expect(reason).toBeInstanceOf(AdminError);
    expect(reason).toMatchObject({ kind: "network", cause: controller.signal.reason });
    expect(await waiting).toEqual({ id: 2 });
    expect(backend.requests[0]?.signal?.aborted).toBe(false);
  });

  it("should_leave_aborted_ids_out_when_a_caller_aborts_before_the_flush", async () => {
    const backend = heldBackend();
    const controller = new AbortController();

    const aborted = settle(backend.batcher.load(products, 1, { signal: controller.signal }));
    const waiting = backend.batcher.load(products, 2);
    controller.abort();
    await backend.flush();
    backend.releaseAll();

    expect((await aborted).status).toBe("rejected");
    expect(await waiting).toEqual({ id: 2 });
    expect(backend.requests.map((r) => r.ids)).toEqual([["2"]]);
  });

  it("should_skip_the_request_when_every_caller_aborts_before_the_flush", async () => {
    const backend = heldBackend();
    const controller = new AbortController();

    const aborted = settle(backend.batcher.load(products, 1, { signal: controller.signal }));
    controller.abort();
    await backend.flush();

    expect((await aborted).status).toBe("rejected");
    expect(backend.requests).toEqual([]);
  });

  it("should_reject_without_request_when_the_signal_is_already_aborted", async () => {
    const backend = heldBackend();
    const controller = new AbortController();
    controller.abort();

    const outcome = await settle(backend.batcher.load(products, 1, { signal: controller.signal }));
    await backend.flush();

    expect(outcome.status).toBe("rejected");
    expect(backend.requests).toEqual([]);
  });

  it("should_abort_the_shared_request_when_every_caller_aborts_in_flight", async () => {
    const backend = heldBackend();
    const first = new AbortController();
    const second = new AbortController();

    const loads = [
      settle(backend.batcher.load(products, 1, { signal: first.signal })),
      settle(backend.batcher.load(products, 2, { signal: second.signal })),
    ];
    await backend.flush();
    first.abort();
    second.abort();

    expect((await Promise.all(loads)).map((o) => o.status)).toEqual(["rejected", "rejected"]);
    expect(backend.requests[0]?.signal?.aborted).toBe(true);
  });

  it("should_reject_only_its_own_callers_when_a_batch_fails", async () => {
    const backend = heldBackend("/products");

    const failing = settle(backend.batcher.load(products, 1));
    const healthy = backend.batcher.load(categories, 1);
    await backend.flush();
    backend.releaseAll();

    const outcome = await failing;
    const reason: unknown = outcome.status === "rejected" ? outcome.reason : undefined;
    expect(reason).toBeInstanceOf(AdminError);
    expect(reason).toMatchObject({ kind: "server", status: FAILING_STATUS });
    expect(await healthy).toEqual({ id: 1 });
  });

  it("should_reject_only_the_caller_when_its_id_is_empty", async () => {
    const backend = heldBackend();

    const empty = settle(backend.batcher.load(products, ""));
    const valid = backend.batcher.load(products, 2);
    await backend.flush();
    backend.releaseAll();

    const outcome = await empty;
    const reason: unknown = outcome.status === "rejected" ? outcome.reason : undefined;
    expect(reason).toBeInstanceOf(AdminError);
    expect(reason).toMatchObject({ kind: "server" });
    expect(await valid).toEqual({ id: 2 });
    expect(backend.requests.map((r) => r.ids)).toEqual([["2"]]);
  });

  it("should_send_the_batcher_meta_with_every_batch", async () => {
    const fake = fakeFetch({
      [`GET ${BASE}/products/1?include=category`]: () => jsonResponse({ id: 1 }),
    });
    const adapter = createRestAdapter(restConfig(), {
      mapping: withoutInFilter,
      fetch: fake.fetch,
    });
    const batcher = createBatcher(adapter, {
      meta: { locale: LOCALE, query: { include: "category" } },
    });

    await batcher.load(products, 1);

    expect(fake.requests.map((r) => r.headers.get("Accept-Language"))).toEqual([LOCALE]);
  });

  it("should_resolve_records_by_request_position_when_returned_ids_differ", async () => {
    const fake = fakeFetch({
      [`GET ${BASE}/products/${PADDED_ID}`]: () => jsonResponse({ id: 1 }),
      [`GET ${BASE}/products/1`]: () => jsonResponse({ id: 1, name: "One" }),
      [`GET ${BASE}/products/${ID_WITHOUT_FIELD}`]: () => jsonResponse({ name: "Unnamed" }),
    });
    const adapter = createRestAdapter(restConfig(), {
      mapping: withoutInFilter,
      fetch: fake.fetch,
    });
    const batcher = createBatcher(adapter);

    const loads = [
      batcher.load(products, PADDED_ID),
      batcher.load(products, 1),
      batcher.load(products, ID_WITHOUT_FIELD),
    ];

    expect(await Promise.all(loads)).toEqual([
      { id: 1 },
      { id: 1, name: "One" },
      { name: "Unnamed" },
    ]);
  });
});
