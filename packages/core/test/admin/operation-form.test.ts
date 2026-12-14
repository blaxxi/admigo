import { describe, expect, it } from "vitest";
import { createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation } from "../factories.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const SPEC_OPTIONS = {
  specUrl: "http://localhost:8080/docs/api.json",
  baseUrl: "http://localhost:8080/api",
};
const REFUND = "orders.refund";
const VALIDATE_REFUND = "orders.validateRefund";
const NO_BODY = "orders.recalculate";
const UNKNOWN = "orders.unknown";
const MULTIPART = "multipart/form-data";
const VENDOR_JSON = "application/vnd.api+json";
const VALID_REFUND = { amount: 10, reason: "Damaged" };
const ZERO_AMOUNT = 0;
const SHORT_REASON = "ab";
const NOT_FOUND_NOT_SENT: unknown = expect.objectContaining({
  kind: "notFound",
  delivery: "notSent",
});

function lumenAdmin(overrides: ConfigOverrides = {}) {
  const config = resolveConfig(introspectOpenApi(lumenStoreSpec, SPEC_OPTIONS), overrides);
  const fake = fakeAdapter();
  return { admin: createAdmin(config, { adapter: fake.adapter }), calls: fake.calls };
}

describe("Admin.operationForm", () => {
  it("should_build_refund_form_when_operation_has_json_body", async () => {
    const form = lumenAdmin().admin.operationForm(REFUND);
    const validate = form.schema["~standard"].validate;

    const missing = await validate({});
    const invalid = await validate({ amount: ZERO_AMOUNT, reason: SHORT_REASON });
    const valid = await validate(VALID_REFUND);

    expect(form.fields.map((field) => field.name)).toEqual(["amount", "reason"]);
    expect(missing.issues?.map((issue) => issue.path)).toEqual([["amount"], ["reason"]]);
    expect(invalid.issues?.map((issue) => issue.path)).toEqual([["amount"], ["reason"]]);
    expect(valid).toEqual({ value: VALID_REFUND });
  });

  it("should_ask_only_required_fields_when_an_update_action_fixes_its_values", () => {
    const form = lumenAdmin({
      operations: {
        "products.update": { variants: [{ label: "Archive", input: { status: "archived" } }] },
      },
    }).admin.operationForm("products.update");

    expect(form.fields.filter((field) => !field.required)).toEqual([]);
  });

  it("should_leave_mapped_inputs_out_and_ask_for_picked_ids", () => {
    const form = lumenAdmin({
      operations: {
        [REFUND]: {
          input: { reason: "$record.note" },
          params: { order: { resource: "customers" } },
        },
      },
    }).admin.operationForm(REFUND);

    expect(form.fields.map((field) => field.name)).toEqual(["amount", "order"]);
    expect(form.fields.at(-1)).toMatchObject({
      type: "relation",
      required: true,
      relation: { resource: "customers", kind: "belongsTo" },
    });
  });

  it("should_resolve_default_validation_when_operation_declares_none", () => {
    const form = lumenAdmin().admin.operationForm(REFUND);

    expect(form.validation).toEqual({ mode: "both", server: false, live: "blur", rules: "none" });
  });

  it("should_return_same_form_when_called_twice", () => {
    const { admin } = lumenAdmin();

    const first = admin.operationForm(REFUND);
    const second = admin.operationForm(REFUND);

    expect(second).toBe(first);
  });

  it("should_throw_not_found_when_operation_is_unknown", () => {
    const { admin } = lumenAdmin();

    const lookup = () => admin.operationForm(UNKNOWN);

    expect(lookup).toThrow(NOT_FOUND_NOT_SENT);
  });

  it("should_use_json_fields_when_json_media_type_has_suffix", () => {
    const jsonFields = [makeField({ name: "note" })];
    const multipartFields = [makeField({ name: "file", type: "file" })];
    const operation = makeOperation({
      id: NO_BODY,
      body: {
        contentTypes: [MULTIPART, VENDOR_JSON],
        fields: [...multipartFields, ...jsonFields],
        fieldsByContentType: { [MULTIPART]: multipartFields, [VENDOR_JSON]: jsonFields },
        required: true,
      },
    });
    const config = resolveConfig(makeGenerated({ operations: [operation] }), defineConfig({}));

    const form = createAdmin(config, { adapter: fakeAdapter().adapter }).operationForm(NO_BODY);

    expect(form.fields).toEqual(jsonFields);
  });

  it("should_accept_empty_object_when_operation_has_no_body", async () => {
    const config = resolveConfig(
      makeGenerated({ operations: [makeOperation({ id: NO_BODY })] }),
      defineConfig({}),
    );
    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    const form = admin.operationForm(NO_BODY);
    const result = await form.schema["~standard"].validate({});

    expect(form.fields).toEqual([]);
    expect(result).toEqual({ value: {} });
  });

  it("should_ask_for_path_and_query_params_when_a_read_operation_has_them", async () => {
    const sku = makeField({ name: "sku", label: "SKU", constraints: { maxLength: 17 } });
    const region = makeField({ name: "region", label: "Region" });
    const token = makeField({ name: "token", label: "Token" });
    const lookup = makeOperation({
      id: "products.report",
      method: "get",
      path: "/products/{sku}/report",
      params: [
        { name: "sku", in: "path", required: true, field: sku },
        { name: "region", in: "query", required: false, field: region },
        { name: "token", in: "header", required: true, field: token },
      ],
    });
    const config = resolveConfig(makeGenerated({ operations: [lookup] }), defineConfig({}));

    const form = createAdmin(config, { adapter: fakeAdapter().adapter }).operationForm(lookup.id);
    const missing = await form.schema["~standard"].validate({});

    expect(form.fields.map((field) => [field.name, field.required])).toEqual([
      ["sku", true],
      ["region", false],
    ]);
    expect(form.fields[0]?.constraints?.maxLength).toBe(17);
    expect(missing.issues?.map((issue) => issue.path)).toEqual([["sku"]]);
  });

  it("should_invoke_server_operation_when_operation_declares_server_route", async () => {
    const validateRefund = makeOperation({ id: VALIDATE_REFUND, path: "/orders/refunds/validate" });
    const generated = introspectOpenApi(lumenStoreSpec, SPEC_OPTIONS);
    const config = resolveConfig(
      { ...generated, operations: [...generated.operations, validateRefund] },
      defineConfig({
        operations: { [REFUND]: { validation: { server: { operationId: VALIDATE_REFUND } } } },
      }),
    );
    const fake = fakeAdapter();
    const form = createAdmin(config, { adapter: fake.adapter }).operationForm(REFUND);

    await form.validateOnServer(VALID_REFUND);

    expect(form.validation.server).toBe(true);
    expect(fake.calls.filter((call) => call.method === "invoke")).toEqual([
      { method: "invoke", args: [validateRefund, { body: VALID_REFUND }, undefined] },
    ]);
  });
});
