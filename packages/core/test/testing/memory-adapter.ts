import type { AdapterCapabilities, DataAdapter } from "../../src/adapter/index.js";
import { AdminError } from "../../src/errors.js";
import type { Id, PlainRecord, Query } from "../../src/model/index.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import { makeField, makeResource } from "../factories.js";

export const RECORDS = [
  { id: 1, name: "Amber", rank: 30, details: { tags: ["warm", "glass"] } },
  { id: 2, name: "Birch", rank: 10, details: { tags: ["wood"] } },
  { id: 3, name: "Cobalt", rank: 20, details: { tags: [] } },
];

export const QUERY: Query = {
  filters: [],
  sort: [],
  page: { kind: "offset", page: 1, perPage: 10 },
};

export function memoryHarness(
  overrides: Partial<DataAdapter> = {},
  capabilities: Partial<AdapterCapabilities> = {},
): AdapterContractHarness {
  const records = new Map<string, PlainRecord>(
    RECORDS.map((record) => [String(record.id), structuredClone(record)]),
  );
  let nextId = 10;
  let failure: "validation" | "bulk" | undefined;
  const read = (id: Id) => {
    const record = records.get(String(id));
    if (record === undefined) throw new AdminError("notFound", "Missing record");
    return structuredClone(record);
  };
  const caps: AdapterCapabilities = {
    getMany: "native",
    bulk: "fanout",
    selectAllMatching: false,
    search: false,
    cursor: false,
    total: true,
    writes: true,
    validateOnly: true,
    filterOps: ["eq"],
    ...capabilities,
  };
  const adapter: DataAdapter = {
    capabilities: () => caps,
    async list(_resource, query) {
      let found = [...records.values()];
      for (const filter of query.filters) {
        if (filter.op !== "eq") throw new Error("Unsupported filter");
        found = found.filter((record) => record[filter.field] === filter.value);
      }
      for (const sort of [...query.sort].reverse()) {
        found.sort((a, b) => {
          const left = a[sort.field] as string | number;
          const right = b[sort.field] as string | number;
          const order = left < right ? -1 : left > right ? 1 : 0;
          return sort.dir === "asc" ? order : -order;
        });
      }
      const { page } = query;
      const offset =
        page.kind === "offset" ? (page.page - 1) * page.perPage : Number(page.after ?? 0);
      const size = page.kind === "offset" ? page.perPage : page.first;
      return {
        items: structuredClone(found.slice(offset, offset + size)),
        ...(caps.total && { total: found.length }),
        ...(page.kind === "cursor" &&
          offset + size < found.length && {
            nextCursor: String(offset + size),
          }),
      };
    },
    async get(_resource, id) {
      return read(id);
    },
    async getMany(_resource, ids) {
      const unique = [...new Set(ids)];
      return {
        records: unique.filter((id) => records.has(String(id))).map(read),
        missing: unique.filter((id) => !records.has(String(id))),
      };
    },
    async create(_resource, data) {
      const record = { ...structuredClone(data), id: nextId++ };
      records.set(String(record.id), record);
      return structuredClone(record);
    },
    async update(_resource, id, data) {
      if (failure === "validation") {
        failure = undefined;
        throw new AdminError("validation", "Invalid name", {
          status: 422,
          delivery: "answered",
          fieldErrors: { name: ["Name is required"] },
        });
      }
      const record = { ...read(id), ...structuredClone(data) };
      records.set(String(id), record);
      return structuredClone(record);
    },
    async delete(_resource, id) {
      records.delete(String(id));
    },
    async updateMany(resource, selection, data) {
      if (selection.kind !== "ids") throw new Error("Only explicit selections are supported");
      if (failure === "bulk") {
        failure = undefined;
        await adapter.update!(resource, 1, data);
        return {
          succeeded: [1],
          failed: [
            {
              id: 2,
              error: new AdminError("validation", "Invalid name", { delivery: "answered" }),
            },
          ],
          unconfirmed: [
            { id: 3, error: new AdminError("network", "Response lost", { delivery: "sent" }) },
          ],
        };
      }
      for (const id of selection.ids) await adapter.update!(resource, id, data);
      return { succeeded: [...selection.ids], failed: [], unconfirmed: [] };
    },
    async deleteMany(resource, selection) {
      if (selection.kind !== "ids") throw new Error("Only explicit selections are supported");
      for (const id of selection.ids) await adapter.delete!(resource, id);
      return { succeeded: [...selection.ids], failed: [], unconfirmed: [] };
    },
    async validate() {},
    ...overrides,
  };
  return {
    mode: "fixture",
    adapter,
    resource: makeResource({
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true, filterOps: [] }),
        makeField({ name: "name", filterOps: ["eq"], sortable: true }),
        makeField({ name: "rank", type: "integer", sortable: false, filterOps: [] }),
      ],
    }),
    records: RECORDS,
    missingId: 999,
    queries: [
      {
        query: { ...QUERY, filters: [{ field: "name", op: "eq", value: "Birch" }] },
        records: [RECORDS[1]!],
        total: 1,
      },
      {
        query: { ...QUERY, sort: [{ field: "name", dir: "desc" }] },
        records: [RECORDS[2]!, RECORDS[1]!, RECORDS[0]!],
        total: 3,
      },
    ],
    writes: {
      create: { name: "Dune", rank: 40, details: { tags: ["sand"] } },
      update: { name: "Dune revised", details: { tags: ["sand", "stone"] } },
    },
    observeState: () => [...records.values()],
    failures: {
      validation: {
        prepare() {
          failure = "validation";
        },
        data: { name: "" },
        fields: { name: ["Name is required"] },
      },
      bulk: {
        prepare() {
          failure = "bulk";
        },
        succeeded: [1],
        failed: [2],
        unconfirmed: [3],
      },
    },
  };
}
