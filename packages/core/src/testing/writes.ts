import type { AdapterCapabilities } from "../adapter/types.js";
import type { BulkSelection, Id } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import type { AdapterContractHarness } from "./types.js";
import { assertEqual, assertFields, assertId, check, idOf, requireContract } from "./assertions.js";
import { firstQuery } from "./reads.js";
import { assertShape } from "./shape.js";

export async function persisted<T extends object>(
  harness: AdapterContractHarness<T>,
  id: Id,
): Promise<T> {
  const { adapter, resource } = harness;
  if (resource.operations.get) {
    const record = await adapter.get(resource, id);
    assertShape(record, resource.fields);
    return record;
  }
  requireContract(resource.operations.list, "A readable resource is required to verify writes");
  const result = await adapter.list(
    resource,
    firstQuery(adapter.capabilities(resource), harness.records.length + 1),
  );
  const record = result.items.find((record) => String(idOf(record, resource)) === String(id));
  requireContract(record !== undefined, "Written record was not persisted");
  assertShape(record, resource.fields);
  return record;
}

export async function snapshots<T extends object>(
  harness: AdapterContractHarness<T>,
  ids: readonly Id[],
): Promise<readonly T[]> {
  const records: T[] = [];
  for (const id of ids) records.push(structuredClone(await persisted(harness, id)));
  return records;
}

export async function unchanged<T extends object>(
  harness: AdapterContractHarness<T>,
  records: readonly T[],
): Promise<void> {
  for (const record of records) {
    assertEqual(
      await persisted(harness, idOf(record, harness.resource)),
      record,
      "Unselected records must remain unchanged",
    );
  }
}

async function deleted<T extends object>(
  harness: AdapterContractHarness<T>,
  id: Id,
): Promise<void> {
  const { adapter, resource } = harness;
  if (resource.operations.get) {
    let missing = false;
    try {
      await adapter.get(resource, id);
    } catch (error) {
      requireContract(
        isRecord(error) && error["kind"] === "notFound",
        "Reading a deleted record must fail with notFound",
      );
      missing = true;
    }
    requireContract(missing, "Deleted record is still accessible");
  }
  if (resource.operations.list) {
    const result = await adapter.list(
      resource,
      firstQuery(adapter.capabilities(resource), harness.records.length + 1),
    );
    requireContract(
      result.items.every((record) => String(idOf(record, resource)) !== String(id)),
      "Deleted record remains in list results",
    );
  }
  requireContract(
    resource.operations.get || resource.operations.list,
    "A readable resource is required to verify deletes",
  );
}

export async function checkValidation<T extends object>(
  harness: AdapterContractHarness<T>,
  caps: AdapterCapabilities,
): Promise<void> {
  const { adapter, resource, writes, observeState } = harness;
  if (!caps.validateOnly || caps.writes === false) return;
  for (const mode of ["create", "update"] as const) {
    if (!resource.operations[mode]) continue;
    await check(resource, `validate.${mode}`, async () => {
      requireContract(
        observeState !== undefined,
        "Provide observeState to verify validate-only does not persist",
      );
      const data = writes?.[mode];
      requireContract(data !== undefined, `Provide writes.${mode} to check validate-only`);
      const before = structuredClone(await observeState());
      await adapter.validate!(resource, {
        mode,
        ...(mode === "update" && { id: idOf(harness.records[0], resource) }),
        data: structuredClone(data),
      });
      assertEqual(await observeState(), before, "Validate-only must never persist data");
    });
  }
}

export async function checkWrites<T extends object>(
  harness: AdapterContractHarness<T>,
  caps: AdapterCapabilities,
): Promise<Id[]> {
  const { adapter, resource, writes } = harness;
  const remaining = harness.records.map((record) => idOf(record, resource));
  if (caps.writes === false) return remaining;
  let id = remaining[0]!;
  if (resource.operations.create) {
    await check(resource, "create", async () => {
      requireContract(
        writes?.create !== undefined,
        "Provide writes.create for the declared operation",
      );
      const actual = await adapter.create!(resource, structuredClone(writes.create));
      assertShape(actual, resource.fields);
      id = assertFields(actual, writes.create, resource);
      requireContract(
        !remaining.some((existing) => String(existing) === String(id)),
        "Create must allocate a new record id",
      );
      assertFields(await persisted(harness, id), writes.create, resource);
      remaining.push(id);
    });
  }
  if (resource.operations.update) {
    await check(resource, "update", async () => {
      requireContract(
        writes?.update !== undefined,
        "Provide writes.update for the declared operation",
      );
      const actual = await adapter.update!(resource, id, structuredClone(writes.update));
      assertShape(actual, resource.fields);
      const returnedId = assertFields(actual, writes.update, resource);
      assertEqual(String(returnedId), String(id), "Update changed the record id");
      id = returnedId;
      assertFields(await persisted(harness, id), writes.update, resource);
    });
  }
  if (resource.operations.delete) {
    await check(resource, "delete", async () => {
      const others = await snapshots(
        harness,
        remaining.filter((other) => String(other) !== String(id)),
      );
      const result = await adapter.delete!(resource, id);
      requireContract(result === undefined, "Delete must resolve without a record");
      await deleted(harness, id);
      await unchanged(harness, others);
      remaining.splice(
        remaining.findIndex((other) => String(other) === String(id)),
        1,
      );
    });
  }
  return remaining;
}

