import { describe, expect, it, vi } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PRODUCT_URL = `${BASE}/api/products/7`;
const SESSION_EXPIRED = 419;
const TOKEN_EXPIRED = 401;
const FORBIDDEN = 403;
const PARALLEL_REQUESTS = 3;
const PHOTO = new File(["png"], "photo.png", { type: "image/png" });
const products = makeResource({ path: "/api/products" });

function sequence(...responses: (() => Response)[]): Route {
  let call = 0;
  return () => {
    const respond = responses[Math.min(call, responses.length - 1)];
    call += 1;
    if (!respond) throw new Error("empty sequence");
    return respond();
  };
}

const failWith = (status: number) => () => jsonResponse({ message: "no" }, status);
const succeed = () => jsonResponse({ id: 7 });

function failingFirst(count: number, status: number): Route {
  let call = 0;
  return () => {
    call += 1;
    return call <= count ? failWith(status)() : succeed();
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => (resolve = settle));
  return { promise, resolve };
}

function setup(route: Route, recover: (error: AdminError) => Promise<boolean>) {
  const fake = fakeFetch({
    [`GET ${PRODUCT_URL}`]: route,
    [`DELETE ${PRODUCT_URL}`]: route,
    [`POST ${PRODUCT_URL}`]: route,
  });
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: fake.fetch,
    recover,
  });
  return { adapter, requests: fake.requests };
}

