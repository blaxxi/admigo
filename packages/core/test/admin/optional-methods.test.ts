import { describe, expect, expectTypeOf, it } from "vitest";
import type { AdapterCapabilities, DataAdapter } from "../../src/adapter/index.js";
import { AdminError, createAdmin, resolveConfig } from "../../src/index.js";
import { FILTER_OPS } from "../../src/model/index.js";
import type { AdminResource, Id } from "../../src/index.js";
import { FAKE_CAPABILITIES, fakeAdapter } from "../fake-adapter.js";
import { makeGenerated, makeOperation, makeResource } from "../factories.js";

const PRODUCTS = makeResource({ name: "products", path: "/products" });
const ARCHIVE = makeOperation({ id: "products.archive", resource: "products", scope: "member" });
const DATA = { title: "Lamp" };
const RECORD_ID = 1;
const OTHER_ID = 2;
const MISSING_ID = 99;
const NOT_FOUND_STATUS = 404;
const STORED: Readonly<Record<string, Record<string, unknown>>> = {
  [RECORD_ID]: { id: RECORD_ID, title: "Lamp" },
  [OTHER_ID]: { id: OTHER_ID, title: "Desk" },
};
const UNSUPPORTED_NOT_SENT: unknown = expect.objectContaining({
  kind: "unsupported",
  delivery: "notSent",
});
const REPORTED_OPS = ["eq", "in"] as const;
const REPORTED: AdapterCapabilities = {
  ...FAKE_CAPABILITIES,
  getMany: "native",
  bulk: "native",
  selectAllMatching: true,
};

type WriteMethod = "create" | "update" | "delete" | "updateMany" | "deleteMany";
type OptionalMethod = WriteMethod | "validate";

const WRITE_CALLS: Readonly<Record<WriteMethod, (resource: AdminResource) => Promise<unknown>>> = {
  create: (resource) => resource.create(DATA),
  update: (resource) => resource.update(RECORD_ID, DATA),
  delete: (resource) => resource.delete(RECORD_ID),
  updateMany: (resource) => resource.updateMany({ kind: "ids", ids: [RECORD_ID] }, DATA),
  deleteMany: (resource) => resource.deleteMany({ kind: "ids", ids: [RECORD_ID] }),
};

function storedRecord(id: Id): Promise<Record<string, unknown>> {
  const record = STORED[String(id)];
  if (record !== undefined) return Promise.resolve(record);
  return Promise.reject(
    new AdminError("notFound", "Record not found", {
      status: NOT_FOUND_STATUS,
      delivery: "answered",
    }),
  );
}

function readOnlyAdapter(capabilities: AdapterCapabilities = REPORTED): DataAdapter {
  return {
    capabilities: () => capabilities,
    list: () => Promise.resolve({ items: [] }),
    get: (_resource, id) => storedRecord(id),
  };
}

function withoutMethod(adapter: DataAdapter, method: OptionalMethod): DataAdapter {
  const copy: DataAdapter = { ...adapter };
  delete copy[method];
  return copy;
}

function productsOf(adapter: DataAdapter): AdminResource {
  const config = resolveConfig(makeGenerated({ resources: [PRODUCTS], operations: [ARCHIVE] }));
  return createAdmin(config, { adapter }).resource(PRODUCTS.name);
}

