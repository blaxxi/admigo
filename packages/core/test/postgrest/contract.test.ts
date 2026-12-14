import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { checkReads } from "../../src/testing/reads.js";
import { checkFailures } from "../../src/testing/failures.js";
import { checkBulk, checkWrites } from "../../src/testing/writes.js";
import { assertAdapterContract } from "../../src/testing/index.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import type { Filter, PlainRecord, Query } from "../../src/model/index.js";
import { createPostgrestAdapter, introspectPostgrest } from "../../src/postgrest/index.js";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { BASE, postgrestFixture, RECORDS } from "./fixture.js";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
const QUERY: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 3 } };

function canonicalMatch(row: PlainRecord, filter: Filter): boolean {
  const actual = row[filter.field],
    expected = filter.value;
  switch (filter.op) {
    case "eq":
      return JSON.stringify(actual) === JSON.stringify(expected);
    case "neq":
      return JSON.stringify(actual) !== JSON.stringify(expected);
    case "in":
      return (expected as unknown[]).includes(actual);
    case "notIn":
      return !(expected as unknown[]).includes(actual);
    case "isNull":
      return expected ? actual === null : actual !== null;
    case "contains":
      return Array.isArray(actual)
        ? (expected as unknown[]).every((item) => actual.includes(item))
        : actual !== null && String(actual).toLowerCase().includes(String(expected).toLowerCase());
    case "startsWith":
      return (
        actual !== null && String(actual).toLowerCase().startsWith(String(expected).toLowerCase())
      );
    case "lt":
      return actual !== null && String(actual) < String(expected);
    case "lte":
      return actual !== null && String(actual) <= String(expected);
    case "gt":
      return actual !== null && String(actual) > String(expected);
    case "gte":
      return actual !== null && String(actual) >= String(expected);
    case "hasAny":
    case "hasAll":
    case "hasNone": {
      const members = Array.isArray(actual) ? actual.map(String) : [];
      const wanted = (expected as unknown[]).map(String);
      if (filter.op === "hasAll") return wanted.every((id) => members.includes(id));
      const any = wanted.some((id) => members.includes(id));
      return filter.op === "hasAny" ? any : !any;
    }
  }
}

function harness(): AdapterContractHarness {
  const inferred = introspectPostgrest(spec, { baseUrl: BASE });
  const resource = {
    ...inferred.config.resources.find((r) => r.name === "profiles")!,
    search: true,
  };
  const fixture = postgrestFixture();
  server.use(...fixture.handlers);
  const adapter = createPostgrestAdapter(inferred.config, {
    resources: {
      ...inferred.resources,
      profiles: { ...inferred.resources["profiles"], search: { field: "name" } },
    },
    maxIdsPerRequest: 1,
    count: "exact",
    headers: fixture.headers,
    recover: fixture.recover,
  });
  const queries: NonNullable<AdapterContractHarness["queries"]>[number][] = [
    { query: { ...QUERY, search: "Amber" }, records: [RECORDS[0]!] },
  ];
  for (const field of resource.fields) {
    const sample = RECORDS.find((row) => row[field.name] !== null)?.[field.name];
    for (const op of field.filterOps ?? []) {
      const value = op === "in" ? [sample] : op === "isNull" ? true : sample;
      const filter = { field: field.name, op, value };
      const matches = RECORDS.filter((row) => canonicalMatch(row, filter));
      queries.push({
        query: { ...QUERY, filters: [filter], page: { kind: "offset", page: 1, perPage: 2 } },
        records: matches.slice(0, 2),
        total: matches.length,
      });
    }
    if (field.sortable)
      queries.push({
        query: {
          ...QUERY,
          sort: [{ field: field.name, dir: "desc" }],
          page: { kind: "offset", page: 1, perPage: 2 },
        },
        records: RECORDS.toSorted((a, b) =>
          String(b[field.name]).localeCompare(String(a[field.name])),
        ).slice(0, 2),
        total: 3,
      });
  }
  const missing = Array.from({ length: 101 }, (_, i) => `missing-${i}`);
  return {
    mode: "fixture",
    adapter,
    resource,
    records: RECORDS,
    missingId: "missing",
    queries,
    getMany: { ids: ["p3", ...missing, "p1", "p3"], records: [RECORDS[2]!, RECORDS[0]!], missing },
    bulk: {
      query: { ...QUERY, filters: [{ field: "locale", op: "eq", value: "en-US" }] },
      except: ["p3"],
      ids: ["p1"],
    },
    writes: {
      create: {
        name: "Dune",
        locale: "en-US",
        timezone: "Europe/Lisbon",
        phones: ["444"],
        socials: { unknown: [1, { nested: true }] },
      },
      update: { name: "Revised" },
    },
    observeState: fixture.observeState,
    failures: fixture.failures,
  };
}

describe("PostgREST contract over fixture-derived HTTP", () => {
  it("should_preserve_query_and_read_semantics_when_using_http", async () => {
    const input = harness();
    await checkReads(input, input.adapter.capabilities(input.resource));
  }, 30000);
  it("should_classify_partial_delivery_when_requests_fail", async () => {
    const input = harness();
    await checkFailures(input, input.adapter.capabilities(input.resource));
  }, 30000);
  it("should_persist_only_selected_rows_when_writes_are_valid", async () => {
    const input = harness();
    const caps = input.adapter.capabilities(input.resource);
    const remaining = await checkWrites(input, caps);
    await checkBulk(input, caps, remaining);
  }, 30000);
  it("should_satisfy_contract_when_using_fixture_derived_http", async () => {
    const input = harness();
    await assertAdapterContract(input);
    expect(((await input.observeState!()) as PlainRecord[]).map((row) => row["id"])).toEqual([
      "p2",
      "p3",
    ]);
  }, 30000);
});
