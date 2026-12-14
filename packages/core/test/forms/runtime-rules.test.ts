import { describe, expect, it } from "vitest";
import { readJsonSchemaRules } from "../../src/forms/json-schema-rules.js";
import { mergeRules } from "../../src/forms/merge-rules.js";
import { readFieldRules } from "../../src/forms/runtime-rules.js";
import type { FieldDef } from "../../src/model/index.js";
import { makeField } from "../factories.js";

const GENERATED_MIN = 1;
const CONFIG_MAX = 100;
const SERVER_MAX = 80;
const REFUNDABLE = 25.5;
const STATUSES = ["draft", "active", "archived"];
const ORDERED_STATUSES = ["active", "archived"];

const TITLE = makeField({
  name: "title",
  constraints: { minLength: GENERATED_MIN, maxLength: CONFIG_MAX },
});
const STATUS = makeField({ name: "status", type: "enum", enumValues: STATUSES });
const AMOUNT = makeField({ name: "amount", type: "number" });
const REASON = makeField({ name: "reason", required: true });
const SKU = makeField({ name: "sku", readOnly: true });
const FIELDS = [TITLE, STATUS, AMOUNT, REASON, SKU];

function fieldNamed(fields: readonly FieldDef[], name: string): FieldDef | undefined {
  return fields.find((field) => field.name === name);
}

describe("readFieldRules", () => {
  it("should_keep_valid_keys_when_fields_payload_mixes_valid_and_invalid", () => {
    const rules = readFieldRules({
      title: { required: true, maxLength: SERVER_MAX, nullable: "yes" },
      status: "active",
    });

    expect(rules).toEqual({
      fields: { title: { required: true } },
      dropped: ["rules.title.maxLength", "rules.title.nullable", "rules.status"],
    });
  });
});

describe("readJsonSchemaRules", () => {
  it("should_read_maximum_and_required_when_payload_is_json_schema", () => {
    const rules = readJsonSchemaRules({
      type: "object",
      required: ["amount", "reason"],
      properties: {
        amount: { type: "number", exclusiveMinimum: 0, maximum: REFUNDABLE },
        reason: { type: "string", minLength: 3, maxLength: 500 },
      },
    });

    expect(rules).toEqual({
      fields: {
        amount: { required: true, constraints: { exclusiveMinimum: 0, maximum: REFUNDABLE } },
        reason: { required: true, constraints: { minLength: 3, maxLength: 500 } },
      },
      dropped: [],
    });
  });

  it("should_accept_nullable_type_array_when_payload_is_json_schema", () => {
    const rules = readJsonSchemaRules({
      properties: {
        amount: { type: ["number", "null"] },
        reason: { type: "string", nullable: true },
        title: { type: ["string"] },
      },
    });

    expect(rules.fields).toEqual({
      amount: { nullable: true },
      reason: { nullable: true },
      title: { nullable: false },
    });
  });

  it("should_read_enum_const_and_read_only_when_property_declares_them", () => {
    const rules = readJsonSchemaRules({
      properties: {
        status: { enum: ["active", "archived", null] },
        title: { const: "Lamp" },
        sku: { readOnly: false },
      },
    });

    expect(rules.fields).toEqual({
      status: { enumValues: ORDERED_STATUSES, nullable: true },
      title: { enumValues: ["Lamp"] },
      sku: { readOnly: false },
    });
  });

  it("should_keep_config_required_when_json_schema_has_no_required", () => {
    const withoutList = readJsonSchemaRules({ properties: { reason: { maxLength: 9 } } });
    const withList = readJsonSchemaRules({
      required: ["amount"],
      properties: { amount: {}, reason: { maxLength: 9 } },
    });

    expect(withoutList.fields).toEqual({ reason: { constraints: { maxLength: 9 } } });
    expect(withList.fields).toEqual({
      amount: { required: true },
      reason: { required: false, constraints: { maxLength: 9 } },
    });
  });

  it("should_mark_nullable_when_enum_allows_null_and_type_excludes_it", () => {
    const rules = readJsonSchemaRules({
      properties: {
        status: { type: ["string"], enum: ["active", null] },
        title: { type: "string", nullable: false, const: null },
      },
    });

    expect(rules.fields).toEqual({
      status: { enumValues: ["active"], nullable: true },
      title: { nullable: true },
    });
  });

  it("should_drop_and_list_keyword_when_its_value_is_malformed", () => {
    const rules = readJsonSchemaRules({
      properties: {
        title: { maxLength: "x", minLength: 2, pattern: 5 },
        sku: { readOnly: "no", enum: "a", type: 3 },
        reason: { nullable: "yes", uniqueItems: 1, exclusiveMaximum: "9" },
      },
    });

    expect(rules).toEqual({
      fields: { title: { constraints: { minLength: 2 } }, sku: {}, reason: {} },
      dropped: [
        "rules.title.maxLength",
        "rules.title.pattern",
        "rules.sku.readOnly",
        "rules.sku.enum",
        "rules.sku.type",
        "rules.reason.nullable",
        "rules.reason.uniqueItems",
        "rules.reason.exclusiveMaximum",
      ],
    });
  });

  it("should_drop_and_list_number_keyword_when_its_value_is_not_finite", () => {
    const rules = readJsonSchemaRules({
      properties: {
        amount: { minimum: Number.NaN, maximum: Number.POSITIVE_INFINITY, multipleOf: 2 },
        title: { maxLength: Number.NEGATIVE_INFINITY, exclusiveMinimum: Number.NaN },
      },
    });

    expect(rules).toEqual({
      fields: { amount: { constraints: { multipleOf: 2 } }, title: {} },
      dropped: [
        "rules.amount.minimum",
        "rules.amount.maximum",
        "rules.title.maxLength",
        "rules.title.exclusiveMinimum",
      ],
    });
  });

  it("should_drop_ref_keyword_when_payload_uses_it", () => {
    const rules = readJsonSchemaRules({
      additionalProperties: false,
      properties: {
        amount: { $ref: "#/components/schemas/Money", description: "Amount", maximum: 9 },
        reason: { allOf: [{ minLength: 3 }] },
        title: true,
      },
    });

    expect(rules).toEqual({
      fields: {
        amount: { constraints: { maximum: 9 } },
        reason: {},
      },
      dropped: [
        "rules.additionalProperties",
        "rules.amount.$ref",
        "rules.reason.allOf",
        "rules.title",
      ],
    });
  });
});

