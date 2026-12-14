import { describe, expect, it } from "vitest";
import type { AdapterCapabilities, DataAdapter } from "../../src/adapter/index.js";
import type { Filter, PlainRecord, Query } from "../../src/model/index.js";
import { assertAdapterContract } from "../../src/testing/index.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import { makeField, makeResource } from "../factories.js";

const DESIGN = "c1";
const DOCS = "c2";
const QUERY: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 10 } };
const RECORDS: readonly PlainRecord[] = [
  { id: 1, title: "Brief", labels: [{ id: DESIGN }, { id: DOCS }] },
  { id: 2, title: "Spec", labels: [{ id: DOCS }] },
  { id: 3, title: "Plan", labels: [] },
];
const label = makeField({ name: "label", type: "object" });

function linked(record: PlainRecord): string[] {
  const value = record["labels"];
  return Array.isArray(value) ? value.map((item: { id: string }) => item.id) : [];
}

function matches(record: PlainRecord, filter: Filter): boolean {
  if (filter.op === "eq") return record[filter.field] === filter.value;
  const ids = (filter.value as string[]).filter((id) => linked(record).includes(id));
  return filter.op === "hasNone" ? ids.length === 0 : ids.length > 0;
}

function harness(
  labelsOps: AdapterCapabilities["filterOps"],
  queries: AdapterContractHarness["queries"],
  answer: (filter: Filter) => readonly PlainRecord[] = (filter) =>
    RECORDS.filter((record) => matches(record, filter)),
): AdapterContractHarness {
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      writes: false,
      filterOps: ["eq", "hasAny", "hasNone"],
    }),
    async list(_resource, query) {
      const [filter] = query.filters;
      const found = filter === undefined ? RECORDS : answer(filter);
      const { page } = query;
      const offset = page.kind === "offset" ? (page.page - 1) * page.perPage : 0;
      const size = page.kind === "offset" ? page.perPage : page.first;
      return { items: found.slice(offset, offset + size), total: found.length };
    },
    async get(_resource, id) {
      return RECORDS.find((record) => record["id"] === id)!;
    },
  };
  return {
    adapter,
    resource: makeResource({
      name: "tasks",
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true, filterOps: [] }),
        makeField({ name: "title" }),
        makeField({ name: "labels", type: "list", items: label, filterOps: labelsOps }),
      ],
      operations: { list: true, get: true, create: false, update: false, delete: false },
    }),
    records: RECORDS,
    queries,
  };
}

const byTitle = {
  query: { ...QUERY, filters: [{ field: "title", op: "eq", value: "Spec" }] } satisfies Query,
};

describe("assertAdapterContract membership", () => {
  it("should_ask_for_membership_queries_only_when_the_field_is_a_list", async () => {
    const run = assertAdapterContract(harness(undefined, [{ ...byTitle, records: [RECORDS[1]!] }]));

    await expect(run).rejects.toThrow(/labels\.hasAny/);
    await expect(run).rejects.not.toThrow(/title\.hasAny/);
  });

  it("should_complete_when_membership_results_link_the_ids", async () => {
    const any = { field: "labels", op: "hasAny", value: [DESIGN] } as const;
    const none = { field: "labels", op: "hasNone", value: [DESIGN] } as const;

    await expect(
      assertAdapterContract(
        harness(
          ["hasAny", "hasNone"],
          [
            { ...byTitle, records: [RECORDS[1]!] },
            { query: { ...QUERY, filters: [any] }, records: [RECORDS[0]!] },
            { query: { ...QUERY, filters: [none] }, records: [RECORDS[1]!, RECORDS[2]!] },
          ],
        ),
      ),
    ).resolves.toBeUndefined();
  });

  it("should_reject_membership_results_when_a_record_does_not_link_the_ids", async () => {
    const any = { field: "labels", op: "hasAny", value: [DESIGN] } as const;

    await expect(
      assertAdapterContract(
        harness(
          ["hasAny"],
          [
            { ...byTitle, records: [RECORDS[1]!] },
            { query: { ...QUERY, filters: [any] }, records: [RECORDS[1]!] },
          ],
          (filter) => (filter.field === "labels" ? [RECORDS[1]!] : [RECORDS[1]!]),
        ),
      ),
    ).rejects.toThrow(/membership/);
  });
});
