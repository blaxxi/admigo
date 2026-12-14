import type { Id, ResourceDef } from "../model/index.js";
import { isEqual } from "es-toolkit";
import { isRecord } from "../primitives/value.js";

export function requireContract(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertEqual(actual: unknown, expected: unknown, message: string): void {
  requireContract(isEqual(actual, expected), message);
}

export function assertId(value: unknown): asserts value is Id {
  requireContract(
    typeof value === "string" || (typeof value === "number" && Number.isFinite(value)),
    "Record ids must be strings or finite numbers",
  );
}

export function idOf(record: unknown, resource: ResourceDef): Id {
  requireContract(isRecord(record), "A record must be an object");
  const id = record[resource.idField];
  assertId(id);
  return id;
}

export function assertRecords(
  actual: unknown,
  expected: readonly object[],
  resource: ResourceDef,
): void {
  requireContract(Array.isArray(actual), "Records must be an array");
  const ids = actual.map((record) => String(idOf(record, resource)));
  requireContract(new Set(ids).size === ids.length, "Records must have unique ids");
  assertEqual(actual, expected, "Returned records do not match the fixture");
}

export function assertFields(actual: unknown, expected: object, resource: ResourceDef): Id {
  const id = idOf(actual, resource);
  requireContract(isRecord(actual), "A record must be an object");
  for (const [field, value] of Object.entries(expected)) {
    requireContract(
      Object.hasOwn(actual, field) && isEqual(actual[field], value),
      `Field "${field}" did not round-trip`,
    );
  }
  return id;
}

export async function check(
  resource: ResourceDef,
  operation: string,
  run: () => Promise<void>,
): Promise<void> {
  try {
    await run();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Adapter contract ${resource.name}.${operation}: ${message}`, { cause });
  }
}