describe("session recovery", () => {
  it.each([SESSION_EXPIRED, TOKEN_EXPIRED])(
    "should_retry_once_and_succeed_when_status_%i_and_recover_resolves_true",
    async (status) => {
      const recover = vi.fn(() => Promise.resolve(true));
      const { adapter, requests } = setup(sequence(failWith(status), succeed), recover);

      const record = await adapter.get(products, 7);

      expect(record).toEqual({ id: 7 });
      expect(recover).toHaveBeenCalledTimes(1);
      expect(requests).toHaveLength(2);
    },
  );

  it("should_pass_the_unauthorized_error_when_recover_called", async () => {
    const recover = vi.fn<(error: AdminError) => Promise<boolean>>(() => Promise.resolve(true));
    const { adapter } = setup(sequence(failWith(SESSION_EXPIRED), succeed), recover);

    await adapter.get(products, 7);

    expect(recover.mock.calls[0]?.[0]).toMatchObject({
      kind: "unauthorized",
      status: SESSION_EXPIRED,
    });
  });

  it("should_not_recover_again_when_the_retry_also_fails", async () => {
    const recover = vi.fn(() => Promise.resolve(true));
    const { adapter, requests } = setup(sequence(failWith(SESSION_EXPIRED)), recover);

    const act = adapter.get(products, 7);

    await expect(act).rejects.toMatchObject({ kind: "unauthorized" });
    expect(recover).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(2);
  });

  it("should_not_retry_when_recover_resolves_false", async () => {
    const recover = vi.fn(() => Promise.resolve(false));
    const { adapter, requests } = setup(sequence(failWith(SESSION_EXPIRED), succeed), recover);

    const act = adapter.get(products, 7);

    await expect(act).rejects.toMatchObject({ kind: "unauthorized" });
    expect(requests).toHaveLength(1);
  });

  it("should_not_call_recover_when_status_is_forbidden", async () => {
    const recover = vi.fn(() => Promise.resolve(true));
    const { adapter } = setup(sequence(failWith(FORBIDDEN), succeed), recover);

    const act = adapter.get(products, 7);

    await expect(act).rejects.toMatchObject({ kind: "forbidden" });
    expect(recover).not.toHaveBeenCalled();
  });

  it("should_surface_original_error_with_cause_when_recover_throws", async () => {
    const failure = new Error("refresh failed");
    const recover = vi.fn(() => Promise.reject(failure));
    const { adapter } = setup(sequence(failWith(SESSION_EXPIRED), succeed), recover);

    const act = adapter.get(products, 7);

    await expect(act).rejects.toMatchObject({
      kind: "unauthorized",
      status: SESSION_EXPIRED,
      cause: failure,
    });
  });

  it("should_reuse_signal_when_retrying", async () => {
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const recover = () => Promise.resolve(true);
    const responses = sequence(failWith(SESSION_EXPIRED), succeed);
    const route: Route = (req) => {
      signals.push(req.signal);
      return responses(req);
    };
    const { adapter } = setup(route, recover);

    await adapter.get(products, 7, { signal: controller.signal });

    expect(signals).toHaveLength(2);
    controller.abort();
    expect(signals.every((s) => s?.aborted)).toBe(true);
  });

  it("should_retry_delete_when_unauthorized_and_recover_resolves_true", async () => {
    const recover = vi.fn(() => Promise.resolve(true));
    const noContent = () => new Response(null, { status: 204 });
    const { adapter, requests } = setup(sequence(failWith(SESSION_EXPIRED), noContent), recover);

    await adapter.delete(products, 7);

    expect(requests.map((r) => r.method)).toEqual(["DELETE", "DELETE"]);
  });

  it("should_recover_once_and_retry_each_request_when_parallel_requests_fail", async () => {
    const refreshed = deferred<boolean>();
    const recover = vi.fn(() => refreshed.promise);
    const { adapter, requests } = setup(failingFirst(PARALLEL_REQUESTS, SESSION_EXPIRED), recover);

    const pending = Array.from({ length: PARALLEL_REQUESTS }, () => adapter.get(products, 7));
    await vi.waitFor(() => expect(requests).toHaveLength(PARALLEL_REQUESTS));
    refreshed.resolve(true);
    const records = await Promise.all(pending);

    expect(records).toEqual(Array.from({ length: PARALLEL_REQUESTS }, () => ({ id: 7 })));
    expect(recover).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(PARALLEL_REQUESTS * 2);
  });

  it("should_recover_again_when_a_later_request_fails_after_recovery_settled", async () => {
    const recover = vi.fn(() => Promise.resolve(true));
    const responses = sequence(
      failWith(SESSION_EXPIRED),
      succeed,
      failWith(SESSION_EXPIRED),
      succeed,
    );
    const { adapter } = setup(responses, recover);

    await adapter.get(products, 7);
    await adapter.get(products, 7);

    expect(recover).toHaveBeenCalledTimes(2);
  });

  it("should_keep_the_original_stack_when_recover_throws", async () => {
    const seen: AdminError[] = [];
    const recover = (error: AdminError) => {
      seen.push(error);
      return Promise.reject(new Error("refresh failed"));
    };
    const { adapter } = setup(sequence(failWith(SESSION_EXPIRED)), recover);

    const error: unknown = await adapter.get(products, 7).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AdminError);
    expect(error).toMatchObject({ stack: seen[0]?.stack });
  });

  it("should_not_retry_when_the_signal_aborts_during_recovery", async () => {
    const controller = new AbortController();
    const recover = vi.fn(() => {
      controller.abort();
      return Promise.resolve(true);
    });
    const { adapter, requests } = setup(sequence(failWith(SESSION_EXPIRED), succeed), recover);

    const act = adapter.get(products, 7, { signal: controller.signal });

    await expect(act).rejects.toMatchObject({ kind: "network", delivery: "notSent" });
    expect(requests).toHaveLength(1);
  });

  it("should_resend_the_multipart_body_when_retrying_after_recovery", async () => {
    const recover = vi.fn(() => Promise.resolve(true));
    const { adapter, requests } = setup(sequence(failWith(SESSION_EXPIRED), succeed), recover);

    await adapter.update(products, 7, { photo: PHOTO });

    expect(requests).toHaveLength(2);
    expect(requests.map((r) => r.headers.get("Content-Type")?.split(";")[0])).toEqual([
      "multipart/form-data",
      "multipart/form-data",
    ]);
    expect(requests.every((r) => r.body.includes("photo.png"))).toBe(true);
  });
});