function assertBulk(actual: unknown, ids: readonly Id[]): void {
  requireContract(isRecord(actual), "Bulk result must be an object");
  for (const key of ["succeeded", "failed", "unconfirmed"] as const) {
    requireContract(Array.isArray(actual[key]), `Bulk result ${key} must be an array`);
  }
  const succeeded = actual["succeeded"];
  requireContract(Array.isArray(succeeded), "Bulk result succeeded must be an array");
  succeeded.forEach(assertId);
  assertEqual(
    succeeded.map(String).sort(),
    ids.map(String).sort(),
    "Bulk result must report every selected id exactly once",
  );
  assertEqual(actual["failed"], [], "Valid fixture writes must not fail");
  assertEqual(actual["unconfirmed"], [], "Fixture writes must be confirmed");
}

export async function checkBulk<T extends object>(
  harness: AdapterContractHarness<T>,
  caps: AdapterCapabilities,
  remaining: readonly Id[],
): Promise<void> {
  const { adapter, resource, writes } = harness;
  if (caps.bulk === "none" || caps.writes === false) return;
  let ids = remaining.slice(0, 2);
  let selection: BulkSelection = { kind: "ids", ids };
  if (caps.selectAllMatching) {
    await check(resource, "bulk.query", async () => {
      const fixture = harness.bulk;
      requireContract(fixture !== undefined, "Provide bulk query selection with except");
      requireContract(fixture.except.length > 0, "Query selection must exclude a matching record");
      requireContract(fixture.query.filters.length > 0, "Query selection must contain a filter");
      requireContract(
        fixture.query.filters.every(
          (filter) =>
            !["contains", "startsWith"].includes(filter.op) ||
            (filter.value !== "" &&
              !(Array.isArray(filter.value) && !filter.value.length) &&
              !(
                typeof filter.value === "object" &&
                filter.value !== null &&
                !Object.keys(filter.value).length
              )),
        ),
        "Query selection must use a nonempty pattern",
      );
      requireContract(fixture.ids.length > 0, "Query selection must include a matching record");
      const result = await adapter.list(resource, fixture.query);
      const matching = result.items.map((record) => String(idOf(record, resource)));
      requireContract(
        fixture.except.some((id) => matching.includes(String(id))),
        "Query selection must exclude a matching record",
      );
      requireContract(
        remaining.some(
          (id) =>
            !matching.includes(String(id)) &&
            !fixture.except.some((excluded) => String(excluded) === String(id)),
        ),
        "Provide a nonmatching, nonexcluded surviving record to check the query filter",
      );
      assertEqual(
        matching.filter((id) => !fixture.except.some((other) => String(other) === id)).sort(),
        fixture.ids.map(String).sort(),
        "Query selection ids must match the query after exclusions",
      );
      ids = [...fixture.ids];
      selection = { kind: "query", query: fixture.query, except: fixture.except };
    });
  }
  const others = remaining.filter((id) => !ids.some((selected) => String(selected) === String(id)));
  if (resource.operations.update) {
    await check(resource, "updateMany", async () => {
      requireContract(
        others.length > 0,
        "Provide at least three surviving records to check bulk writes leave unselected records unchanged",
      );
      requireContract(writes?.update !== undefined, "Provide writes.update for bulk writes");
      const before = await snapshots(harness, others);
      const result = await adapter.updateMany!(resource, selection, structuredClone(writes.update));
      assertBulk(result, ids);
      for (const id of ids) assertFields(await persisted(harness, id), writes.update, resource);
      await unchanged(harness, before);
    });
  }
  if (resource.operations.delete) {
    const queryFixture = harness.bulk;
    if (caps.selectAllMatching && queryFixture !== undefined) {
      await check(resource, "bulk.query.fixture", async () => {
        const result = await adapter.list(resource, queryFixture.query);
        const selected = result.items
          .map((record) => String(idOf(record, resource)))
          .filter((id) => !queryFixture.except.some((excluded) => String(excluded) === id));
        assertEqual(
          selected.sort(),
          ids.map(String).sort(),
          "writes.update must preserve bulk query membership; provide an update fixture that keeps the selected records matching",
        );
      });
    }
    await check(resource, "deleteMany", async () => {
      requireContract(
        others.length > 0,
        "Provide at least three surviving records to check bulk writes leave unselected records unchanged",
      );
      const before = await snapshots(harness, others);
      assertBulk(await adapter.deleteMany!(resource, selection), ids);
      for (const id of ids) await deleted(harness, id);
      await unchanged(harness, before);
    });
  }
}
