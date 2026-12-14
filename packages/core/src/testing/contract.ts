import type { PlainRecord } from "../model/index.js";
import type { AdapterContractHarness } from "./types.js";
import { assertEqual, check, idOf, requireContract } from "./assertions.js";
import { checkReads } from "./reads.js";
import { checkBulk, checkValidation, checkWrites } from "./writes.js";
import { assertShape } from "./shape.js";
import { checkFailures } from "./failures.js";

export async function assertAdapterContract<T extends object = PlainRecord>(
  harness: AdapterContractHarness<T>,
): Promise<void> {
  const { adapter, resource, records } = harness;
  const caps = adapter.capabilities(resource);
  await check(resource, "fixture", async () => {
    requireContract(records.length > 0, "Provide known fixture records");
    const ids = records.map((record) => String(idOf(record, resource)));
    requireContract(new Set(ids).size === ids.length, "Fixture ids must be unique");
    for (const record of records) assertShape(record, resource.fields);
  });
  await check(resource, "capabilities", async () => {
    if (caps.getMany !== "fanout")
      requireContract(adapter.getMany !== undefined, "Declared getMany requires a method");
    if (caps.writes === false) return;
    for (const operation of ["create", "update", "delete"] as const) {
      if (resource.operations[operation])
        requireContract(
          adapter[operation] !== undefined,
          `Declared ${operation} requires a method`,
        );
    }
    if (caps.validateOnly && (resource.operations.create || resource.operations.update)) {
      requireContract(
        adapter.validate !== undefined,
        "Declared validate-only requires a validate method",
      );
    }
    if (caps.bulk !== "none") {
      if (resource.operations.update)
        requireContract(
          adapter.updateMany !== undefined,
          "Declared bulk update requires updateMany",
        );
      if (resource.operations.delete)
        requireContract(
          adapter.deleteMany !== undefined,
          "Declared bulk delete requires deleteMany",
        );
    }
  });
  if (harness.wire !== undefined) {
    await check(resource, "wire", async () => {
      const { wire } = harness;
      requireContract(wire !== undefined && wire.records.length > 0, "Provide wire records");
      for (const raw of wire.records) {
        const decoded = wire.decode(structuredClone(raw));
        assertShape(decoded, resource.fields);
        const expected = records.find(
          (record) => String(idOf(record, resource)) === String(idOf(decoded, resource)),
        );
        assertEqual(decoded, expected, "Decoded wire record does not match the fixture");
        assertEqual(wire.encode(decoded), raw, "Wire record did not round-trip");
      }
    });
  }
  await checkReads(harness, caps);
  if (harness.mode !== "fixture") return;
  await checkValidation(harness, caps);
  await checkFailures(harness, caps);
  const remaining = await checkWrites(harness, caps);
  await checkBulk(harness, caps, remaining);
}
