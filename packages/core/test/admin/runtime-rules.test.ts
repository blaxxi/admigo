import { describe, expect, it } from "vitest";
import type { DataAdapter } from "../../src/adapter/index.js";
import { createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import type { OperationDef, RuleSource } from "../../src/model/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const PRODUCTS = "products";
const RECORD_ID = 7;
const PRODUCT_PARAM = "product";
const FORM_RULES = "products.rules";
const RECORD_RULES = "products.recordRules";
const REFUND = "orders.refund";
const REFUND_RULES = "orders.refundRules";
const GENERATED_MAX = 120;
const CONFIG_MAX = 100;
const SERVER_MAX = 80;
const REFUNDABLE = 25.5;
const CENT = 0.01;
const STATUSES = ["draft", "active", "archived"];
const ORDERED_STATUSES = ["active", "archived"];
const RECORD_RULES_PATH = "meta.rules";
const DATA_PATH = "data";

const FIELDS = [
  makeField({ name: "id", type: "integer", readOnly: true }),
  makeField({ name: "title", required: true, constraints: { maxLength: GENERATED_MAX } }),
  makeField({ name: "status", type: "enum", enumValues: STATUSES }),
  makeField({ name: "sku", readOnly: true }),
];
const PRODUCT_PATH_PARAM: OperationDef["params"][number] = {
  name: PRODUCT_PARAM,
  in: "path",
  required: true,
  field: makeField({ name: PRODUCT_PARAM, type: "integer" }),
};
const FORM_RULES_DEF = makeOperation({ id: FORM_RULES, method: "get", path: "/products/rules" });
const RECORD_RULES_DEF = makeOperation({
  id: RECORD_RULES,
  method: "get",
  path: "/products/{product}/rules",
  scope: "member",
  params: [PRODUCT_PATH_PARAM],
});
const JSON_MEDIA_TYPE = "application/json";
const REFUND_FIELDS = [
  makeField({ name: "amount", type: "number", required: true }),
  makeField({ name: "reason" }),
];
const REFUND_DEF = makeOperation({
  id: REFUND,
  path: "/orders/{order}/refund",
  resource: "orders",
  scope: "member",
  body: {
    contentTypes: [JSON_MEDIA_TYPE],
    fields: REFUND_FIELDS,
    fieldsByContentType: { [JSON_MEDIA_TYPE]: REFUND_FIELDS },
    required: true,
  },
});
const REFUND_RULES_DEF = makeOperation({
  id: REFUND_RULES,
  method: "get",
  path: "/orders/{order}/refund-rules",
  resource: "orders",
  scope: "member",
  params: [{ ...PRODUCT_PATH_PARAM, name: "order" }],
});
const REFUND_SCHEMA = {
  type: "object",
  required: ["amount", "reason"],
  properties: {
    amount: { type: "number", exclusiveMinimum: 0, maximum: REFUNDABLE },
    reason: { type: "string", minLength: 3, maxLength: 500 },
  },
};

interface SetupOptions {
  readonly rules?: RuleSource;
  readonly invoke?: DataAdapter["invoke"];
  readonly get?: DataAdapter["get"];
  readonly overrides?: ConfigOverrides;
}

function setup(options: SetupOptions = {}) {
  const resource = makeResource({
    name: PRODUCTS,
    fields: FIELDS,
    ...(options.rules !== undefined && { validation: { rules: options.rules } }),
  });
  const config = resolveConfig(
    makeGenerated({
      resources: [resource],
      operations: [FORM_RULES_DEF, RECORD_RULES_DEF, REFUND_DEF, REFUND_RULES_DEF],
    }),
    defineConfig(options.overrides ?? {}),
  );
  const fake = fakeAdapter({
    ...(options.invoke !== undefined && { invoke: options.invoke }),
    ...(options.get !== undefined && { get: options.get }),
  });
  const admin = createAdmin(config, { adapter: fake.adapter });
  const callsOf = (method: string) => fake.calls.filter((call) => call.method === method);
  return { admin, handle: admin.resource(PRODUCTS), callsOf };
}

function answering(payload: unknown): DataAdapter["invoke"] {
  return () => Promise.resolve(payload);
}

function titleOf(length: number): { title: string } {
  return { title: "x".repeat(length) };
}

const FORM_SOURCE: RuleSource = {
  kind: "operation",
  operationId: FORM_RULES,
  format: "fields",
  path: DATA_PATH,
};
const RECORD_SOURCE: RuleSource = { kind: "record", path: RECORD_RULES_PATH, format: "fields" };
const MEMBER_SOURCE: RuleSource = {
  kind: "operation",
  operationId: RECORD_RULES,
  format: "fields",
};
const CONFIG_MAX_OVERRIDE: ConfigOverrides = {
  resources: { [PRODUCTS]: { fields: { title: { constraints: { maxLength: CONFIG_MAX } } } } },
};

describe("AdminForm.withRuntimeRules", () => {
  it("should_apply_server_over_config_over_generated_when_all_declare_maxLength", async () => {
    const payload = { data: { title: { constraints: { maxLength: SERVER_MAX } } } };
    const { handle } = setup({
      rules: FORM_SOURCE,
      invoke: answering(payload),
      overrides: CONFIG_MAX_OVERRIDE,
    });
    const validate = handle.form("create").schema["~standard"].validate;

    const { form, dropped } = await handle.form("create").withRuntimeRules({});
    const merged = form.schema["~standard"].validate;

    expect(dropped).toEqual([]);
    expect((await validate(titleOf(SERVER_MAX + 1))).issues).toBeUndefined();
    expect((await validate(titleOf(CONFIG_MAX + 1))).issues).toHaveLength(1);
    expect((await merged(titleOf(SERVER_MAX))).issues).toBeUndefined();
    expect((await merged(titleOf(SERVER_MAX + 1))).issues).toHaveLength(1);
  });

  it("should_keep_config_value_when_server_omits_key", async () => {
    const { handle } = setup({
      rules: FORM_SOURCE,
      invoke: answering({ data: { title: { required: false } } }),
      overrides: CONFIG_MAX_OVERRIDE,
    });

    const { form } = await handle.form("create").withRuntimeRules({});

    expect(form.fields.find((field) => field.name === "title")).toMatchObject({
      required: false,
      constraints: { maxLength: CONFIG_MAX },
    });
  });

  it("should_report_form_scope_when_operation_has_no_path_params", () => {
    const { handle } = setup({ rules: FORM_SOURCE });

    const scope = handle.form("create").validation.rules;

    expect(scope).toBe("form");
  });

  it.each([
    ["source reads record", RECORD_SOURCE],
    ["operation has a path param", MEMBER_SOURCE],
  ] satisfies [string, RuleSource][])("should_report_record_scope_when_%s", (_case, rules) => {
    const { handle } = setup({ rules });

    const scope = handle.form("update").validation.rules;

    expect(scope).toBe("record");
  });

  it.each([
    ["source reads record", RECORD_SOURCE],
    ["operation needs a path param", MEMBER_SOURCE],
  ] satisfies [string, RuleSource][])(
    "should_report_no_rules_and_keep_create_form_when_%s",
    async (_case, rules) => {
      const { handle, callsOf } = setup({ rules });
      const createForm = handle.form("create");

      const loaded = await createForm.withRuntimeRules({});

      expect(createForm.validation.rules).toBe("none");
      expect(loaded).toEqual({ form: createForm, dropped: [] });
      expect(loaded.form).toBe(createForm);
      expect([...callsOf("invoke"), ...callsOf("get")]).toEqual([]);
    },
  );

  it("should_load_record_when_record_source_has_no_record_input", async () => {
    const record = { id: RECORD_ID, meta: { rules: { status: { enumValues: ORDERED_STATUSES } } } };
    const { handle, callsOf } = setup({ rules: RECORD_SOURCE, get: () => Promise.resolve(record) });
    const controller = new AbortController();

    const { form } = await handle
      .form("update")
      .withRuntimeRules({ id: RECORD_ID, signal: controller.signal });
    const result = await form.schema["~standard"].validate({ status: "draft" });

    expect(callsOf("get").map((call) => call.args.slice(1))).toEqual([
      [RECORD_ID, { signal: controller.signal }],
    ]);
    expect(result.issues?.map((issue) => issue.path)).toEqual([["status"]]);
  });

  it("should_read_given_record_without_request_when_record_is_passed", async () => {
    const record = { meta: { rules: { status: { enumValues: ORDERED_STATUSES } } } };
    const { handle, callsOf } = setup({ rules: RECORD_SOURCE });

    const { form } = await handle.form("update").withRuntimeRules({ id: RECORD_ID, record });

    expect(form.fields.find((field) => field.name === "status")?.enumValues).toEqual(
      ORDERED_STATUSES,
    );
    expect(callsOf("get")).toEqual([]);
  });

  it("should_keep_static_rules_when_record_has_no_rules", async () => {
    const { handle } = setup({ rules: RECORD_SOURCE });
    const updateForm = handle.form("update");

    const { form, dropped } = await updateForm.withRuntimeRules({ record: { meta: {} } });

    expect(form.fields).toEqual(updateForm.fields);
    expect(dropped).toEqual([]);
  });

  it("should_fill_path_param_with_id_when_rules_operation_is_member", async () => {
    const { handle, callsOf } = setup({ rules: MEMBER_SOURCE, invoke: answering({}) });

    await handle.form("update").withRuntimeRules({ id: RECORD_ID });

    expect(callsOf("invoke").map((call) => call.args.slice(0, 2))).toEqual([
      [RECORD_RULES_DEF, { path: { [PRODUCT_PARAM]: RECORD_ID } }],
    ]);
  });

  it("should_reject_without_request_when_record_operation_has_no_id", async () => {
    const { handle, callsOf } = setup({ rules: MEMBER_SOURCE });

    const result = handle.form("update").withRuntimeRules({});

    await expect(result).rejects.toMatchObject({
      kind: "validation",
      message: "A record id is needed to load these rules",
      delivery: "notSent",
    });
    expect(callsOf("invoke")).toEqual([]);
  });

  it.each([
    ["payload is array", [{ title: { required: true } }]],
    ["payload is missing at path", { rules: {} }],
  ])("should_reject_server_error_when_%s", async (_case, payload) => {
    const { handle } = setup({ rules: FORM_SOURCE, invoke: answering(payload) });

    const result = handle.form("create").withRuntimeRules({});

    await expect(result).rejects.toMatchObject({
      kind: "server",
      message: "Runtime rules must be an object",
      delivery: "answered",
    });
  });

  it("should_leave_static_form_unchanged_when_merging", async () => {
    const payload = { data: { title: { constraints: { maxLength: SERVER_MAX } }, ghost: {} } };
    const { handle } = setup({ rules: FORM_SOURCE, invoke: answering(payload) });
    const staticForm = handle.form("create");
    const before = structuredClone(staticForm.fields);

    const { form, dropped } = await staticForm.withRuntimeRules({});

    expect(form).not.toBe(staticForm);
    expect(staticForm.fields).toEqual(before);
    expect(handle.form("create")).toBe(staticForm);
    expect(dropped).toEqual(["rules.ghost"]);
  });

  it("should_add_field_when_server_makes_read_only_field_writable", async () => {
    const { handle } = setup({
      rules: FORM_SOURCE,
      invoke: answering({ data: { sku: { readOnly: false }, ghost: { readOnly: false } } }),
    });

    const { form } = await handle.form("create").withRuntimeRules({});

    expect(form.fields.map((field) => field.name)).toEqual(["title", "status", "sku"]);
    expect(Object.keys(form.fieldSchemas)).toEqual(["title", "status", "sku"]);
  });

  it("should_resolve_to_itself_when_form_has_no_more_rules_to_load", async () => {
    const { handle, callsOf } = setup({ rules: FORM_SOURCE, invoke: answering({ data: {} }) });
    const unsourced = setup().handle.form("create");

    const { form } = await handle.form("create").withRuntimeRules({});
    const again = await form.withRuntimeRules({});
    const plain = await unsourced.withRuntimeRules({});

    expect(again).toEqual({ form, dropped: [] });
    expect(again.form).toBe(form);
    expect(form.validation).toBe(handle.form("create").validation);
    expect(plain.form).toBe(unsourced);
    expect(callsOf("invoke")).toHaveLength(1);
  });

  it("should_cap_amount_when_operation_form_loads_json_schema_rules", async () => {
    const { admin, callsOf } = setup({
      invoke: answering({ data: REFUND_SCHEMA }),
      overrides: {
        operations: {
          [REFUND]: {
            validation: {
              rules: {
                kind: "operation",
                operationId: REFUND_RULES,
                format: "jsonSchema",
                path: DATA_PATH,
              },
            },
          },
        },
      },
    });
    const refundForm = admin.operationForm(REFUND);

    const { form, dropped } = await refundForm.withRuntimeRules({ id: RECORD_ID });
    const validate = form.schema["~standard"].validate;

    expect(refundForm.validation.rules).toBe("record");
    expect(dropped).toEqual([]);
    expect(callsOf("invoke").map((call) => call.args[1])).toEqual([{ path: { order: RECORD_ID } }]);
    expect((await validate({ amount: REFUNDABLE + CENT, reason: "Broken" })).issues).toHaveLength(
      1,
    );
    expect((await validate({ amount: REFUNDABLE })).issues?.map((issue) => issue.path)).toEqual([
      ["reason"],
    ]);
    expect(await validate({ amount: REFUNDABLE, reason: "Broken" })).toEqual({
      value: { amount: REFUNDABLE, reason: "Broken" },
    });
  });
});
