import { describe, expect, it } from "vitest";
import { assertAdapterContract } from "../../src/testing/index.js";
import { makeField } from "../factories.js";
import { memoryHarness, QUERY } from "./memory-adapter.js";

describe("adapter contract safety", () => {
  it("should_preserve_other_records_when_update_returns_a_canonical_string_id", async () => {
    const harness = memoryHarness({}, { bulk: "none", validateOnly: false });
    const update = harness.adapter.update!;
    harness.adapter.update = async (resource, id, data) => {
      const actual = await update(resource, id, data);
      return { ...actual, id: String(actual["id"]) };
    };
    await assertAdapterContract({
      ...harness,
      resource: {
        ...harness.resource,
        fields: harness.resource.fields.map((field) =>
          field.name === "id" ? { ...field, type: "json" } : field,
        ),
        operations: { ...harness.resource.operations, create: false },
      },
    });
    expect(await harness.observeState!()).toEqual(harness.records.slice(1));
  });

  it.each([undefined, "readOnly"] as const)(
    "should_leave_fixture_state_unchanged_when_mode_is_%s",
    async (mode) => {
      const harness = memoryHarness();
      const before = structuredClone(await harness.observeState!());
      await assertAdapterContract({ ...harness, mode });
      expect(await harness.observeState!()).toEqual(before);
    },
  );

  it("should_skip_validation_and_writes_when_mode_is_read_only", async () => {
    const unsafe = async () => {
      throw new Error("A write was attempted");
    };
    const harness = memoryHarness({
      create: unsafe,
      update: unsafe,
      delete: unsafe,
      updateMany: unsafe,
      deleteMany: unsafe,
      validate: unsafe,
    });
    await expect(assertAdapterContract({ ...harness, mode: "readOnly" })).resolves.toBeUndefined();
  });

  it("should_require_search_evidence_when_search_is_available", async () => {
    const harness = memoryHarness({}, { search: true });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/queries.*search/);
  });

  it("should_skip_search_evidence_when_resource_disables_search", async () => {
    const harness = memoryHarness({}, { search: true });
    await expect(
      assertAdapterContract({ ...harness, resource: { ...harness.resource, search: false } }),
    ).resolves.toBeUndefined();
  });

  it("should_require_id_in_evidence_when_get_many_uses_filter_in", async () => {
    const harness = memoryHarness({}, { getMany: "filterIn", filterOps: ["eq", "in"] });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/queries.*id.*in/);
  });

  it("should_reject_ignored_search_when_search_fixture_is_supplied", async () => {
    const harness = memoryHarness({}, { search: true });
    await expect(
      assertAdapterContract({
        ...harness,
        queries: [
          ...harness.queries!,
          { query: { ...QUERY, search: "Birch" }, records: [harness.records[1]!] },
        ],
      }),
    ).rejects.toThrow(/query/);
  });

  it("should_reject_invalid_saved_shapes_when_submitted_fixture_values_match", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        writes: { ...harness.writes, create: { ...harness.writes!.create, rank: "40" } },
      }),
    ).rejects.toThrow(/shape/);
  });

  it("should_reject_query_only_shape_mismatches_when_expected_fixture_has_same_error", async () => {
    const harness = memoryHarness();
    const malformed = { id: 4, name: "Dune", rank: "40" };
    const list = harness.adapter.list;
    harness.adapter.list = (resource, query) =>
      query.search === "Dune"
        ? Promise.resolve({ items: [malformed], total: 1 })
        : list(resource, query);
    const capabilities = harness.adapter.capabilities;
    harness.adapter.capabilities = (resource) => ({ ...capabilities(resource), search: true });
    await expect(
      assertAdapterContract({
        ...harness,
        queries: [
          ...harness.queries!,
          { query: { ...QUERY, search: "Dune" }, records: [malformed] },
        ],
      }),
    ).rejects.toThrow(/shape/);
  });

  it.each([
    makeField({ name: "rank", type: "string" }),
    makeField({ name: "rank", type: "boolean" }),
    makeField({ name: "rank", type: "enum", enumValues: [1, 2] }),
    makeField({ name: "rank", type: "object" }),
    makeField({ name: "details", type: "list", items: makeField() }),
    makeField({
      name: "details",
      type: "object",
      fields: [makeField({ name: "tags", type: "list", items: makeField({ type: "number" }) })],
    }),
    makeField({ name: "missing", required: true }),
  ])("should_reject_incoherent_metadata_when_field_shape_is_invalid_%#", async (field) => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        resource: {
          ...harness.resource,
          fields: [
            ...harness.resource.fields.filter(({ name }) => name !== field.name),
            { ...field, filterOps: [] },
          ],
        },
      }),
    ).rejects.toThrow(/shape/);
  });
});
