import { expect, it } from "vitest";
import { checkBulk } from "../../src/testing/writes.js";
import { memoryHarness, QUERY } from "./memory-adapter.js";

it.each(["contains", "startsWith"] as const)(
  "should_refuse_bulk_fixture_when_%s_matches_everything",
  async (op) => {
    const input = memoryHarness({}, { selectAllMatching: true });
    let reads = 0;
    input.adapter.list = async () => {
      reads++;
      throw new Error("Unsafe fixture was dispatched");
    };
    const harness = {
      ...input,
      bulk: {
        query: { ...QUERY, filters: [{ field: "name", op, value: "" }] },
        except: [3],
        ids: [1, 2],
      },
    };
    await expect(
      checkBulk(harness, input.adapter.capabilities(input.resource), [1, 2, 3]),
    ).rejects.toThrow(/nonempty pattern/);
    expect(reads).toBe(0);
  },
);

it("should_preserve_validation_status_when_the_backend_uses_400", async () => {
  const { AdminError } = await import("../../src/errors.js");
  const { assertAdapterContract } = await import("../../src/testing/index.js");
  const input = memoryHarness();
  const update = input.adapter.update!;
  input.adapter.update = async (...args) => {
    try {
      return await update(...args);
    } catch (error) {
      if (error instanceof AdminError && error.kind === "validation")
        throw new AdminError(error.kind, error.message, {
          status: 400,
          delivery: error.delivery,
          fieldErrors: error.fieldErrors,
        });
      throw error;
    }
  };
  await expect(
    assertAdapterContract({
      ...input,
      failures: { ...input.failures, validation: { ...input.failures!.validation!, status: 400 } },
    }),
  ).resolves.toBeUndefined();
});
