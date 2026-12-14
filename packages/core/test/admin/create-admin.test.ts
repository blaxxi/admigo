import { describe, expect, expectTypeOf, it } from "vitest";
import type { AdapterRequestOptions, DataAdapter } from "../../src/adapter/index.js";
import {
  AdminError,
  createAdmin,
  createQuery,
  defineConfig,
  resolveConfig,
} from "../../src/index.js";
import type { Admin, BulkSelection, ResolvedConfig } from "../../src/index.js";
import { FILTER_OPS } from "../../src/model/index.js";
import type { FieldDef, RelationDef, ResourceDef } from "../../src/model/index.js";
import { FAKE_CAPABILITIES, fakeAdapter } from "../fake-adapter.js";
import type { FakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";
import { standardSchemaResolver } from "../standard-schema-v1.js";
import type { StandardSchemaV1 } from "../standard-schema-v1.js";

const RECORD_ID = 7;
const UNKNOWN_NAME = "unknown";
const NOT_FOUND_NOT_SENT: unknown = expect.objectContaining({
  kind: "notFound",
  delivery: "notSent",
});
const DATA = { title: "Lamp" };
const REQUEST: AdapterRequestOptions = { meta: { locale: "de" } };
const IDS_SELECTION: BulkSelection = { kind: "ids", ids: [1, 2] };
const PRODUCTS = makeResource({ name: "products", path: "/products" });
const CUSTOMERS = makeResource({ name: "customers", path: "/customers" });
const ARCHIVE = makeOperation({ id: "products.archive", resource: "products", scope: "member" });
const BAN = makeOperation({
  id: "customers.ban",
  path: "/customers/{id}/ban",
  label: "Ban",
  resource: "customers",
  scope: "member",
});

function asEntity(def: ResourceDef): ResourceDef {
  return { ...def, role: "entity" };
}

function makeConfig(): ResolvedConfig {
  return resolveConfig(
    makeGenerated({ resources: [PRODUCTS, CUSTOMERS], operations: [ARCHIVE, BAN] }),
    defineConfig({}),
  );
}

function setup(overrides: Partial<DataAdapter> = {}): { admin: Admin } & FakeAdapter {
  const fake = fakeAdapter(overrides);
  const admin = createAdmin(makeConfig(), { adapter: fake.adapter });
  return { admin, ...fake };
}

describe("createAdmin lookup", () => {
  it("should_list_resources_in_config_order_when_created", () => {
    const config = makeConfig();

    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    expect(admin.config).toEqual({ ...config, resources: admin.resources.map(({ def }) => def) });
    expect(admin.resources.map((resource) => resource.def)).toEqual(config.resources.map(asEntity));
  });

  it("should_return_same_handle_when_resource_is_requested_twice", () => {
    const { admin } = setup();

    const first = admin.resource("products");
    const second = admin.resource("products");

    expect(second).toBe(first);
    expect(admin.resources).toContain(first);
  });

  it("should_find_a_resource_or_nothing_when_the_name_may_be_unknown", () => {
    const { admin } = setup();

    const found = admin.findResource("products");

    expect(found).toBe(admin.resource("products"));
    expect(admin.findResource(UNKNOWN_NAME)).toBeUndefined();
    expect(admin.findResource(undefined)).toBeUndefined();
  });

  it("should_throw_not_found_not_sent_when_resource_is_unknown", () => {
    const { admin } = setup();

    const lookup = () => admin.resource(UNKNOWN_NAME);

    expect(lookup).toThrow(AdminError);
    expect(lookup).toThrow(NOT_FOUND_NOT_SENT);
  });

  it("should_filter_actions_by_resource_when_reading_actions", () => {
    const { admin } = setup();

    const products = admin.resource("products").actions;
    const customers = admin.resource("customers").actions;

    expect(products.map((action) => action.operationId)).toEqual([ARCHIVE.id]);
    expect(customers.map((action) => action.operationId)).toEqual([BAN.id]);
  });

  it("should_read_capabilities_from_adapter_once_per_resource", () => {
    const { admin, calls } = setup();
    const products = admin.resource("products");

    const first = products.capabilities();
    const second = products.capabilities();

    const expected = {
      ...FAKE_CAPABILITIES,
      writes: true,
      validateOnly: false,
      filterOps: FILTER_OPS,
      aggregate: "counts",
      hourBuckets: false,
    };
    expect(first).toEqual(expected);
    expect(second).toBe(first);
    expect(calls).toEqual([{ method: "capabilities", args: [products.def] }]);
  });
});

describe("createAdmin data calls", () => {
  const query = createQuery();

  it.each([
    {
      method: "list",
      act: (admin: Admin) => admin.resource("products").list(query, REQUEST),
      args: [query, REQUEST],
    },
    {
      method: "get",
      act: (admin: Admin) => admin.resource("products").get(RECORD_ID, REQUEST),
      args: [RECORD_ID, REQUEST],
    },
    {
      method: "create",
      act: (admin: Admin) => admin.resource("products").create(DATA, REQUEST),
      args: [DATA, REQUEST],
    },
    {
      method: "update",
      act: (admin: Admin) => admin.resource("products").update(RECORD_ID, DATA, REQUEST),
      args: [RECORD_ID, DATA, REQUEST],
    },
    {
      method: "delete",
      act: (admin: Admin) => admin.resource("products").delete(RECORD_ID, REQUEST),
      args: [RECORD_ID, REQUEST],
    },
    {
      method: "updateMany",
      act: (admin: Admin) => admin.resource("products").updateMany(IDS_SELECTION, DATA, REQUEST),
      args: [IDS_SELECTION, DATA, REQUEST],
    },
    {
      method: "deleteMany",
      act: (admin: Admin) => admin.resource("products").deleteMany(IDS_SELECTION, REQUEST),
      args: [IDS_SELECTION, REQUEST],
    },
  ])("should_pass_resource_def_and_options_through_when_calling_$method", async (row) => {
    const { admin, calls } = setup();

    await row.act(admin);

    expect(calls).toEqual([{ method: row.method, args: [asEntity(PRODUCTS), ...row.args] }]);
  });

  it("should_keep_adapter_error_when_adapter_rejects", async () => {
    const failure = new AdminError("conflict", "Taken", { status: 409, delivery: "answered" });
    const { admin } = setup({ create: () => Promise.reject(failure) });

    const created = admin.resource("products").create(DATA);

    await expect(created).rejects.toBe(failure);
  });
});

describe("createAdmin invoke", () => {
  it("should_invoke_operation_by_id_when_operation_exists", async () => {
    const answer = { archived: true };
    const input = { path: { id: RECORD_ID } };
    const { admin, calls } = setup({ invoke: () => Promise.resolve(answer) });

    const result = await admin.invoke(ARCHIVE.id, input, REQUEST);

    expect(result).toBe(answer);
    expect(calls).toEqual([{ method: "invoke", args: [ARCHIVE, input, REQUEST] }]);
  });

  it("should_reject_not_found_not_sent_when_operation_id_is_unknown", async () => {
    const { admin, calls } = setup();

    const invoked = admin.invoke(UNKNOWN_NAME);

    await expect(invoked).rejects.toThrow(NOT_FOUND_NOT_SENT);
    expect(calls).toEqual([]);
  });
});

describe("createAdmin load", () => {
  const MISSING_ID = 404;
  const BATCH_META = { locale: "fr" };

  function getManyFound(): Pick<DataAdapter, "getMany"> {
    return {
      getMany: (_resource, ids) =>
        Promise.resolve({
          records: ids.filter((id) => id !== MISSING_ID).map((id) => ({ id })),
          missing: ids.filter((id) => id === MISSING_ID),
        }),
    };
  }

  function getManyCalls(fake: FakeAdapter) {
    return fake.calls.filter((call) => call.method === "getMany");
  }

  it("should_merge_loads_into_one_get_many_when_called_in_same_tick", async () => {
    const fake = fakeAdapter(getManyFound());
    const admin = createAdmin(makeConfig(), { adapter: fake.adapter });
    const listed = admin.resources.find((handle) => handle.def.name === "products");

    const loaded = await Promise.all([
      admin.resource("products").load(3),
      admin.resource("products").load(1),
      listed?.load(2),
    ]);

    expect(loaded).toEqual([{ id: 3 }, { id: 1 }, { id: 2 }]);
    expect(getManyCalls(fake)).toEqual([
      {
        method: "getMany",
        args: [asEntity(PRODUCTS), [3, 1, 2], { signal: expect.any(AbortSignal) }],
      },
    ]);
  });

  it("should_keep_batches_apart_when_admins_differ", async () => {
    const fake = fakeAdapter(getManyFound());
    const first = createAdmin(makeConfig(), { adapter: fake.adapter });
    const second = createAdmin(makeConfig(), { adapter: fake.adapter });

    await Promise.all([first.resource("products").load(1), second.resource("products").load(2)]);

    expect(getManyCalls(fake).map((call) => call.args[1])).toEqual([[1], [2]]);
  });

  it("should_send_batch_meta_when_options_batch_meta_is_set", async () => {
    const fake = fakeAdapter(getManyFound());
    const admin = createAdmin(makeConfig(), { adapter: fake.adapter, batch: { meta: BATCH_META } });

    await admin.resource("products").load(RECORD_ID);

    expect(getManyCalls(fake)).toEqual([
      {
        method: "getMany",
        args: [
          asEntity(PRODUCTS),
          [RECORD_ID],
          { signal: expect.any(AbortSignal), meta: BATCH_META },
        ],
      },
    ]);
  });

  it("should_resolve_undefined_when_id_is_missing", async () => {
    const { admin } = setup(getManyFound());

    const loaded = await Promise.all([
      admin.resource("products").load(MISSING_ID),
      admin.resource("products").load(RECORD_ID),
    ]);

    expect(loaded).toEqual([undefined, { id: RECORD_ID }]);
  });

  it("should_reject_only_aborted_load_when_signal_aborts", async () => {
    const { admin } = setup(getManyFound());
    const controller = new AbortController();

    const aborted = admin.resource("products").load(1, { signal: controller.signal });
    const kept = admin.resource("products").load(2);
    controller.abort();

    await expect(aborted).rejects.toThrow(expect.objectContaining({ kind: "network" }));
    await expect(kept).resolves.toEqual({ id: 2 });
  });
});

describe("createAdmin related", () => {
  const PARENT_ID = 42;
  const ORDERS = makeResource({ name: "orders", path: "/orders" });
  const ORDERS_RELATION: RelationDef = {
    name: "orders",
    label: "Orders",
    resource: "orders",
    foreignKey: "customer_id",
    kind: "hasMany",
  };
  const query = createQuery({ filters: [{ field: "status", op: "eq", value: "paid" }] });
  const signal = new AbortController().signal;
  const meta = { locale: "de" };

  function relatedConfig(relation: RelationDef = ORDERS_RELATION): ResolvedConfig {
    const customers = makeResource({ ...CUSTOMERS, relations: [relation] });
    return resolveConfig(makeGenerated({ resources: [customers, ORDERS] }), defineConfig({}));
  }

  function relatedAdmin(overrides: Partial<DataAdapter> = {}, config = relatedConfig()) {
    const fake = fakeAdapter(overrides);
    return { admin: createAdmin(config, { adapter: fake.adapter }), ...fake };
  }

  it("should_use_adapter_list_related_when_adapter_implements_it", async () => {
    const page = { items: [{ id: 1 }], total: 1 };
    const { admin, calls } = relatedAdmin({ listRelated: () => Promise.resolve(page) });
    const customers = admin.resource("customers");

    const result = await customers.related("orders", PARENT_ID, query, { signal, meta });

    expect(result).toBe(page);
    expect(calls).toEqual([
      {
        method: "listRelated",
        args: [
          {
            parent: customers.def,
            parentId: PARENT_ID,
            relation: ORDERS_RELATION,
            child: asEntity(ORDERS),
            query,
            signal,
            meta,
          },
        ],
      },
    ]);
  });

  it("should_filter_by_foreign_key_when_adapter_lacks_list_related", async () => {
    const { admin, calls } = relatedAdmin();

    await admin.resource("customers").related("orders", PARENT_ID, query, { meta });

    expect(calls).toEqual([
      {
        method: "list",
        args: [
          asEntity(ORDERS),
          {
            ...query,
            filters: [...query.filters, { field: "customer_id", op: "eq", value: PARENT_ID }],
          },
          { meta },
        ],
      },
    ]);
  });

  it("should_reject_not_found_not_sent_when_relation_is_unknown", async () => {
    const { admin, calls } = relatedAdmin();

    const related = admin.resource("customers").related(UNKNOWN_NAME, PARENT_ID, query);

    await expect(related).rejects.toThrow(NOT_FOUND_NOT_SENT);
    expect(calls).toEqual([]);
  });

  it("should_reject_not_found_not_sent_when_relation_target_is_excluded", async () => {
    const full = relatedConfig();
    const config = {
      ...full,
      resources: full.resources.filter((resource) => resource.name !== ORDERS.name),
    };
    const { admin, calls } = relatedAdmin({}, config);

    const related = admin.resource("customers").related("orders", PARENT_ID, query);

    await expect(related).rejects.toThrow(NOT_FOUND_NOT_SENT);
    await expect(related).rejects.toThrow(/targets resource "orders"/);
    expect(calls).toEqual([]);
  });

  it("should_derive_the_child_fields_of_related_rows_through_their_relations", async () => {
    const recorded: FieldDef = makeField({
      name: "recorded_as",
      type: "string",
      derive: {
        cases: [
          {
            when: { field: "snapshot_name", op: "neq", valueField: "user.name" },
            value: "Recorded as {snapshot_name}",
          },
        ],
      },
    });
    const seats = makeResource({
      name: "orders",
      path: "/orders",
      fields: [...ORDERS.fields, recorded],
    });
    const customers = makeResource({ ...CUSTOMERS, relations: [ORDERS_RELATION] });
    const config = resolveConfig(
      makeGenerated({ resources: [customers, seats] }),
      defineConfig({}),
    );
    const page = {
      items: [
        { id: 1, snapshot_name: "Ada", user: { name: "Ada Lovelace" } },
        { id: 2, snapshot_name: "Grace", user: { name: "Grace" } },
      ],
      total: 2,
    };
    const { admin } = relatedAdmin({ listRelated: () => Promise.resolve(page) }, config);

    const result = await admin.resource("customers").related("orders", PARENT_ID, query);

    expect(result.items.map((row) => row["recorded_as"])).toEqual(["Recorded as Ada", null]);
  });
});

describe("createAdmin URL state", () => {
  const PREFIX = "orders.";
  const CATALOG = makeResource({
    name: "catalog",
    path: "/catalog",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "title", type: "string" }),
      makeField({ name: "tier", type: "enum", enumValues: [1, 2, 3] }),
      makeField({ name: "releasedOn", type: "date" }),
    ],
  });
  const query = createQuery({
    filters: [
      { field: "title", op: "contains", value: "Café & Co ✓" },
      { field: "tier", op: "in", value: [1, 3] },
      { field: "releasedOn", op: "gte", value: "2026-02-01" },
    ],
    sort: [{ field: "title", dir: "desc" }],
    search: "a&b=c ü",
    page: { kind: "cursor", first: 10, after: "cursor&next" },
  });

  function catalog() {
    const config = resolveConfig(makeGenerated({ resources: [CATALOG] }), defineConfig({}));
    return createAdmin(config, { adapter: fakeAdapter().adapter }).resource("catalog");
  }

  it("should_round_trip_query_when_serializing_then_parsing_via_resource", () => {
    const handle = catalog();

    const params = new URLSearchParams(handle.serializeQuery(query, { prefix: PREFIX }).toString());
    const parsed = handle.parseQuery(params, { prefix: PREFIX });

    expect(parsed).toEqual({ query, dropped: [] });
  });

  it("should_omit_defaults_when_serializing_with_custom_defaults", () => {
    const handle = catalog();
    const defaults = createQuery({ sort: [{ field: "title", dir: "desc" }] });

    const params = handle.serializeQuery(defaults, { defaults });
    const parsed = handle.parseQuery(params, { defaults });

    expect(params.toString()).toBe("");
    expect(parsed).toEqual({ query: defaults, dropped: [] });
  });

  it("should_report_dropped_params_when_url_is_foreign", () => {
    const handle = catalog();
    const params = new URLSearchParams("f.ghost.eq=1&utm_source=mail&s=title,nope&q=lamp");

    const parsed = handle.parseQuery(params);

    expect(parsed.query.search).toBe("lamp");
    expect(parsed.query.sort).toEqual([{ field: "title", dir: "asc" }]);
    expect([...parsed.dropped].sort()).toEqual(["f.ghost.eq", "s", "utm_source"]);
  });

  it("should_reject_prefix_without_delimiter_when_serializing", () => {
    const handle = catalog();

    const serialize = () => handle.serializeQuery(query, { prefix: "orders" });

    expect(serialize).toThrow(AdminError);
    expect(serialize).toThrow('Query URL prefix "orders" must be one segment ending with "."');
  });
});

