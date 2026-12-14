import type { AdapterCapabilities } from "../adapter/types.js";
import { isMembershipOp } from "../model/index.js";
import type { FieldDef, Filter, ListResult, Page, Query, ResourceDef } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { MAX_IDS_PER_REQUEST } from "../internal/limits.js";
import type { AdapterContractHarness } from "./types.js";
import { assertShape } from "./shape.js";
import {
  assertEqual,
  assertId,
  assertRecords,
  check,
  idOf,
  requireContract,
} from "./assertions.js";

function assertReadRecords(
  actual: unknown,
  expected: readonly object[],
  resource: ResourceDef,
): void {
  assertRecords(actual, expected, resource);
  requireContract(Array.isArray(actual), "Records must be an array");
  for (const record of actual) assertShape(record, resource.fields);
}

export function firstQuery(capabilities: AdapterCapabilities, size: number): Query {
  return {
    filters: [],
    sort: [],
    page: capabilities.cursor
      ? { kind: "cursor", first: size }
      : { kind: "offset", page: 1, perPage: size },
  };
}

function positiveInteger(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function assertPagination(value: unknown): void {
  requireContract(isRecord(value), "List pagination must be an object");
  for (const relation of ["next", "prev", "last"]) {
    const page = value[relation];
    if (page === undefined) continue;
    requireContract(isRecord(page), `Pagination ${relation} must be a Page object`);
    if (page["kind"] === "offset") {
      requireContract(
        positiveInteger(page["page"]) && positiveInteger(page["perPage"]),
        "Offset pages need positive integer page and perPage values",
      );
    } else {
      requireContract(page["kind"] === "cursor", "Pagination kind must be offset or cursor");
      requireContract(
        positiveInteger(page["first"]),
        "Cursor pages need a positive integer first value",
      );
      requireContract(
        page["after"] === undefined || typeof page["after"] === "string",
        "Cursor page after must be a string",
      );
    }
  }
}

function assertList<T extends object>(
  result: unknown,
  expected: readonly T[],
  total: number,
  resource: ResourceDef,
  caps: AdapterCapabilities,
): asserts result is ListResult<T> {
  requireContract(isRecord(result), "A list result must be an object");
  assertReadRecords(result["items"], expected, resource);
  const count = result["total"];
  if (count !== undefined || caps.total) {
    requireContract(
      typeof count === "number" && Number.isSafeInteger(count) && count >= 0,
      "List total must be a non-negative integer",
    );
    assertEqual(count, total, "List total does not match the fixture");
  }
  requireContract(
    result["nextCursor"] === undefined || typeof result["nextCursor"] === "string",
    "List nextCursor must be a string",
  );
  if (result["pagination"] !== undefined) assertPagination(result["pagination"]);
}

function filterAllowed(resource: ResourceDef, caps: AdapterCapabilities, filter: Filter): boolean {
  const field = resource.fields.find((field) => field.name === filter.field);
  return (
    field !== undefined &&
    (field.filterOps === undefined || field.filterOps.includes(filter.op)) &&
    (caps.filterOps === undefined || caps.filterOps.includes(filter.op))
  );
}

function queryAllowed(resource: ResourceDef, caps: AdapterCapabilities, query: Query): boolean {
  return (
    query.filters.every((filter) => filterAllowed(resource, caps, filter)) &&
    query.sort.every((sort) =>
      resource.fields.some((field) => field.name === sort.field && field.sortable !== false),
    ) &&
    (query.search === undefined || (caps.search && resource.search !== false))
  );
}

function declaredOps(field: FieldDef, caps: AdapterCapabilities): readonly Filter["op"][] {
  if (field.filterOps !== undefined) return field.filterOps;
  return (caps.filterOps ?? []).filter((op) => isMembershipOp(op) === (field.type === "list"));
}

function linkedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item: unknown) => String(isRecord(item) ? item["id"] : item));
}

function assertMembership(items: readonly object[], filters: readonly Filter[]): void {
  for (const filter of filters) {
    if (!isMembershipOp(filter.op)) continue;
    const wanted = Array.isArray(filter.value) ? filter.value.map(String) : [];
    for (const item of items) {
      if (!isRecord(item) || !Array.isArray(item[filter.field])) continue;
      const linked = linkedIds(item[filter.field]);
      const found = wanted.filter((id) => linked.includes(id)).length;
      const kept =
        filter.op === "hasAll"
          ? found === wanted.length
          : filter.op === "hasAny"
            ? found > 0
            : found === 0;
      requireContract(kept, `A record breaks the ${filter.field}.${filter.op} membership filter`);
    }
  }
}

