import type { AdapterCapabilities } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import type { AdminErrorDelivery, AdminErrorKind } from "../errors.js";
import type { Id } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import type { AdapterContractHarness } from "./types.js";
import { assertEqual, assertFields, assertId, check, idOf, requireContract } from "./assertions.js";
import { persisted, snapshots, unchanged } from "./writes.js";

async function rejection(
  run: Promise<unknown>,
  kind: AdminErrorKind,
  delivery: AdminErrorDelivery,
): Promise<AdminError> {
  let failure: unknown;
  try {
    await run;
  } catch (error) {
    failure = error;
  }
  requireContract(failure instanceof AdminError, "Operation must reject with AdminError");
  assertEqual(failure.kind, kind, "Error kind does not match the failure");
  assertEqual(failure.delivery, delivery, "Error delivery does not match the failure");
  return failure;
}

async function checkUnauthorized<T extends object>(
  harness: AdapterContractHarness<T>,
): Promise<void> {
  const fixture = harness.failures?.unauthorized;
  if (fixture === undefined) return;
  const { adapter, resource, records } = harness;
  await check(resource, "unauthorized", async () => {
    requireContract(resource.operations.get && records.length >= 2, "Provide two readable records");
    await fixture.prepare();
    const before = fixture.recoveries();
    const expected = records.slice(0, 2);
    const actual = await Promise.all(
      expected.map((record) => adapter.get(resource, idOf(record, resource))),
    );
    assertEqual(actual, expected, "Unauthorized reads must retry successfully");
    assertEqual(fixture.recoveries() - before, 1, "Unauthorized recovery must be single-flight");
  });
}

async function checkAbort<T extends object>(harness: AdapterContractHarness<T>): Promise<void> {
  const fixture = harness.failures?.abort;
  if (fixture === undefined) return;
  const { adapter, resource } = harness;
  await check(resource, "abort", async () => {
    requireContract(resource.operations.get, "Abort checks require a readable record");
    const id = idOf(harness.records[0], resource);
    const before = fixture.requests();
    const aborted = AbortSignal.abort();
    await rejection(adapter.get(resource, id, { signal: aborted }), "network", "notSent");
    assertEqual(fixture.requests(), before, "Pre-aborted requests must not reach the transport");
    await fixture.prepare();
    const controller = new AbortController();
    const result = adapter.get(resource, id, { signal: controller.signal });
    const checked = rejection(result, "network", "sent");
    await fixture.sent();
    controller.abort();
    await checked;
  });
}

async function checkFieldErrors<T extends object>(
  harness: AdapterContractHarness<T>,
): Promise<void> {
  const fixture = harness.failures?.validation;
  const { adapter, resource, observeState } = harness;
  await check(resource, "update.validation.fields", async () => {
    requireContract(fixture !== undefined, "Provide failures.validation for declared update");
    requireContract(
      resource.operations.update && adapter.update,
      "Field error checks require update",
    );
    requireContract(observeState !== undefined, "Provide observeState for rejected writes");
    const before = structuredClone(await observeState());
    await fixture.prepare();
    const error = await rejection(
      adapter.update(resource, idOf(harness.records[0], resource), structuredClone(fixture.data)),
      "validation",
      "answered",
    );
    assertEqual(
      error.status,
      fixture.status ?? 422,
      "Validation error must preserve its HTTP status",
    );
    assertEqual(error.fieldErrors, fixture.fields, "Validation error must preserve field errors");
    assertEqual(await observeState(), before, "Rejected validation must not persist data");
  });
}

function failureIds(value: unknown, uncertain: boolean): Id[] {
  requireContract(Array.isArray(value), "Bulk failures must be an array");
  return value.map((failure) => {
    requireContract(isRecord(failure), "Bulk failure must be an object");
    const { id, error } = failure;
    assertId(id);
    requireContract(error instanceof AdminError, "Bulk failure must contain AdminError");
    requireContract(
      uncertain ? error.delivery !== "notSent" : error.delivery !== "sent",
      "Bulk failure delivery must match its classification",
    );
    return id;
  });
}

async function checkPartialBulk<T extends object>(
  harness: AdapterContractHarness<T>,
): Promise<void> {
  const fixture = harness.failures?.bulk;
  const { adapter, resource, writes } = harness;
  await check(resource, "updateMany.bulk.partial", async () => {
    requireContract(fixture !== undefined, "Provide failures.bulk for declared bulk update");
    requireContract(
      fixture.succeeded.length > 0 && fixture.failed.length > 0 && fixture.unconfirmed.length > 0,
      "Provide succeeded, failed, and unconfirmed ids for partial bulk checks",
    );
    requireContract(
      resource.operations.update && adapter.updateMany,
      "Partial bulk checks require updateMany",
    );
    requireContract(writes?.update !== undefined, "Provide writes.update for partial bulk checks");
    const ids = [...fixture.succeeded, ...fixture.failed, ...fixture.unconfirmed];
    ids.forEach(assertId);
    requireContract(
      new Set(ids.map(String)).size === ids.length,
      "Partial bulk fixture ids must be unique",
    );
    const before = await snapshots(harness, fixture.failed);
    await fixture.prepare();
    const actual: unknown = await adapter.updateMany(
      resource,
      { kind: "ids", ids },
      structuredClone(writes.update),
    );
    requireContract(isRecord(actual), "Bulk result must be an object");
    const succeeded = actual["succeeded"];
    requireContract(Array.isArray(succeeded), "Bulk succeeded must be an array");
    succeeded.forEach(assertId);
    assertEqual(
      succeeded.map(String).sort(),
      fixture.succeeded.map(String).sort(),
      "Bulk success ids must match",
    );
    assertEqual(
      failureIds(actual["failed"], false).map(String).sort(),
      fixture.failed.map(String).sort(),
      "Bulk failed ids must match",
    );
    assertEqual(
      failureIds(actual["unconfirmed"], true).map(String).sort(),
      fixture.unconfirmed.map(String).sort(),
      "Bulk unconfirmed ids must match",
    );
    for (const id of fixture.succeeded)
      assertFields(await persisted(harness, id), writes.update, resource);
    await unchanged(harness, before);
  });
}

export async function checkFailures<T extends object>(
  harness: AdapterContractHarness<T>,
  caps: AdapterCapabilities,
): Promise<void> {
  await checkUnauthorized(harness);
  await checkAbort(harness);
  if (caps.writes === false || !harness.resource.operations.update) return;
  await checkFieldErrors(harness);
  if (caps.bulk !== "none") await checkPartialBulk(harness);
}