describe("adapters without optional methods", () => {
  it("should_accept_read_only_adapter_when_typing_data_adapter", () => {
    const minimal = {
      capabilities: () => REPORTED,
      list: () => Promise.resolve({ items: [] }),
      get: () => Promise.resolve({}),
    };

    expectTypeOf(minimal).toExtend<DataAdapter>();
  });

  it.each(Object.entries(WRITE_CALLS))(
    "should_reject_unsupported_not_sent_when_adapter_lacks_%s",
    async (_method, call) => {
      const products = productsOf(readOnlyAdapter());

      const pending = call(products);

      await expect(pending).rejects.toBeInstanceOf(AdminError);
      await expect(pending).rejects.toEqual(UNSUPPORTED_NOT_SENT);
    },
  );

  it("should_reject_unsupported_not_sent_when_adapter_lacks_invoke", async () => {
    const config = resolveConfig(makeGenerated({ resources: [PRODUCTS], operations: [ARCHIVE] }));
    const admin = createAdmin(config, { adapter: readOnlyAdapter() });

    const pending = admin.invoke(ARCHIVE.id);

    await expect(pending).rejects.toEqual(UNSUPPORTED_NOT_SENT);
  });

  it("should_load_records_one_by_one_when_adapter_lacks_get_many", async () => {
    const products = productsOf(readOnlyAdapter());

    const loaded = await Promise.all([
      products.load(RECORD_ID),
      products.load(MISSING_ID),
      products.load(OTHER_ID),
    ]);

    expect(loaded).toEqual([STORED[RECORD_ID], undefined, STORED[OTHER_ID]]);
  });

  it("should_report_no_writes_bulk_or_native_get_many_when_adapter_omits_them", () => {
    const products = productsOf(readOnlyAdapter());

    const capabilities = products.capabilities();

    expect(capabilities).toEqual({
      ...REPORTED,
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      writes: false,
      validateOnly: false,
      filterOps: FILTER_OPS,
      aggregate: "counts",
      hourBuckets: false,
    });
  });

  it("should_report_writes_and_reported_bulk_when_adapter_implements_them", () => {
    const products = productsOf(fakeAdapter({ capabilities: () => REPORTED }).adapter);

    const capabilities = products.capabilities();

    expect(capabilities).toEqual({
      ...REPORTED,
      writes: true,
      validateOnly: false,
      filterOps: FILTER_OPS,
      aggregate: "counts",
      hourBuckets: false,
    });
  });

  it("should_report_no_writes_when_adapter_reports_writes_false", () => {
    const capabilities = { ...REPORTED, writes: false };
    const products = productsOf(fakeAdapter({ capabilities: () => capabilities }).adapter);

    const reported = products.capabilities();

    expect(reported.writes).toBe(false);
  });

  it("should_report_bulk_none_when_adapter_has_only_update_many", () => {
    const { adapter } = fakeAdapter({ capabilities: () => REPORTED });
    const products = productsOf(withoutMethod(adapter, "deleteMany"));

    const capabilities = products.capabilities();

    expect(capabilities.bulk).toBe("none");
    expect(capabilities.selectAllMatching).toBe(false);
  });

  it("should_report_no_writes_when_adapter_lacks_delete", () => {
    const { adapter } = fakeAdapter({ capabilities: () => REPORTED });
    const products = productsOf(withoutMethod(adapter, "delete"));

    const capabilities = products.capabilities();

    expect(capabilities.writes).toBe(false);
  });

  it("should_derive_validate_only_false_when_adapter_lacks_validate", () => {
    const capabilities = { ...REPORTED, validateOnly: true };
    const { adapter } = fakeAdapter({ capabilities: () => capabilities });
    const products = productsOf(withoutMethod(adapter, "validate"));

    const derived = products.capabilities();

    expect(derived.validateOnly).toBe(false);
  });

  it("should_derive_validate_only_false_when_adapter_reports_nothing", () => {
    const products = productsOf(fakeAdapter({ capabilities: () => REPORTED }).adapter);

    const derived = products.capabilities();

    expect(derived.validateOnly).toBe(false);
  });

  it("should_derive_validate_only_true_when_adapter_has_method_and_reports_true", () => {
    const capabilities = { ...REPORTED, validateOnly: true };
    const products = productsOf(fakeAdapter({ capabilities: () => capabilities }).adapter);

    const derived = products.capabilities();

    expect(derived.validateOnly).toBe(true);
  });

  it("should_default_to_all_ops_when_adapter_does_not_report", () => {
    const products = productsOf(readOnlyAdapter());

    const derived = products.capabilities();

    expect(derived.filterOps).toEqual(FILTER_OPS);
  });

  it("should_keep_reported_ops_when_adapter_reports_them", () => {
    const products = productsOf(readOnlyAdapter({ ...REPORTED, filterOps: REPORTED_OPS }));

    const derived = products.capabilities();

    expect(derived.filterOps).toEqual(REPORTED_OPS);
  });

  it("should_fill_every_capability_when_reading_through_the_facade", () => {
    expectTypeOf<ReturnType<AdminResource["capabilities"]>>().toEqualTypeOf<
      Required<AdapterCapabilities>
    >();
  });
});