describe("createAdmin forms", () => {
  const TAGS = ["new"];
  const ARTICLES = makeResource({
    name: "articles",
    path: "/articles",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({ name: "title", type: "string", required: true }),
      makeField({
        name: "tags",
        type: "list",
        items: makeField({ type: "string" }),
        default: TAGS,
      }),
    ],
  });

  function articles() {
    const config = resolveConfig(makeGenerated({ resources: [ARTICLES] }), defineConfig({}));
    return createAdmin(config, { adapter: fakeAdapter().adapter }).resource("articles");
  }

  it("should_return_same_schema_instance_when_form_is_requested_twice", () => {
    const handle = articles();

    const first = handle.form("create");
    const second = handle.form("create");

    expect(second).toBe(first);
    expect(second.schema).toBe(first.schema);
    expect(handle.form("update").schema).not.toBe(first.schema);
  });

  it("should_return_fresh_defaults_when_defaults_called_twice", () => {
    const form = articles().form("create");

    const first = form.defaults();
    const second = form.defaults();

    expect(first).toEqual({ tags: TAGS });
    expect(second).toEqual(first);
    expect(second["tags"]).not.toBe(first["tags"]);
  });

  it("should_require_field_on_create_only_when_mode_differs", async () => {
    const handle = articles();

    const created = await handle.form("create").schema["~standard"].validate({});
    const updated = await handle.form("update").schema["~standard"].validate({});

    expect(created.issues?.map((issue) => issue.path)).toEqual([["title"]]);
    expect(updated).toEqual({ value: {} });
  });

  it("should_list_writable_field_schemas_when_reading_field_schemas", async () => {
    const form = articles().form("create");

    const title = form.fieldSchemas["title"];
    const result = await title?.["~standard"].validate(42);

    expect(Object.keys(form.fieldSchemas)).toEqual(["title", "tags"]);
    expect(result?.issues).toHaveLength(1);
  });

  it("should_report_vendor_admigo_when_reading_standard_props", () => {
    const form = articles().form("create");

    const vendors = [form.schema, ...Object.values(form.fieldSchemas)].map(
      (schema) => schema["~standard"].vendor,
    );

    expect(vendors).toEqual(["admigo", "admigo", "admigo"]);
  });

  it("should_fit_standard_schema_resolvers_when_passing_form_schemas", () => {
    const form = articles().form("create");

    const resolved = standardSchemaResolver(form.schema);

    expectTypeOf(form.schema).toExtend<
      StandardSchemaV1<Record<string, unknown>, Record<string, unknown>>
    >();
    expectTypeOf(form.fieldSchemas).toExtend<Readonly<Record<string, StandardSchemaV1>>>();
    expect(resolved).toBe(form.schema);
  });

  it("should_fit_standard_schema_resolvers_when_passing_operation_and_runtime_forms", async () => {
    const { admin } = setup();
    const operationForm = admin.operationForm(ARCHIVE.id);

    const { form: runtimeForm } = await admin
      .resource("products")
      .form("create")
      .withRuntimeRules({});

    expectTypeOf(operationForm.schema).toExtend<
      StandardSchemaV1<Record<string, unknown>, Record<string, unknown>>
    >();
    expectTypeOf(runtimeForm.schema).toExtend<
      StandardSchemaV1<Record<string, unknown>, Record<string, unknown>>
    >();
    expect(standardSchemaResolver(operationForm.schema)).toBe(operationForm.schema);
    expect(standardSchemaResolver(runtimeForm.schema)).toBe(runtimeForm.schema);
  });
});
