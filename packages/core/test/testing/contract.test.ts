import { describe, expect, it } from "vitest";
import type { DataAdapter } from "../../src/adapter/index.js";
import type { BulkResult, ListResult } from "../../src/model/index.js";
import { assertAdapterContract } from "../../src/testing/index.js";
import { memoryHarness, QUERY, RECORDS } from "./memory-adapter.js";

describe("assertAdapterContract", () => {
  it("should_complete_when_stateful_adapter_satisfies_the_contract", async () => {
    await expect(assertAdapterContract(memoryHarness())).resolves.toBeUndefined();
  });

  it.each([
    ["an array instead of a list result", []],
    ["a missing items array", { data: RECORDS, total: 3 }],
    ["an invalid record id", { items: [{ id: null }], total: 3 }],
    ["a missing declared total", { items: RECORDS }],
    ["a negative total", { items: RECORDS, total: -1 }],
    ["an invalid cursor", { items: RECORDS, total: 3, nextCursor: 2 }],
  ])("should_reject_list_when_result_contains_%s", async (_name, result) => {
    const harness = memoryHarness({ list: async () => result as ListResult });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/list/);
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a non-object page link", { next: "page=2" }],
    ["a zero offset page", { next: { kind: "offset", page: 0, perPage: 10 } }],
    ["a non-numeric offset page", { prev: { kind: "offset", page: "2", perPage: 10 } }],
    ["a fractional page size", { last: { kind: "offset", page: 2, perPage: 1.5 } }],
    ["a zero cursor size", { next: { kind: "cursor", first: 0 } }],
    ["a non-string cursor", { next: { kind: "cursor", first: 10, after: 2 } }],
    ["an unknown pagination kind", { next: { kind: "page", page: 2, perPage: 10 } }],
  ])("should_reject_pagination_when_links_contain_%s", async (_name, pagination) => {
    const harness = memoryHarness();
    const list = harness.adapter.list;
    harness.adapter.list = async (resource, query) =>
      ({
        ...(await list(resource, query)),
        pagination,
      }) as ListResult;
    await expect(assertAdapterContract(harness)).rejects.toThrow(/list/);
  });

  it("should_accept_pagination_when_offset_and_cursor_links_are_normalized", async () => {
    const harness = memoryHarness();
    const list = harness.adapter.list;
    harness.adapter.list = async (resource, query) => ({
      ...(await list(resource, query)),
      pagination: {
        next: { kind: "offset", page: 2, perPage: 1 },
        prev: { kind: "cursor", first: 1, after: "opaque" },
        last: { kind: "offset", page: 3, perPage: 1 },
      },
    });
    await expect(assertAdapterContract(harness)).resolves.toBeUndefined();
  });

  it("should_reject_get_when_response_identifies_another_record", async () => {
    const harness = memoryHarness({ get: async () => RECORDS[2]! });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/get/);
  });

  it("should_reject_list_when_adapter_ignores_pagination", async () => {
    const harness = memoryHarness({ list: async () => ({ items: RECORDS, total: 3 }) });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/pagination/);
  });

  it("should_check_cursor_pagination_when_declared", async () => {
    const harness = memoryHarness({}, { cursor: true });
    await expect(assertAdapterContract(harness)).resolves.toBeUndefined();
  });

  it("should_reject_cursor_pagination_when_first_page_repeats", async () => {
    const harness = memoryHarness({}, { cursor: true });
    const list = harness.adapter.list;
    harness.adapter.list = (resource, query) =>
      list(resource, {
        ...query,
        page:
          query.page.kind === "cursor" ? { kind: "cursor", first: query.page.first } : query.page,
      });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/pagination/);
  });

  it("should_reject_query_when_declared_filter_is_ignored", async () => {
    const harness = memoryHarness();
    const list = harness.adapter.list;
    harness.adapter.list = (resource, query) => list(resource, { ...query, filters: [] });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/query/);
  });

  it("should_reject_query_when_declared_sorting_is_ignored", async () => {
    const harness = memoryHarness();
    const list = harness.adapter.list;
    harness.adapter.list = (resource, query) => list(resource, { ...query, sort: [] });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/query/);
  });

  it("should_skip_query_when_resource_or_adapter_disallows_it", async () => {
    const harness = memoryHarness({}, { filterOps: [] });
    const list = harness.adapter.list;
    harness.adapter.list = (resource, query) => {
      if (query.filters.length > 0 || query.sort.some((sort) => sort.field === "rank")) {
        throw new Error("Unsupported query reached adapter");
      }
      return list(resource, query);
    };
    await expect(
      assertAdapterContract({
        ...harness,
        queries: [
          ...harness.queries!,
          {
            query: { ...QUERY, sort: [{ field: "rank", dir: "asc" }] },
            records: [],
          },
        ],
      }),
    ).resolves.toBeUndefined();
  });

  it("should_require_query_evidence_when_filtering_and_sorting_are_declared", async () => {
    await expect(assertAdapterContract({ ...memoryHarness(), queries: [] })).rejects.toThrow(
      /queries/,
    );
  });

  it("should_require_query_evidence_when_each_filter_operator_is_declared", async () => {
    const harness = memoryHarness({}, { filterOps: ["eq", "neq"] });
    await expect(
      assertAdapterContract({
        ...harness,
        resource: {
          ...harness.resource,
          fields: harness.resource.fields.map((field) =>
            field.name === "name" ? { ...field, filterOps: ["eq", "neq"] } : field,
          ),
        },
      }),
    ).rejects.toThrow(/queries.*name.*neq/);
  });

  it("should_require_field_evidence_when_filter_operator_is_shared", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        resource: {
          ...harness.resource,
          fields: harness.resource.fields.map((field) =>
            field.name === "rank" ? { ...field, filterOps: ["eq"] } : field,
          ),
        },
      }),
    ).rejects.toThrow(/queries.*rank.*eq/);
  });

  it("should_require_query_evidence_when_each_sortable_field_is_declared", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        resource: {
          ...harness.resource,
          fields: harness.resource.fields.map((field) =>
            field.name === "rank" ? { ...field, sortable: true } : field,
          ),
        },
      }),
    ).rejects.toThrow(/queries.*rank/);
  });

  it("should_require_filter_evidence_when_field_inherits_adapter_operators", async () => {
    const harness = memoryHarness();
    await expect(
      assertAdapterContract({
        ...harness,
        queries: [],
        resource: {
          ...harness.resource,
          fields: harness.resource.fields.map((field) => ({
            ...field,
            sortable: false,
            filterOps: field.name === "name" ? undefined : [],
          })),
        },
      }),
    ).rejects.toThrow(/queries.*name.*eq/);
  });

  it("should_reject_get_many_when_response_is_malformed", async () => {
    const harness = memoryHarness({ getMany: async () => ({ records: RECORDS, missing: [] }) });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/getMany/);
  });

  it("should_require_get_many_when_native_lookup_is_declared", async () => {
    const harness = memoryHarness({ getMany: undefined });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/getMany/);
  });

  it("should_reject_create_when_response_drops_submitted_nested_data", async () => {
    const harness = memoryHarness({ create: async () => ({ id: 10, name: "Dune", rank: 40 }) });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/create/);
  });

  it("should_reject_create_when_returned_record_is_not_persisted", async () => {
    const harness = memoryHarness({ create: async (_resource, data) => ({ ...data, id: 10 }) });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/create/);
  });

  it("should_reject_update_when_returned_changes_are_not_persisted", async () => {
    const harness = memoryHarness();
    harness.adapter.update = async (resource, id, data) => ({
      ...(await harness.adapter.get(resource, id)),
      ...data,
    });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/update/);
  });

  it("should_reject_delete_when_record_remains_accessible", async () => {
    const harness = memoryHarness({ delete: async () => {} });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/delete/);
  });

  it.each(["create", "update"] as const)(
    "should_reject_validation_when_%s_persists_data",
    async (mode) => {
      const harness = memoryHarness();
      harness.adapter.validate = async (resource, request) => {
        if (request.mode !== mode) return;
        if (mode === "create") await harness.adapter.create!(resource, request.data);
        else await harness.adapter.update!(resource, request.id!, request.data);
      };
      await expect(assertAdapterContract(harness)).rejects.toThrow(/validate.*persist/);
    },
  );

  it("should_require_state_observer_when_validate_only_is_declared", async () => {
    await expect(
      assertAdapterContract({
        ...memoryHarness(),
        observeState: undefined,
      }),
    ).rejects.toThrow(/observeState/);
  });

  it("should_reject_validation_when_observed_map_is_mutated", async () => {
    const harness = memoryHarness();
    const state = new Map([["saved", { count: 3 }]]);
    harness.adapter.validate = async () => {
      state.get("saved")!.count += 1;
    };
    await expect(
      assertAdapterContract({
        ...harness,
        observeState: () => state,
      }),
    ).rejects.toThrow(/validate.*persist/);
  });

  it.each(["create", "update", "delete", "validate", "updateMany", "deleteMany"] as const)(
    "should_require_%s_when_operation_is_declared",
    async (method) => {
      const harness = memoryHarness({ [method]: undefined });
      await expect(assertAdapterContract(harness)).rejects.toThrow(new RegExp(method));
    },
  );

  it.each([
    { succeeded: [1, 2], failed: [] },
    { succeeded: [1, 1], failed: [], unconfirmed: [] },
    { succeeded: [], failed: [{ id: 1 }], unconfirmed: [] },
  ])("should_reject_bulk_when_result_is_invalid_%#", async (result) => {
    const harness = memoryHarness({ updateMany: async () => result as BulkResult });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/updateMany/);
  });

  it("should_reject_bulk_update_when_successful_records_are_not_persisted", async () => {
    const harness = memoryHarness({
      updateMany: async (_resource, selection) => ({
        succeeded: selection.kind === "ids" ? [...selection.ids] : [],
        failed: [],
        unconfirmed: [],
      }),
    });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/updateMany/);
  });

  it("should_reject_bulk_delete_when_successful_records_remain_accessible", async () => {
    const harness = memoryHarness({
      deleteMany: async (_resource, selection) => ({
        succeeded: selection.kind === "ids" ? [...selection.ids] : [],
        failed: [],
        unconfirmed: [],
      }),
    });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/deleteMany/);
  });

  it("should_reject_bulk_update_when_unselected_records_are_overwritten", async () => {
    const harness = memoryHarness();
    harness.adapter.updateMany = async (resource, selection, data) => {
      for (const record of RECORDS) await harness.adapter.update!(resource, record.id, data);
      return {
        succeeded: selection.kind === "ids" ? [...selection.ids] : [],
        failed: [],
        unconfirmed: [],
      };
    };
    await expect(assertAdapterContract(harness)).rejects.toThrow(/updateMany/);
  });

  it("should_reject_bulk_delete_when_unselected_records_are_deleted", async () => {
    const harness = memoryHarness();
    harness.adapter.deleteMany = async (resource, selection) => {
      for (const record of RECORDS) await harness.adapter.delete!(resource, record.id);
      return {
        succeeded: selection.kind === "ids" ? [...selection.ids] : [],
        failed: [],
        unconfirmed: [],
      };
    };
    await expect(assertAdapterContract(harness)).rejects.toThrow(/deleteMany/);
  });

  it("should_reject_delete_when_other_fixture_records_are_deleted", async () => {
    const harness = memoryHarness({}, { bulk: "none" });
    const remove = harness.adapter.delete!;
    harness.adapter.delete = async (resource, id) => {
      await remove(resource, id);
      for (const record of RECORDS) await remove(resource, record.id);
    };
    await expect(assertAdapterContract(harness)).rejects.toThrow(/delete/);
  });

  it("should_accept_read_only_adapter_when_optional_methods_are_absent", async () => {
    const harness = memoryHarness(
      {},
      { writes: false, validateOnly: false, bulk: "none", getMany: "fanout" },
    );
    const adapter: DataAdapter = {
      capabilities: harness.adapter.capabilities,
      list: harness.adapter.list,
      get: harness.adapter.get,
    };
    await expect(
      assertAdapterContract({
        ...harness,
        adapter,
        writes: undefined,
        observeState: undefined,
      }),
    ).resolves.toBeUndefined();
  });

  it("should_skip_write_methods_when_resource_does_not_declare_writes", async () => {
    const harness = memoryHarness();
    const unexpected = async () => {
      throw new Error("Undeclared write was called");
    };
    await expect(
      assertAdapterContract({
        ...harness,
        resource: {
          ...harness.resource,
          operations: { list: true, get: true, create: false, update: false, delete: false },
        },
        adapter: {
          ...harness.adapter,
          create: unexpected,
          update: unexpected,
          delete: unexpected,
          validate: unexpected,
          updateMany: unexpected,
          deleteMany: unexpected,
        },
        writes: undefined,
        observeState: undefined,
      }),
    ).resolves.toBeUndefined();
  });
});
