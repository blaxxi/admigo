import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { MAX_IDS_PER_REQUEST } from "../../src/internal/limits.js";
import { assertAdapterContract } from "../../src/testing/index.js";
import { memoryHarness, QUERY, RECORDS } from "./memory-adapter.js";

describe("adapter contract scenarios", () => {
  it("should_require_validation_failure_evidence_when_update_is_declared", async () => {
    const harness = memoryHarness({}, { bulk: "none" });
    await expect(assertAdapterContract({ ...harness, failures: undefined })).rejects.toThrow(
      /validation.fields/,
    );
  });

  it("should_require_partial_failure_evidence_when_bulk_update_is_declared", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({ ...harness, failures: { validation: harness.failures?.validation } }),
    ).rejects.toThrow(/bulk.partial/);
  });

  it("should_require_each_failure_class_when_partial_bulk_fixture_has_only_successes", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        failures: {
          ...harness.failures,
          bulk: { prepare() {}, succeeded: [1, 2], failed: [], unconfirmed: [] },
        },
      }),
    ).rejects.toThrow(/bulk.partial/);
  });
  it("should_reject_lossy_encoding_when_wire_records_are_declared", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        wire: {
          records: [{ key: 1, name: "Amber", price: 1299 }],
          decode: () => RECORDS[0]!,
          encode: () => ({ key: 1, name: "Amber" }),
        },
      }),
    ).rejects.toThrow(/wire.*round-trip/);
  });

  it("should_accept_lossless_encoding_when_wire_records_are_declared", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        wire: {
          records: [RECORDS[0]!],
          decode: () => RECORDS[0]!,
          encode: (record) => record,
        },
      }),
    ).resolves.toBeUndefined();
  });

  it("should_reject_truncated_lookup_when_large_get_many_is_declared", async () => {
    const harness = memoryHarness();
    const getMany = harness.adapter.getMany!;
    harness.adapter.getMany = (resource, ids) =>
      getMany(resource, ids.slice(0, MAX_IDS_PER_REQUEST));
    const missing = Array.from({ length: MAX_IDS_PER_REQUEST }, (_, index) => 1000 + index);
    await expect(
      assertAdapterContract({
        ...harness,
        getMany: { ids: [...missing, 1], records: [RECORDS[0]!], missing },
      }),
    ).rejects.toThrow(/getMany.large/);
  });

  it("should_require_large_lookup_when_get_many_uses_filter_in", async () => {
    const harness = memoryHarness({}, { getMany: "filterIn", filterOps: ["eq", "in"] });
    const list = harness.adapter.list;
    harness.adapter.list = (resource, query) =>
      query.filters.some(({ op }) => op === "in")
        ? Promise.resolve({ items: [RECORDS[0]!], total: 1 })
        : list(resource, query);
    await expect(
      assertAdapterContract({
        ...harness,
        resource: {
          ...harness.resource,
          fields: harness.resource.fields.map((field) =>
            field.name === "id" ? { ...field, filterOps: ["in"] } : field,
          ),
        },
        queries: [
          ...harness.queries!,
          {
            query: { ...QUERY, filters: [{ field: "id", op: "in", value: [1] }] },
            records: [RECORDS[0]!],
          },
        ],
      }),
    ).rejects.toThrow(/getMany.large/);
  });

  it("should_require_query_selection_when_select_all_matching_is_declared", async () => {
    const harness = memoryHarness({}, { selectAllMatching: true });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/bulk.query/);
  });

  it("should_reject_duplicate_recovery_when_parallel_reads_receive_401", async () => {
    const harness = memoryHarness();
    let recoveries = 0;
    await expect(
      assertAdapterContract({
        ...harness,
        failures: {
          unauthorized: {
            prepare() {
              const get = harness.adapter.get;
              harness.adapter.get = async (resource, id) => {
                recoveries += 1;
                return get(resource, id);
              };
            },
            recoveries: () => recoveries,
          },
        },
      }),
    ).rejects.toThrow(/unauthorized.*single/);
  });

  it("should_reject_ignored_abort_when_abort_scenario_is_declared", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        failures: {
          abort: { prepare() {}, sent: async () => {}, requests: () => 0 },
        },
      }),
    ).rejects.toThrow(/abort/);
  });

  it("should_reject_missing_field_errors_when_validation_returns_422", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        failures: {
          validation: {
            prepare() {
              harness.adapter.update = async () => {
                throw new AdminError("validation", "Invalid", {
                  status: 422,
                  delivery: "answered",
                });
              };
            },
            data: { name: "" },
            fields: { name: ["Name is required"] },
          },
        },
      }),
    ).rejects.toThrow(/validation.fields/);
  });

  it("should_reject_misclassified_bulk_failure_when_delivery_is_uncertain", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        failures: {
          ...harness.failures,
          bulk: {
            prepare() {
              harness.adapter.updateMany = async () => ({
                succeeded: [1],
                failed: [
                  {
                    id: 2,
                    error: new AdminError("validation", "Invalid", { delivery: "answered" }),
                  },
                  {
                    id: 3,
                    error: new AdminError("network", "Lost response", { delivery: "sent" }),
                  },
                ],
                unconfirmed: [],
              });
            },
            succeeded: [1],
            failed: [2],
            unconfirmed: [3],
          },
        },
      }),
    ).rejects.toThrow(/bulk.partial/);
  });

  it("should_skip_failure_setup_when_mode_is_read_only", async () => {
    const harness = memoryHarness();
    const prepare = () => {
      throw new Error("Fixture setup ran against read-only mode");
    };
    await expect(
      assertAdapterContract({
        ...harness,
        mode: "readOnly",
        failures: {
          unauthorized: { prepare, recoveries: () => 0 },
          abort: { prepare, sent: async () => {}, requests: () => 0 },
          validation: { prepare, data: {}, fields: {} },
          bulk: { prepare, succeeded: [1], failed: [2], unconfirmed: [3] },
        },
      }),
    ).resolves.toBeUndefined();
  });
});
