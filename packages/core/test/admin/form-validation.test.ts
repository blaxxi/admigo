import { describe, expect, it } from "vitest";
import type { AdapterCapabilities, DataAdapter } from "../../src/adapter/index.js";
import { AdminError, createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { ValidationSettings } from "../../src/model/index.js";
import { FAKE_CAPABILITIES, fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const RESOURCE = "products";
const RECORD_ID = 7;
const ID_PARAM = "product";
const VALIDATE_OPERATION = "products.validate";
const RULES_OPERATION = "products.rules";
const NESTED_OPERATION = "products.variants.validate";
const UNKNOWN_OPERATION = "products.ghost";
const TITLE = "Lamp";
const SECRET = "hidden";
const KIND_PLAIN = "plain";
const KIND_SPECIAL = "special";
const LISTED_FIELDS = ["title"];
const TAKEN = "taken";
const FORM_ERROR = "Order is locked";
const UNPROCESSABLE = 422;
const DEBOUNCE = { debounceMs: 300 } as const;
const UNSUPPORTED_NOT_SENT: unknown = expect.objectContaining({
  kind: "unsupported",
  delivery: "notSent",
});
const VALIDATE_ONLY_CAPABILITIES = { ...FAKE_CAPABILITIES, validateOnly: true };

const FIELDS = [
  makeField({ name: "id", type: "integer", readOnly: true }),
  makeField({ name: "title", required: true }),
  makeField({ name: "kind" }),
  makeField({
    name: "note",
    live: "change",
    visibleWhen: { field: "kind", op: "eq", value: KIND_SPECIAL },
  }),
];
const VALIDATE_OPERATION_DEF = makeOperation({
  id: VALIDATE_OPERATION,
  path: "/products/{product}/validate",
  scope: "member",
  params: [
    {
      name: ID_PARAM,
      in: "path",
      required: true,
      field: makeField({ name: ID_PARAM, type: "integer" }),
    },
  ],
});
const NESTED_OPERATION_DEF = makeOperation({
  id: NESTED_OPERATION,
  path: "/products/{product}/variants/{variant}/validate",
  scope: "member",
  params: ["product", "variant"].map((name) => ({
    name,
    in: "path",
    required: true,
    field: makeField({ name, type: "integer" }),
  })),
});
const RULES_OPERATION_DEF = makeOperation({
  id: RULES_OPERATION,
  method: "get",
  path: "/products/rules",
});

function setup(
  validation?: ValidationSettings,
  overrides: Partial<DataAdapter> = {},
  invokable = true,
) {
  const resource = makeResource({
    name: RESOURCE,
    fields: FIELDS,
    ...(validation !== undefined && { validation }),
  });
  const config = resolveConfig(
    makeGenerated({
      resources: [resource],
      operations: [VALIDATE_OPERATION_DEF, NESTED_OPERATION_DEF, RULES_OPERATION_DEF],
    }),
    defineConfig({}),
  );
  const fake = fakeAdapter({ capabilities: () => VALIDATE_ONLY_CAPABILITIES, ...overrides });
  const adapter: DataAdapter = invokable ? fake.adapter : { ...fake.adapter, invoke: undefined };
  const admin = createAdmin(config, { adapter });
  return { handle: admin.resource(RESOURCE), calls: fake.calls };
}

describe("form validation settings", () => {
  it("should_resolve_both_when_nothing_is_declared", () => {
    const { handle } = setup();

    const { validation } = handle.form("create");

    expect(validation).toEqual({ mode: "both", server: true, live: "blur", rules: "none" });
  });

  it("should_prefer_form_mode_over_resource_mode_when_both_are_set", () => {
    const { handle } = setup({ mode: "client", update: { mode: "server" } });

    const created = handle.form("create").validation.mode;
    const updated = handle.form("update").validation.mode;

    expect(created).toBe("client");
    expect(updated).toBe("server");
  });

  it("should_report_no_server_validation_when_mode_is_client", () => {
    const { handle } = setup({ mode: "client", server: { operationId: VALIDATE_OPERATION } });

    const { validation } = handle.form("create");

    expect(validation.server).toBe(false);
  });

  it("should_report_no_server_validation_when_adapter_cannot_validate", () => {
    const { handle } = setup(undefined, { capabilities: () => FAKE_CAPABILITIES });

    const { validation } = handle.form("create");

    expect(validation.server).toBe(false);
  });

  it("should_report_server_validation_when_route_is_operation", () => {
    const { handle } = setup(
      { server: { operationId: VALIDATE_OPERATION } },
      { capabilities: () => FAKE_CAPABILITIES },
    );

    const { validation } = handle.form("update");

    expect(validation.server).toBe(true);
  });

  it("should_report_server_validation_only_when_id_can_fill_required_path_param", () => {
    const { handle } = setup({ server: { operationId: VALIDATE_OPERATION } });

    const created = handle.form("create").validation.server;
    const updated = handle.form("update").validation.server;

    expect(created).toBe(false);
    expect(updated).toBe(true);
  });

  it("should_report_no_server_validation_when_route_operation_is_unknown", () => {
    const { handle } = setup({ server: { operationId: UNKNOWN_OPERATION } });

    const { validation } = handle.form("update");

    expect(validation.server).toBe(false);
  });

  it("should_report_no_server_validation_when_adapter_cannot_invoke", () => {
    const { handle } = setup({ server: { operationId: VALIDATE_OPERATION } }, {}, false);

    const { validation } = handle.form("update");

    expect(validation.server).toBe(false);
  });

  it("should_report_no_server_validation_when_operation_has_several_path_params", () => {
    const { handle } = setup({ server: { operationId: NESTED_OPERATION } });

    const { validation } = handle.form("update");

    expect(validation.server).toBe(false);
  });

  it("should_read_live_trigger_when_resource_declares_it", () => {
    const { handle } = setup({ live: DEBOUNCE });

    const { validation } = handle.form("create");

    expect(validation.live).toEqual(DEBOUNCE);
  });

  it.each<[string, ValidationSettings["rules"], string]>([
    ["record", { kind: "record", path: "meta.rules", format: "fields" }, "record"],
    [
      "member_operation",
      { kind: "operation", operationId: VALIDATE_OPERATION, format: "fields" },
      "record",
    ],
    [
      "collection_operation",
      { kind: "operation", operationId: RULES_OPERATION, format: "jsonSchema" },
      "form",
    ],
  ])("should_scope_rules_when_source_is_%s", (_label, rules, scope) => {
    const { handle } = setup({ rules });

    const { validation } = handle.form("update");

    expect(validation.rules).toBe(scope);
  });

  it("should_expose_writable_fields_in_order_when_reading_fields", () => {
    const { handle } = setup();

    const { fields } = handle.form("create");

    expect(fields.map((field) => field.name)).toEqual(["title", "kind", "note"]);
    expect(fields[2]?.live).toBe("change");
  });
});

describe("form validation in server mode", () => {
  it("should_accept_empty_required_field_when_mode_is_server", async () => {
    const { handle } = setup({ mode: "server" });
    const form = handle.form("create");

    const result = await form.schema["~standard"].validate({});
    const title = await form.fieldSchemas["title"]?.["~standard"].validate(undefined);

    expect(result).toEqual({ value: {} });
    expect(title).toEqual({ value: undefined });
  });

  it("should_strip_hidden_fields_when_mode_is_server", async () => {
    const { handle } = setup({ mode: "server" });

    const result = await handle
      .form("create")
      .schema["~standard"].validate({ title: TITLE, kind: KIND_PLAIN, note: SECRET });

    expect(result).toEqual({ value: { title: TITLE, kind: KIND_PLAIN } });
  });
});

describe("validateOnServer", () => {
  it("should_call_adapter_validate_with_fields_when_route_is_request", async () => {
    const { handle, calls } = setup();
    const signal = new AbortController().signal;

    await handle
      .form("update")
      .validateOnServer(
        { title: TITLE, kind: KIND_PLAIN, note: SECRET },
        { id: RECORD_ID, fields: LISTED_FIELDS, signal },
      );

    const validate = calls.filter((call) => call.method === "validate");
    expect(validate).toEqual([
      {
        method: "validate",
        args: [
          handle.def,
          {
            mode: "update",
            id: RECORD_ID,
            data: { title: TITLE, kind: KIND_PLAIN },
            fields: LISTED_FIELDS,
          },
          { signal },
        ],
      },
    ]);
  });

  it("should_invoke_operation_with_id_when_route_is_operation", async () => {
    const { handle, calls } = setup({ server: { operationId: VALIDATE_OPERATION } });

    await handle.form("update").validateOnServer({ title: TITLE }, { id: RECORD_ID });

    const invoked = calls.filter((call) => call.method === "invoke");
    expect(invoked).toEqual([
      {
        method: "invoke",
        args: [
          VALIDATE_OPERATION_DEF,
          { body: { title: TITLE }, path: { [ID_PARAM]: RECORD_ID } },
          undefined,
        ],
      },
    ]);
  });

  it("should_reject_unsupported_without_call_when_operation_has_several_path_params", async () => {
    const { handle, calls } = setup({ server: { operationId: NESTED_OPERATION } });

    const result = handle.form("update").validateOnServer({ title: TITLE }, { id: RECORD_ID });

    await expect(result).rejects.toThrow(UNSUPPORTED_NOT_SENT);
    expect(calls.filter((call) => call.method === "invoke")).toEqual([]);
  });

  it("should_reject_unsupported_without_call_when_adapter_cannot_validate", async () => {
    const { handle, calls } = setup(undefined, { capabilities: () => FAKE_CAPABILITIES });

    const result = handle.form("create").validateOnServer({ title: TITLE });

    await expect(result).rejects.toThrow(UNSUPPORTED_NOT_SENT);
    expect(calls.filter((call) => call.method !== "capabilities")).toEqual([]);
  });

  it("should_reject_unsupported_without_call_when_capability_is_withdrawn", async () => {
    let capabilities: AdapterCapabilities = VALIDATE_ONLY_CAPABILITIES;
    const { handle, calls } = setup(undefined, { capabilities: () => capabilities });
    const form = handle.form("create");
    capabilities = FAKE_CAPABILITIES;

    const result = form.validateOnServer({ title: TITLE });

    await expect(result).rejects.toThrow(UNSUPPORTED_NOT_SENT);
    expect(form.validation.server).toBe(true);
    expect(calls.filter((call) => call.method === "validate")).toEqual([]);
  });

  it("should_reject_unsupported_without_call_when_mode_is_client", async () => {
    const { handle, calls } = setup({ mode: "client" });

    const result = handle.form("create").validateOnServer({ title: TITLE });

    await expect(result).rejects.toThrow(UNSUPPORTED_NOT_SENT);
    expect(calls.filter((call) => call.method !== "capabilities")).toEqual([]);
  });

  it("should_narrow_field_errors_to_listed_fields_when_route_is_operation", async () => {
    const error = new AdminError("validation", "Invalid", {
      fieldErrors: { title: [TAKEN], kind: [TAKEN] },
      formError: FORM_ERROR,
      status: UNPROCESSABLE,
      delivery: "answered",
    });
    const { handle } = setup(
      { server: { operationId: VALIDATE_OPERATION } },
      { invoke: () => Promise.reject(error) },
    );

    const result = handle
      .form("update")
      .validateOnServer({ title: TITLE }, { id: RECORD_ID, fields: LISTED_FIELDS });

    await expect(result).rejects.toMatchObject({
      kind: "validation",
      fieldErrors: { title: [TAKEN] },
      formError: FORM_ERROR,
      status: UNPROCESSABLE,
      delivery: "answered",
    });
    await expect(result).rejects.not.toHaveProperty("fieldErrors.kind");
  });

  it("should_resolve_when_only_unlisted_fields_fail_on_operation_route", async () => {
    const error = new AdminError("validation", "Invalid", { fieldErrors: { kind: [TAKEN] } });
    const { handle } = setup(
      { server: { operationId: VALIDATE_OPERATION } },
      { invoke: () => Promise.reject(error) },
    );

    const result = handle
      .form("update")
      .validateOnServer({ title: TITLE }, { id: RECORD_ID, fields: LISTED_FIELDS });

    await expect(result).resolves.toBeUndefined();
  });

  it("should_keep_validation_error_when_adapter_rejects", async () => {
    const error = new AdminError("validation", "Invalid", { fieldErrors: { title: [TAKEN] } });
    const { handle } = setup(undefined, { validate: () => Promise.reject(error) });

    const result = handle.form("create").validateOnServer({ title: TITLE });

    await expect(result).rejects.toBe(error);
  });
});
