import { createQuery } from "@admigo/core";
import type { Admin } from "@admigo/core";
import { QueryObserver } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listQuery } from "../../../src/entities/resource";
import { createQueryClient } from "../../../src/shared/api";
import { createTestAdmin, products } from "../../factories";
import { lumen } from "../../msw/lumen";

const PRODUCTS = "products";
const RESOURCES = ["products", "customers", "orders"];
const UNPROCESSABLE = 422;
const UNAUTHORIZED = 401;
const ATTEMPTS_WITH_TWO_RETRIES = 3;
const RETRY_WINDOW_MS = 60_000;
const SLOW_FAILURE_GAP_MS = 1500;
const STALE_AFTER_MS = 30_000;

function settle(admin: Admin, client: QueryClient, resource: string): Promise<unknown> {
  return client
    .fetchQuery(listQuery(admin.resource(resource), createQuery()))
    .catch((error: unknown) => error);
}

describe("query client", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should_retry_network_error_twice_then_fail", async () => {
    const request = vi.fn();
    const admin = createTestAdmin([lumen.dropList(PRODUCTS, request)]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });

    const result = settle(admin, client, PRODUCTS);
    await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);

    await expect(result).resolves.toMatchObject({ kind: "network" });
    expect(request).toHaveBeenCalledTimes(ATTEMPTS_WITH_TWO_RETRIES);
  });

  it("should_not_retry_validation_error", async () => {
    const request = vi.fn();
    const admin = createTestAdmin([lumen.failList(PRODUCTS, UNPROCESSABLE, request)]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });

    const result = settle(admin, client, PRODUCTS);
    await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);

    await expect(result).resolves.toMatchObject({ kind: "validation" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("should_call_on_unauthorized_once_when_three_queries_fail_unauthorized", async () => {
    const onUnauthorized = vi.fn();
    const admin = createTestAdmin(RESOURCES.map((name) => lumen.failList(name, UNAUTHORIZED)));
    const client = createQueryClient({ onUnauthorized });

    const results = Promise.all(RESOURCES.map((name) => settle(admin, client, name)));
    await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);
    await results;

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("should_call_on_unauthorized_once_when_failures_are_far_apart", async () => {
    const onUnauthorized = vi.fn();
    const admin = createTestAdmin(RESOURCES.map((name) => lumen.failList(name, UNAUTHORIZED)));
    const client = createQueryClient({ onUnauthorized });

    await settle(admin, client, PRODUCTS);
    await vi.advanceTimersByTimeAsync(SLOW_FAILURE_GAP_MS);
    await settle(admin, client, RESOURCES[1] ?? PRODUCTS);

    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("should_call_on_unauthorized_again_when_session_recovered_in_between", async () => {
    const onUnauthorized = vi.fn();
    const admin = createTestAdmin([
      lumen.failList(PRODUCTS, UNAUTHORIZED),
      lumen.list(RESOURCES[1] ?? PRODUCTS, products(1)),
      lumen.failList(RESOURCES[2] ?? PRODUCTS, UNAUTHORIZED),
    ]);
    const client = createQueryClient({ onUnauthorized });

    for (const name of RESOURCES) await settle(admin, client, name);

    expect(onUnauthorized).toHaveBeenCalledTimes(2);
  });

  it("should_keep_list_fresh_for_thirty_seconds_when_fetched", async () => {
    const admin = createTestAdmin([lumen.list(PRODUCTS, products(1))]);
    const client = createQueryClient({ onUnauthorized: vi.fn() });
    await settle(admin, client, PRODUCTS);
    const observer = new QueryObserver(client, listQuery(admin.resource(PRODUCTS), createQuery()));

    const isStale = () =>
      observer.getOptimisticResult(client.defaultQueryOptions(observer.options)).isStale;

    const freshAtFirst = isStale();
    await vi.advanceTimersByTimeAsync(STALE_AFTER_MS);

    expect(freshAtFirst).toBe(false);
    expect(isStale()).toBe(true);
  });
});