describe("mergeRules", () => {
  it("should_merge_constraints_per_key_when_both_declare_bounds", () => {
    const merged = mergeRules(FIELDS, {
      fields: { title: { constraints: { maxLength: SERVER_MAX } } },
      dropped: [],
    });

    expect(fieldNamed(merged.fields, "title")?.constraints).toEqual({
      minLength: GENERATED_MIN,
      maxLength: SERVER_MAX,
    });
  });

  it("should_restrict_enum_when_server_sends_enum_values", () => {
    const merged = mergeRules(FIELDS, {
      fields: { status: { enumValues: ORDERED_STATUSES } },
      dropped: [],
    });

    expect(fieldNamed(merged.fields, "status")).toEqual({
      ...STATUS,
      enumValues: ORDERED_STATUSES,
    });
  });

  it("should_drop_and_list_unknown_field_when_payload_names_it", () => {
    const merged = mergeRules(FIELDS, {
      fields: { ghost: { required: true }, reason: { required: false } },
      dropped: ["rules.title.$ref"],
    });

    expect(merged.fields.map((field) => field.name)).toEqual(FIELDS.map((field) => field.name));
    expect(fieldNamed(merged.fields, "reason")?.required).toBe(false);
    expect(merged.dropped).toEqual(["rules.title.$ref", "rules.ghost"]);
  });

  it("should_drop_rule_when_it_references_unknown_field", () => {
    const known = { field: "status", op: "eq", value: "active" } as const;
    const unknown = { any: [known, { not: { field: "ghost", op: "empty" } }] } as const;

    const merged = mergeRules(FIELDS, {
      fields: { title: { visibleWhen: known, requiredWhen: unknown } },
      dropped: [],
    });

    expect(fieldNamed(merged.fields, "title")).toEqual({ ...TITLE, visibleWhen: known });
    expect(merged.dropped).toEqual(["rules.title.requiredWhen"]);
  });

  it("should_leave_input_fields_unchanged_when_merging", () => {
    const before = structuredClone(FIELDS);

    mergeRules(FIELDS, {
      fields: { title: { constraints: { maxLength: SERVER_MAX } }, sku: { readOnly: false } },
      dropped: [],
    });

    expect(FIELDS).toEqual(before);
  });
});
