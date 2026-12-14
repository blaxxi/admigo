import { afterEach, describe, expect, it, vi } from "vitest";
import { createRestAdapter, presets } from "../../src/openapi/index.js";
import { assertAdapterContract } from "../../src/testing/index.js";
import { checkFailures } from "../../src/testing/failures.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import { makeField, makeResource } from "../factories.js";
import { fixtureFetch, restFixture } from "./fixture-server.js";
import { RECORDS } from "./memory-adapter.js";

const BASE = "https://transport-contract.example.test";

afterEach(() => vi.useRealTimers());

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function transportHarness() {
  const resource = makeResource({
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true, filterOps: [] }),
      makeField({ name: "name", filterOps: [], sortable: false }),
      makeField({ name: "rank", type: "integer", filterOps: [], sortable: false }),
    ],
  });
  const fixture = restFixture({
    baseUrl: BASE,
    path: "/products",
    records: RECORDS,
    shape: "plain",
  });
  const fetch = fixtureFetch(() => fixture.handlers);
  let phase: "unauthorized" | "abort" | "validation" | "bulk" | undefined;
  let requests = 0;
  let challenges = 0;
  let recoveries = 0;
  let bulkRequests = 0;
  const challenged = deferred();
  const recoveryScheduled = deferred();
  const sent = deferred();
  const adapter = createRestAdapter(
    { dataSource: { kind: "rest", baseUrl: BASE }, resources: [resource], operations: [] },
    {
      mapping: {
        ...presets.generic,
        response: {
          ...presets.generic.response,
          itemEnvelope: presets.laravel.response.itemEnvelope,
        },
      },
      validateOnly: "precognition",
      resources: {
        products: {
          total: true,
          listParams(query) {
            if (query.page.kind !== "offset") throw new Error("Expected offset query");
            return { page: String(query.page.page), per_page: String(query.page.perPage) };
          },
        },
      },
      async fetch(input, init) {
        const request = new Request(input, init);
        requests += 1;
        if (phase === "unauthorized") {
          challenges += 1;
          if (challenges === 2) {
            phase = undefined;
            challenged.resolve();
          }
          return Response.json({ message: "Expired token" }, { status: 401 });
        }
        if (phase === "abort") {
          phase = undefined;
          sent.resolve();
          return new Promise<Response>((_resolve, reject) => {
            request.signal.addEventListener("abort", () => reject(request.signal.reason), {
              once: true,
            });
          });
        }
        if (phase === "validation") {
          phase = undefined;
          return Response.json(
            { errors: { name: ["Name is required"], details: { tags: ["Invalid tags"] } } },
            { status: 422 },
          );
        }
        if (phase === "bulk") {
          bulkRequests += 1;
          if (bulkRequests === 3) phase = undefined;
          if (new URL(request.url).pathname.endsWith("/2")) {
            return Response.json(
              { errors: { name: ["Cannot rename this record"] } },
              { status: 422 },
            );
          }
          if (new URL(request.url).pathname.endsWith("/3"))
            throw new TypeError("Response lost after sending");
        }
        return fetch(request);
      },
      async recover() {
        recoveries += 1;
        await challenged.promise;
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
          recoveryScheduled.resolve();
        });
        return true;
      },
    },
  );
  const harness: AdapterContractHarness = {
    mode: "fixture",
    adapter,
    resource,
    records: RECORDS,
    missingId: 999,
    writes: {
      create: { name: "Dune", rank: 40, details: { tags: ["sand"] } },
      update: { name: "Dune revised", details: { tags: ["sand", "stone"] } },
    },
    observeState: fixture.observeState,
    failures: {
      unauthorized: {
        prepare() {
          phase = "unauthorized";
        },
        recoveries: () => recoveries,
      },
      abort: {
        prepare() {
          phase = "abort";
        },
        sent: () => sent.promise,
        requests: () => requests,
      },
      validation: {
        prepare() {
          phase = "validation";
        },
        data: { name: "", details: { tags: null } },
        fields: { name: ["Name is required"], "details.tags": ["Invalid tags"] },
      },
      bulk: {
        prepare() {
          phase = "bulk";
        },
        succeeded: [1],
        failed: [2],
        unconfirmed: [3],
      },
    },
  };
  return { harness, challenges: () => challenges, recoveryScheduled: recoveryScheduled.promise };
}

describe("REST failure contract", () => {
  it("should_validate_transport_failure_scenarios_when_fixture_mode_is_enabled", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { harness, challenges, recoveryScheduled } = transportHarness();
    const checked = expect(
      checkFailures(harness, harness.adapter.capabilities(harness.resource)),
    ).resolves.toBeUndefined();
    await recoveryScheduled;
    await vi.runAllTimersAsync();
    await checked;
    expect(challenges()).toBe(2);
    expect(await harness.observeState!()).toEqual([
      { ...RECORDS[0], ...harness.writes?.update },
      RECORDS[1],
      RECORDS[2],
    ]);
  });

  it("should_leave_transport_fixture_untouched_when_default_mode_is_used", async () => {
    const { harness, challenges } = transportHarness();
    await assertAdapterContract({ ...harness, mode: undefined });
    expect(challenges()).toBe(0);
    expect(await harness.observeState!()).toEqual(RECORDS);
  });
});
