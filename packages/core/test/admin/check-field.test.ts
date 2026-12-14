import { describe, expect, it } from "vitest";
import type { DataAdapter } from "../../src/adapter/index.js";
import { AdminError, createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { FieldCheck, OperationDef, ValidationMode } from "../../src/model/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const RESOURCE = "customers";
const EMAIL = "email";
const NAME = "name";
const COUNTRY = "country";
const EMAIL_VALUE = "ada@example.com";
const COUNTRY_VALUE = "NL";
const RECORD_ID = 42;
const CHECK_EMAIL = "customers.checkEmail";
const LOOKUP_EMAIL = "customers.lookupEmail";
const MEMBER_CHECK = "customers.checkMemberEmail";
const NESTED_CHECK = "customers.addresses.checkEmail";
const UNKNOWN_CHECK = "customers.ghost";
const ID_PARAM = "except";
const PATH_PARAM = "customer";
const PARAM = "address";
const TAKEN = "The email has already been taken.";
const LOCKED = "Customer is locked";
const UNPROCESSABLE = 422;
const FORBIDDEN = 403;
const SLOW_MS = 20;

const CHECK_EMAIL_DEF = makeOperation({ id: CHECK_EMAIL, path: "/customers/email-check" });
const LOOKUP_EMAIL_DEF = makeOperation({
  id: LOOKUP_EMAIL,
  method: "get",
  path: "/customers/email-lookup",
});
const MEMBER_CHECK_DEF = makeOperation({
  id: MEMBER_CHECK,
  path: "/customers/{customer}/email-check",
  scope: "member",
  params: [pathParam(PATH_PARAM)],
});
const NESTED_CHECK_DEF = makeOperation({
  id: NESTED_CHECK,
  path: "/customers/{customer}/addresses/{address}/email-check",
  scope: "member",
  params: [pathParam(PATH_PARAM), pathParam(PARAM)],
});

function pathParam(name: string): OperationDef["params"][number] {
  return { name, in: "path", required: true, field: makeField({ name, type: "integer" }) };
}

interface SetupOptions {
  readonly mode?: ValidationMode;
  readonly invokable?: boolean;
  readonly invoke?: DataAdapter["invoke"];
}

function setup(check: FieldCheck | undefined, options: SetupOptions = {}) {
  const email = makeField({
    name: EMAIL,
    type: "email",
    required: true,
    ...(check !== undefined && { check }),
  });
  const resource = makeResource({
    name: RESOURCE,
    fields: [makeField({ name: NAME }), makeField({ name: COUNTRY }), email],
    ...(options.mode !== undefined && { validation: { mode: options.mode } }),
  });
  const config = resolveConfig(
    makeGenerated({
      resources: [resource],
      operations: [CHECK_EMAIL_DEF, LOOKUP_EMAIL_DEF, MEMBER_CHECK_DEF, NESTED_CHECK_DEF],
    }),
    defineConfig({}),
  );
  const fake = fakeAdapter(options.invoke === undefined ? {} : { invoke: options.invoke });
  const adapter: DataAdapter =
    options.invokable === false ? { ...fake.adapter, invoke: undefined } : fake.adapter;
  const admin = createAdmin(config, { adapter });
  const invokes = () => fake.calls.filter((call) => call.method === "invoke");
  return { handle: admin.resource(RESOURCE), invokes };
}

function rejectWith(error: AdminError): DataAdapter["invoke"] {
  return () => Promise.reject(error);
}

function taken(fieldErrors: AdminError["fieldErrors"], formError?: string): AdminError {
  return new AdminError("validation", TAKEN, {
    status: UNPROCESSABLE,
    delivery: "answered",
    ...(fieldErrors !== undefined && { fieldErrors }),
    ...(formError !== undefined && { formError }),
  });
}

function abortable(): DataAdapter["invoke"] {
  return (_operation, _input, opts) =>
    new Promise((resolve, reject) => {
      const signal = opts?.signal;
      const timer = setTimeout(() => resolve(undefined), SLOW_MS);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
}

describe("AdminForm.checkField", () => {
  it("should_resolve_when_operation_answers_204", async () => {
    const { handle, invokes } = setup({ operationId: CHECK_EMAIL });

    const result = handle.form("create").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });

    await expect(result).resolves.toBeUndefined();
    expect(invokes()).toEqual([
      { method: "invoke", args: [CHECK_EMAIL_DEF, { body: { [EMAIL]: EMAIL_VALUE } }, undefined] },
    ]);
  });

  it("should_send_param_name_and_dependencies_when_check_declares_them", async () => {
    const { handle, invokes } = setup({
      operationId: CHECK_EMAIL,
      param: "address",
      dependsOn: [COUNTRY],
    });

    await handle.form("create").checkField(EMAIL, {
      [EMAIL]: EMAIL_VALUE,
      [COUNTRY]: COUNTRY_VALUE,
      [NAME]: "Ada",
    });

    expect(invokes().map((call) => call.args[1])).toEqual([
      { body: { address: EMAIL_VALUE, [COUNTRY]: COUNTRY_VALUE } },
    ]);
  });

  it("should_send_query_when_operation_uses_get", async () => {
    const { handle, invokes } = setup({ operationId: LOOKUP_EMAIL, idParam: ID_PARAM });

    await handle.form("update").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE }, { id: RECORD_ID });

    expect(invokes().map((call) => call.args[1])).toEqual([
      { query: { [EMAIL]: EMAIL_VALUE, [ID_PARAM]: RECORD_ID } },
    ]);
  });

  it("should_key_errors_by_field_when_param_name_differs", async () => {
    const error = taken({ address: [TAKEN], [COUNTRY]: ["Unknown"] });
    const { handle } = setup(
      { operationId: CHECK_EMAIL, param: "address" },
      {
        invoke: rejectWith(error),
      },
    );

    const result = handle.form("create").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });

    await expect(result).rejects.toMatchObject({
      kind: "validation",
      status: UNPROCESSABLE,
      delivery: "answered",
      fieldErrors: { [EMAIL]: [TAKEN] },
    });
  });

  it("should_use_form_error_when_no_field_entry_matches", async () => {
    const { handle } = setup(
      { operationId: CHECK_EMAIL },
      {
        invoke: rejectWith(taken({ [COUNTRY]: ["Unknown"] }, LOCKED)),
      },
    );

    const result = handle.form("create").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });

    await expect(result).rejects.toMatchObject({ fieldErrors: { [EMAIL]: [LOCKED] } });
  });

  it("should_send_record_id_as_id_param_when_updating", async () => {
    const { handle, invokes } = setup({ operationId: CHECK_EMAIL, idParam: ID_PARAM });

    await handle.form("update").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE }, { id: RECORD_ID });

    expect(invokes().map((call) => call.args[1])).toEqual([
      { body: { [EMAIL]: EMAIL_VALUE, [ID_PARAM]: RECORD_ID } },
    ]);
  });

  it("should_fill_single_path_param_when_id_is_given", async () => {
    const { handle, invokes } = setup({ operationId: MEMBER_CHECK });

    await handle.form("update").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE }, { id: RECORD_ID });

    expect(invokes().map((call) => call.args[1])).toEqual([
      { path: { [PATH_PARAM]: RECORD_ID }, body: { [EMAIL]: EMAIL_VALUE } },
    ]);
  });

  it("should_fill_path_param_when_id_param_is_also_set", async () => {
    const { handle, invokes } = setup({ operationId: MEMBER_CHECK, idParam: ID_PARAM });

    await handle.form("update").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE }, { id: RECORD_ID });

    expect(invokes().map((call) => call.args[1])).toEqual([
      {
        path: { [PATH_PARAM]: RECORD_ID },
        body: { [EMAIL]: EMAIL_VALUE, [ID_PARAM]: RECORD_ID },
      },
    ]);
  });

  it("should_keep_dependency_errors_when_server_names_them", async () => {
    const error = taken({ address: [TAKEN], [COUNTRY]: ["Unknown"], [NAME]: ["Too short"] });
    const { handle } = setup(
      { operationId: CHECK_EMAIL, param: "address", dependsOn: [COUNTRY] },
      { invoke: rejectWith(error) },
    );

    const result = handle.form("create").checkField(EMAIL, {
      [EMAIL]: EMAIL_VALUE,
      [COUNTRY]: COUNTRY_VALUE,
    });

    await expect(result).rejects.toMatchObject({
      fieldErrors: { [EMAIL]: [TAKEN], [COUNTRY]: ["Unknown"] },
    });
    await expect(result).rejects.not.toHaveProperty(["fieldErrors", NAME]);
  });

  it("should_skip_request_when_path_param_has_no_id", async () => {
    const { handle, invokes } = setup({ operationId: MEMBER_CHECK });

    const result = handle.form("create").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });

    await expect(result).resolves.toBeUndefined();
    expect(invokes()).toEqual([]);
  });

  it("should_keep_kind_when_check_fails_with_forbidden", async () => {
    const forbidden = new AdminError("forbidden", "Forbidden", { status: FORBIDDEN });
    const { handle } = setup({ operationId: CHECK_EMAIL }, { invoke: rejectWith(forbidden) });

    const result = handle.form("create").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });

    await expect(result).rejects.toBe(forbidden);
  });

  it("should_reject_only_aborted_caller_when_two_checks_overlap", async () => {
    const { handle } = setup({ operationId: CHECK_EMAIL }, { invoke: abortable() });
    const form = handle.form("create");
    const controller = new AbortController();

    const aborted = form.checkField(EMAIL, { [EMAIL]: "a@x.io" }, { signal: controller.signal });
    const current = form.checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });
    controller.abort();

    await expect(aborted).rejects.toMatchObject({ name: "AbortError" });
    await expect(current).resolves.toBeUndefined();
  });

  it("should_reject_not_found_without_request_when_field_has_no_check", async () => {
    const { handle, invokes } = setup(undefined);

    const unchecked = handle.form("create").checkField(EMAIL, { [EMAIL]: EMAIL_VALUE });
    const unknown = handle.form("create").checkField("ghost", {});

    await expect(unchecked).rejects.toMatchObject({ kind: "notFound", delivery: "notSent" });
    await expect(unknown).rejects.toMatchObject({ kind: "notFound", delivery: "notSent" });
    expect(invokes()).toEqual([]);
  });

  it("should_keep_check_in_fields_when_check_can_be_sent", () => {
    const check = { operationId: CHECK_EMAIL };
    const { handle } = setup(check);

    const email = handle.form("create").fields.find((field) => field.name === EMAIL);

    expect(email?.check).toEqual(check);
  });

  it.each([
    ["mode is client", { operationId: CHECK_EMAIL }, { mode: "client" }],
    ["adapter cannot invoke", { operationId: CHECK_EMAIL }, { invokable: false }],
    ["operation is unknown", { operationId: UNKNOWN_CHECK }, {}],
    ["operation has several path params", { operationId: NESTED_CHECK }, {}],
  ] satisfies [string, FieldCheck, SetupOptions][])(
    "should_hide_check_and_refuse_without_request_when_%s",
    async (_case, check, options) => {
      const { handle, invokes } = setup(check, options);
      const form = handle.form("update");

      const email = form.fields.find((field) => field.name === EMAIL);
      const result = form.checkField(EMAIL, { [EMAIL]: EMAIL_VALUE }, { id: RECORD_ID });

      expect(email).toBeDefined();
      expect(email?.check).toBeUndefined();
      await expect(result).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
      expect(invokes()).toEqual([]);
    },
  );
});