async function checkQueries<T extends object>(
  harness: AdapterContractHarness<T>,
  caps: AdapterCapabilities,
): Promise<void> {
  const { adapter, resource } = harness;
  const queries = (harness.queries ?? []).filter(({ query }) =>
    queryAllowed(resource, caps, query),
  );
  await check(resource, "queries", async () => {
    if (caps.search && resource.search !== false) {
      requireContract(
        queries.some(({ query }) => typeof query.search === "string" && query.search.length > 0),
        "Provide queries with expected records for search",
      );
    }
    if (caps.getMany === "filterIn") {
      requireContract(
        queries.some(({ query }) =>
          query.filters.some((filter) => filter.field === resource.idField && filter.op === "in"),
        ),
        `Provide queries with expected records for filter ${resource.idField}.in`,
      );
    }
    for (const field of resource.fields) {
      for (const op of declaredOps(field, caps)) {
        if (caps.filterOps !== undefined && !caps.filterOps.includes(op)) continue;
        requireContract(
          queries.some(({ query }) =>
            query.filters.some((filter) => filter.field === field.name && filter.op === op),
          ),
          `Provide queries with expected records for filter ${field.name}.${op}`,
        );
      }
      if (field.sortable === true) {
        requireContract(
          queries.some(({ query }) => query.sort.some((sort) => sort.field === field.name)),
          `Provide queries with expected records for sorting ${field.name}`,
        );
      }
    }
  });
  for (const [index, fixture] of queries.entries()) {
    await check(resource, `query[${index}]`, async () => {
      const result = await adapter.list(resource, fixture.query);
      assertList(result, fixture.records, fixture.total ?? fixture.records.length, resource, caps);
      assertMembership(result.items, fixture.query.filters);
    });
  }
}

export async function checkReads<T extends object>(
  harness: AdapterContractHarness<T>,
  caps: AdapterCapabilities,
): Promise<void> {
  const { adapter, resource, records } = harness;
  if (resource.operations.list) {
    await check(resource, "list", async () => {
      const result = await adapter.list(resource, firstQuery(caps, records.length));
      assertList(result, records, records.length, resource, caps);
    });
    await check(resource, "pagination", async () => {
      requireContract(
        records.length >= 2,
        "Provide at least two ordered fixture records to check pagination",
      );
      const query = firstQuery(caps, 1);
      const first = await adapter.list(resource, query);
      assertList(first, records.slice(0, 1), records.length, resource, caps);
      let page: Page;
      if (caps.cursor) {
        requireContract(
          typeof first.nextCursor === "string",
          "The first page must provide a nextCursor",
        );
        page = { kind: "cursor", first: 1, after: first.nextCursor };
      } else {
        page = { kind: "offset", page: 2, perPage: 1 };
      }
      const second = await adapter.list(resource, { ...query, page });
      assertList(second, records.slice(1, 2), records.length, resource, caps);
    });
    await checkQueries(harness, caps);
  }
  if (resource.operations.get) {
    await check(resource, "get", async () => {
      for (const record of records) {
        const actual = await adapter.get(resource, idOf(record, resource));
        idOf(actual, resource);
        assertEqual(actual, record, "Returned record does not match the fixture");
      }
    });
  }
  if (adapter.getMany !== undefined) {
    await check(resource, "getMany", async () => {
      const missing = harness.missingId;
      assertId(missing);
      requireContract(
        records.every((record) => String(idOf(record, resource)) !== String(missing)),
        "missingId must not identify a fixture record",
      );
      const expected = records.length > 1 ? [records.at(-1)!, records[0]!] : [...records];
      const ids = expected.map((record) => idOf(record, resource));
      const actual = await adapter.getMany!(resource, [...ids, missing, ...ids.slice(0, 1)]);
      requireContract(isRecord(actual), "getMany must return an object");
      assertReadRecords(actual.records, expected, resource);
      assertEqual(actual.missing, [missing], "getMany must report missing ids without duplicates");
      const empty = await adapter.getMany!(resource, []);
      requireContract(isRecord(empty), "getMany must return an object");
      assertReadRecords(empty.records, [], resource);
      assertEqual(empty.missing, [], "getMany of no ids must be empty");
    });
    if (caps.getMany === "filterIn" || harness.getMany !== undefined) {
      await check(resource, "getMany.large", async () => {
        const fixture = harness.getMany;
        requireContract(fixture !== undefined, "Provide getMany with a large lookup fixture");
        fixture.ids.forEach(assertId);
        requireContract(
          new Set(fixture.ids.map(String)).size > MAX_IDS_PER_REQUEST,
          `Provide more than ${MAX_IDS_PER_REQUEST} unique ids for getMany`,
        );
        const actual = await adapter.getMany!(resource, fixture.ids);
        requireContract(isRecord(actual), "getMany must return an object");
        assertReadRecords(actual.records, fixture.records, resource);
        assertEqual(actual.missing, fixture.missing, "Large getMany must report all missing ids");
      });
    }
  }
}
