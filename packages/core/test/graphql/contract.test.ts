import { required } from "./fixture.js";
import { describe, expect, it } from "vitest";
import { assertAdapterContract } from "../../src/testing/index.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import type { FilterOp, PlainRecord, Query } from "../../src/model/index.js";
import { ENDPOINT, QUERY, REGION_RECORDS, SDL, graphqlFixture } from "./fixture.js";

const EXTENDED = `${SDL}\nextend type Mutation { updateRegions(ids: [ID!]!, input: RegionUpdateInput!): BulkDispatchResult! deleteRegions(ids: [ID!]!): BulkDispatchResult! }`;

function queries(): NonNullable<AdapterContractHarness["queries"]> {
  const cases: { query: Query; records: PlainRecord[] }[] = [];
  const fieldValues = { id: "r1", name: "Lisbon", kind: "REGION", parentId: "r1" };
  for (const [field, value] of Object.entries(fieldValues)) {
    if (field === "kind") continue;
    const operators: FilterOp[] = ["eq", "in", ...(field === "name" ? ["contains" as const] : [])];
    for (const op of operators) {
      cases.push({
        query: {
          ...QUERY,
          filters: [{ field, op, value: op === "in" ? [value] : value }],
        },
        records: REGION_RECORDS.filter((r) => Reflect.get(r, field) === value),
      });
    }
  }
  for (const field of ["id", "name", "kind"] as const)
    cases.push({
      query: { ...QUERY, sort: [{ field, dir: "desc" }] },
      records: [...REGION_RECORDS].sort((a, b) => b[field].localeCompare(a[field])),
    });
  return cases;
}

function harness(native: boolean): AdapterContractHarness {
  const fixture = graphqlFixture(native ? EXTENDED : SDL);
  const generated = introspectGraphql(native ? EXTENDED : SDL, {
    endpoint: ENDPOINT,
    ...(native && {
      resources: { regions: { bulkUpdate: "updateRegions", bulkDelete: "deleteRegions" } },
    }),
  });
  let partial = false;
  Object.assign(fixture.root, {
    updateRegions: ({ ids, input }: { ids: string[]; input: PlainRecord }) => {
      const reject = partial;
      partial = false;
      return {
        results: ids.flatMap((id, index) => {
          if (reject && index === 2) return [];
          if (reject && index === 1)
            return [{ id, errors: [{ code: "VALIDATION", message: "Rejected" }] }];
          const result = fixture.root.updateRegion({ id, input });
          return [{ id, errors: result.errors }];
        }),
      };
    },
    deleteRegions: ({ ids }: { ids: string[] }) => ({
      results: ids.map((id) => ({ id, errors: fixture.root.deleteRegion({ id }).errors })),
    }),
  });
  let expired = false;
  let recoveries = 0;
  let requests = 0;
  let block = false;
  let sent: () => void = () => undefined;
  let waitForSent = Promise.resolve();
  const adapter = createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    headers: () => ({ Authorization: expired ? "Bearer expired" : "Bearer valid" }),
    recover: async () => {
      recoveries++;
      await Promise.resolve();
      expired = false;
      return true;
    },
    fetch: async (url, init) => {
      requests++;
      if (new Headers(init?.headers).get("authorization") === "Bearer expired")
        return new Response(null, { status: 401 });
      if (block) {
        block = false;
        sent();
        return new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), {
            once: true,
          }),
        );
      }
      return fixture.fetch(url, init);
    },
  });
  const missing = Array.from({ length: 105 }, (_, i) => `missing-${i}`);
  return {
    mode: "fixture",
    adapter,
    resource: required(generated.config.resources.find((r) => r.name === "regions")),
    records: REGION_RECORDS,
    missingId: "absent",
    queries: queries(),
    getMany: {
      ids: ["r2", ...missing, "r1", "r2"],
      records: [required(REGION_RECORDS[1]), required(REGION_RECORDS[0])],
      missing,
    },
    writes: {
      create: { name: "Faro", kind: "REGION", parentId: null },
      update: { name: "Revised" },
    },
    observeState: () => structuredClone(fixture.records),
    failures: {
      unauthorized: {
        prepare: () => {
          expired = true;
        },
        recoveries: () => recoveries,
      },
      abort: {
        prepare: () => {
          block = true;
          waitForSent = new Promise<void>((resolve) => {
            sent = resolve;
          });
        },
        sent: () => waitForSent,
        requests: () => requests,
      },
      validation: {
        prepare: () => undefined,
        data: { name: "invalid" },
        fields: { name: ["Name is reserved"] },
      },
      ...(native && {
        bulk: {
          prepare: () => {
            partial = true;
          },
          succeeded: ["r1"],
          failed: ["r2"],
          unconfirmed: ["r3"],
        },
      }),
    },
  };
}

describe("GraphQL SPI contract over MSW", () => {
  it.each([false, true])("should_pass_contract_when_native_bulk_is_%s", async (native) => {
    const fixture = harness(native);
    await assertAdapterContract(fixture);
    expect(fixture.adapter.capabilities(fixture.resource)).toMatchObject({
      getMany: "native",
      bulk: native ? "native" : "none",
      cursor: true,
      total: true,
      validateOnly: false,
      selectAllMatching: false,
    });
  });
});
