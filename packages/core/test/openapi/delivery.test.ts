import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { toAdminError } from "../../src/openapi/errors.js";
import type { RestAdapterOptions } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const PRODUCT_URL = `${BASE}/products/1`;
const SERVER_ERROR = 500;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;
const NOT_FOUND = 404;
const products = makeResource();

function adapterFor(routes: Record<string, Route>, opts: Partial<RestAdapterOptions> = {}) {
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(restConfig(), {
    mapping: "laravel",
    fetch: fake.fetch,
    ...opts,
  });
  return { adapter, requests: fake.requests };
}

async function rejection(promise: Promise<unknown>): Promise<AdminError> {
  const outcome = await promise.then(
    () => new Error("Expected an AdminError, but the call succeeded"),
    (error: unknown) => error,
  );
  if (!(outcome instanceof AdminError)) throw outcome;
  return outcome;
}

describe("request delivery", () => {
  it("should_mark_not_sent_when_headers_callback_throws", async () => {
    const failure = new TypeError("token store unavailable");
    const { adapter, requests } = adapterFor(
      {},
      {
        headers: () => {
          throw failure;
        },
      },
    );

    const error = await rejection(adapter.get(products, 1));

    expect([error.kind, error.delivery, error.cause]).toEqual(["server", "notSent", failure]);
    expect(requests).toHaveLength(0);
  });

  it("should_keep_the_original_stack_when_marking_an_error_not_sent", async () => {
    const original = new AdminError("unauthorized", "No token");
    const { adapter } = adapterFor({}, { headers: () => Promise.reject(original) });

    const error = await rejection(adapter.get(products, 1));

    expect(error.delivery).toBe("notSent");
    expect(error.stack).toBe(original.stack);
  });

  it("should_mark_not_sent_when_header_value_is_invalid", async () => {
    const { adapter } = adapterFor({}, { headers: () => ({ "X-Token": "a\nb" }) });

    const error = await rejection(adapter.get(products, 1));

    expect(error.delivery).toBe("notSent");
  });

  it("should_mark_not_sent_when_body_cannot_be_encoded", async () => {
    const { adapter } = adapterFor({});

    const error = await rejection(adapter.update(products, 1, { price: BigInt(1) }));

    expect(error.delivery).toBe("notSent");
  });

  it("should_mark_not_sent_when_signal_is_aborted_before_sending", async () => {
    const controller = new AbortController();
    controller.abort();
    const { adapter } = adapterFor({});

    const error = await rejection(adapter.delete(products, 1, { signal: controller.signal }));

    expect([error.kind, error.delivery]).toEqual(["network", "notSent"]);
  });

  it("should_mark_sent_when_fetch_rejects", async () => {
    const impl = (async () => {
      throw new TypeError("socket hang up");
    }) as typeof fetch;
    const adapter = createRestAdapter(restConfig(), { mapping: "laravel", fetch: impl });

    const error = await rejection(adapter.delete(products, 1));

    expect([error.kind, error.delivery]).toEqual(["network", "sent"]);
  });

  it("should_mark_sent_when_success_body_is_not_json", async () => {
    const { adapter } = adapterFor({
      [`PUT ${PRODUCT_URL}`]: () => new Response("<html>", { status: 200 }),
    });

    const error = await rejection(adapter.update(products, 1, { name: "x" }));

    expect(error.delivery).toBe("sent");
  });

  it.each([
    [SERVER_ERROR, "answered"],
    [NOT_FOUND, "answered"],
    [BAD_GATEWAY, "sent"],
    [GATEWAY_TIMEOUT, "sent"],
  ])("should_mark_status_%i_as_%s_when_server_responds", async (status, delivery) => {
    const { adapter } = adapterFor({
      [`DELETE ${PRODUCT_URL}`]: () => jsonResponse({ message: "No." }, status),
    });

    const error = await rejection(adapter.delete(products, 1));

    expect([error.status, error.delivery]).toEqual([status, delivery]);
  });

  it("should_mark_delivery_from_status_when_converting_a_response", async () => {
    const error = await toAdminError(new Response(null, { status: BAD_GATEWAY }));

    expect(error.delivery).toBe("sent");
  });
});
