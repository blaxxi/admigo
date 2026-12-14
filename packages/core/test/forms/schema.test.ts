import { describe, expect, it } from "vitest";
import { buildFormSchema, formDefaults, formFieldSchemas } from "../../src/forms/schema.js";
import type { FieldDef } from "../../src/model/index.js";
import { makeField, makeResource } from "../factories.js";
import { introspectedOrderField } from "../order-field.js";

const FIELD = "value";
const MIN_LENGTH = 3;
const MAX_LENGTH = 3;
const MIN_ITEMS = 1;
const JSON_OBJECT_PAYLOAD = { nested: true };
const JSON_MIXED_PAYLOAD = [1, "x", null];
const OTHER_DOMAIN_EMAIL = "a@c.co";
const OTHER_ORG_URL = "https://example.org/x";
const SHORT_VALUE = "ab";
const LONG_ENOUGH_VALUE = "abc";
const MIN_BOUND = 5;
const VALID_DATE = "2026-11-08";
const VALID_DATETIME = "2026-11-08T10:00:00+01:00";
const GARBAGE = "not-a-date";
const ENUM_VALUES = ["draft", "published"];
const UNKNOWN_ENUM_VALUE = "archived";
const NUMERIC_ENUM_VALUES = [1, 2, 3];
const UNLISTED_NUMBER = 4;
const MIXED_ENUM_VALUES = [1, "high"];
const NUMERIC_ID = 42;
const STRING_ID = "abc-42";
const DEFAULT_TITLE = "Untitled";
const MAX_ITEMS = 2;
const INTEGER_VALUE = 2;
const TOO_LONG_VALUE = "abcd";
const PATTERN = "^a+$";
const MATCHING_VALUE = "aaa";
const NON_MATCHING_VALUE = "b";
const INVALID_PATTERN = "(";
const UNICODE_LETTERS_PATTERN = "^\\p{L}+$";
const UNICODE_NAME = "Anna";
const DIGITS_VALUE = "123";
const LEGACY_ONLY_PATTERN = "^\\_[a-z]+$";
const LEGACY_MATCH = "_abc";
const ANY_VALUE = "anything";
const VALID_EMAIL = "a@b.co";
const VALID_URL = "https://example.com";
const LONG_EMAIL = "abcdef@b.co";
const LONG_URL = "https://example.com/long";
const MAX_BOUND = 10;
const STEP = 5;
const BELOW_MIN = 4;
const ABOVE_MAX = 11;
const OFF_STEP = 7;
const NON_INTEGER = 1.5;
const FILE_URL = "https://cdn/x.png";
const OTHER_FILE_REF = "y";
const CHANGED_TITLE = "changed";
const THREE_ITEMS = [1, 2, 3];
const TWO_ITEMS = [1, 2];
const DUPLICATE_ITEMS = ["a", "a"];
const DISTINCT_ITEMS = ["a", "b"];
const EMAIL_MAX_LENGTH = 8;
const URL_MAX_LENGTH = 20;
const EMAIL_PATTERN = "@b\\.co$";
const URL_PATTERN = "^https://example\\.org";
const blob = () => new Blob(["x"]);

function schemaFor(field: Partial<FieldDef>, mode: "create" | "update" = "create") {
  return buildFormSchema(makeResource({ fields: [makeField({ name: FIELD, ...field })] }), mode);
}

function accepts(field: Partial<FieldDef>, value: unknown, mode: "create" | "update" = "create") {
  return schemaFor(field, mode).safeParse({ [FIELD]: value }).success;
}

describe("buildFormSchema", () => {
  it("should_reject_short_string_when_min_length_set", () => {
    const field: Partial<FieldDef> = { constraints: { minLength: MIN_LENGTH } };

    expect(accepts(field, SHORT_VALUE)).toBe(false);
    expect(accepts(field, LONG_ENOUGH_VALUE)).toBe(true);
  });

  it("should_reject_long_string_when_max_length_set", () => {
    const field: Partial<FieldDef> = { constraints: { maxLength: MAX_LENGTH } };

    expect(accepts(field, TOO_LONG_VALUE)).toBe(false);
    expect(accepts(field, LONG_ENOUGH_VALUE)).toBe(true);
  });

  it("should_enforce_pattern_when_pattern_valid", () => {
    const field: Partial<FieldDef> = { constraints: { pattern: PATTERN } };

    expect(accepts(field, MATCHING_VALUE)).toBe(true);
    expect(accepts(field, NON_MATCHING_VALUE)).toBe(false);
  });

  it("should_match_unicode_property_escape_when_pattern_needs_unicode_flag", () => {
    const field: Partial<FieldDef> = { constraints: { pattern: UNICODE_LETTERS_PATTERN } };

    expect(accepts(field, UNICODE_NAME)).toBe(true);
    expect(accepts(field, DIGITS_VALUE)).toBe(false);
  });

  it("should_compile_without_unicode_flag_when_pattern_is_legacy_only", () => {
    const field: Partial<FieldDef> = { constraints: { pattern: LEGACY_ONLY_PATTERN } };

    expect(accepts(field, LEGACY_MATCH)).toBe(true);
    expect(accepts(field, MATCHING_VALUE)).toBe(false);
  });

  it("should_skip_pattern_when_pattern_is_invalid_regexp", () => {
    const field: Partial<FieldDef> = { constraints: { pattern: INVALID_PATTERN } };

    expect(() => schemaFor(field)).not.toThrow();
    expect(accepts(field, ANY_VALUE)).toBe(true);
  });

  it("should_validate_format_when_type_email_or_url", () => {
    expect(accepts({ type: "email" }, VALID_EMAIL)).toBe(true);
    expect(accepts({ type: "email" }, GARBAGE)).toBe(false);
    expect(accepts({ type: "url" }, VALID_URL)).toBe(true);
    expect(accepts({ type: "url" }, GARBAGE)).toBe(false);
  });

  it("should_apply_max_length_when_type_email", () => {
    const field: Partial<FieldDef> = {
      type: "email",
      constraints: { maxLength: EMAIL_MAX_LENGTH },
    };

    expect(accepts(field, VALID_EMAIL)).toBe(true);
    expect(accepts(field, LONG_EMAIL)).toBe(false);
  });

  it("should_apply_pattern_when_type_email", () => {
    const field: Partial<FieldDef> = {
      type: "email",
      constraints: { maxLength: EMAIL_MAX_LENGTH, pattern: EMAIL_PATTERN },
    };

    expect(accepts(field, VALID_EMAIL)).toBe(true);
    expect(accepts(field, OTHER_DOMAIN_EMAIL)).toBe(false);
  });

  it("should_skip_pattern_when_type_email_and_pattern_is_invalid_regexp", () => {
    const field: Partial<FieldDef> = {
      type: "email",
      constraints: { pattern: INVALID_PATTERN },
    };

    expect(() => schemaFor(field)).not.toThrow();
    expect(accepts(field, VALID_EMAIL)).toBe(true);
  });

  it("should_apply_max_length_when_type_url", () => {
    const field: Partial<FieldDef> = {
      type: "url",
      constraints: { maxLength: URL_MAX_LENGTH },
    };

    expect(accepts(field, VALID_URL)).toBe(true);
    expect(accepts(field, LONG_URL)).toBe(false);
  });

  it("should_apply_pattern_when_type_url", () => {
    const field: Partial<FieldDef> = {
      type: "url",
      constraints: { pattern: URL_PATTERN },
    };

    expect(accepts(field, VALID_URL)).toBe(false);
    expect(accepts(field, OTHER_ORG_URL)).toBe(true);
  });

  it("should_apply_min_length_when_type_url", () => {
    const field: Partial<FieldDef> = {
      type: "url",
      constraints: { minLength: LONG_URL.length },
    };

    expect(accepts(field, VALID_URL)).toBe(false);
    expect(accepts(field, LONG_URL)).toBe(true);
  });

  it("should_apply_min_length_when_type_email", () => {
    const field: Partial<FieldDef> = {
      type: "email",
      constraints: { minLength: LONG_EMAIL.length },
    };

    expect(accepts(field, VALID_EMAIL)).toBe(false);
    expect(accepts(field, LONG_EMAIL)).toBe(true);
  });

  it("should_reject_non_integer_when_type_integer", () => {
    expect(accepts({ type: "integer" }, NON_INTEGER)).toBe(false);
    expect(accepts({ type: "integer" }, INTEGER_VALUE)).toBe(true);
  });

  it("should_reject_value_when_equal_to_exclusive_minimum", () => {
    const field: Partial<FieldDef> = {
      type: "number",
      constraints: { exclusiveMinimum: MIN_BOUND },
    };

    expect(accepts(field, MIN_BOUND)).toBe(false);
    expect(accepts(field, MIN_BOUND + 1)).toBe(true);
  });

  it("should_enforce_inclusive_bounds_and_multiple_of_when_number", () => {
    const field: Partial<FieldDef> = {
      type: "money",
      constraints: { minimum: MIN_BOUND, maximum: MAX_BOUND, multipleOf: STEP },
    };

    expect(accepts(field, MIN_BOUND)).toBe(true);
    expect(accepts(field, BELOW_MIN)).toBe(false);
    expect(accepts(field, ABOVE_MAX)).toBe(false);
    expect(accepts(field, OFF_STEP)).toBe(false);
  });

  it("should_reject_value_when_equal_to_exclusive_maximum", () => {
    const field: Partial<FieldDef> = {
      type: "number",
      constraints: { exclusiveMaximum: MIN_BOUND },
    };

    expect(accepts(field, MIN_BOUND)).toBe(false);
    expect(accepts(field, MIN_BOUND - 1)).toBe(true);
  });

  it("should_accept_true_and_reject_string_when_type_boolean", () => {
    expect(accepts({ type: "boolean" }, true)).toBe(true);
    expect(accepts({ type: "boolean" }, String(true))).toBe(false);
  });

  it("should_accept_iso_date_and_reject_garbage_when_type_date", () => {
    expect(accepts({ type: "date" }, VALID_DATE)).toBe(true);
    expect(accepts({ type: "date" }, GARBAGE)).toBe(false);
  });

  it("should_accept_offset_datetime_and_reject_garbage_when_type_datetime", () => {
    expect(accepts({ type: "datetime" }, VALID_DATETIME)).toBe(true);
    expect(accepts({ type: "datetime" }, GARBAGE)).toBe(false);
  });

  it("should_reject_unknown_value_when_type_enum", () => {
    const field: Partial<FieldDef> = { type: "enum", enumValues: ENUM_VALUES };

    expect(accepts(field, ENUM_VALUES[0])).toBe(true);
    expect(accepts(field, UNKNOWN_ENUM_VALUE)).toBe(false);
  });

  it("should_accept_only_listed_numbers_when_enum_values_are_numeric", () => {
    const field: Partial<FieldDef> = { type: "enum", enumValues: NUMERIC_ENUM_VALUES };

    expect(accepts(field, NUMERIC_ENUM_VALUES[0])).toBe(true);
    expect(accepts(field, String(NUMERIC_ENUM_VALUES[0]))).toBe(false);
    expect(accepts(field, UNLISTED_NUMBER)).toBe(false);
  });

  it("should_accept_listed_values_when_enum_values_are_mixed", () => {
    const field: Partial<FieldDef> = { type: "enum", enumValues: MIXED_ENUM_VALUES };

    expect(accepts(field, MIXED_ENUM_VALUES[0])).toBe(true);
    expect(accepts(field, MIXED_ENUM_VALUES[1])).toBe(true);
    expect(accepts(field, UNKNOWN_ENUM_VALUE)).toBe(false);
  });

  it("should_accept_boolean_when_introspected_enum_is_all_boolean", () => {
    const flag = introspectedOrderField("flag", { enum: [true, false] });
    const schema = buildFormSchema(makeResource({ fields: [flag] }), "create");

    expect(schema.safeParse({ flag: true }).success).toBe(true);
    expect(schema.safeParse({ flag: "x" }).success).toBe(false);
  });

  it("should_accept_boolean_literal_when_enum_is_mixed", () => {
    const field: Partial<FieldDef> = { type: "enum", enumValues: ["auto", true] };

    expect(accepts(field, true)).toBe(true);
    expect(accepts(field, false)).toBe(false);
  });

  it("should_accept_numeric_and_string_ids_when_relation", () => {
    const field: Partial<FieldDef> = {
      type: "relation",
      relation: { resource: "users", kind: "belongsTo" },
    };

    expect(accepts(field, NUMERIC_ID)).toBe(true);
    expect(accepts(field, STRING_ID)).toBe(true);
    expect(accepts({ ...field, required: true }, "")).toBe(false);
  });

  it("should_read_a_blank_optional_value_as_absent_when_not_nullable", () => {
    const schema = schemaFor({ type: "string", constraints: { pattern: "^[A-Z]{2}$" } }, "create");

    expect(schema.safeParse({ [FIELD]: "" }).data).toEqual({});
    expect(schema.safeParse({ [FIELD]: null }).data).toEqual({});
  });

  it("should_accept_a_blank_optional_value_with_a_pattern_when_nullable", () => {
    const schema = schemaFor(
      { type: "string", nullable: true, constraints: { pattern: "^[A-Z]{2}$" } },
      "update",
    );

    expect(schema.safeParse({ [FIELD]: "" }).data).toEqual({ [FIELD]: "" });
    expect(schema.safeParse({ [FIELD]: "x" }).error?.issues[0]?.path).toEqual([FIELD]);
  });

  it("should_accept_id_list_when_relation_has_many", () => {
    const field: Partial<FieldDef> = {
      type: "list",
      items: makeField({ type: "relation", relation: { resource: "tags", kind: "belongsTo" } }),
    };

    expect(accepts(field, [NUMERIC_ID, STRING_ID])).toBe(true);
    expect(accepts(field, NUMERIC_ID)).toBe(false);
  });

  it("should_validate_array_items_when_json_has_item_type", () => {
    const field: Partial<FieldDef> = {
      type: "list",
      items: makeField({ type: "integer" }),
      constraints: { maxItems: MAX_ITEMS, minItems: MIN_ITEMS },
    };

    expect(accepts(field, TWO_ITEMS)).toBe(true);
    expect(accepts(field, [NON_INTEGER])).toBe(false);
    expect(accepts(field, THREE_ITEMS)).toBe(false);
    expect(accepts(field, [])).toBe(false);
  });

  it("should_reject_duplicates_when_unique_items", () => {
    const field: Partial<FieldDef> = {
      type: "list",
      items: makeField({ type: "string" }),
      constraints: { uniqueItems: true },
    };

    expect(accepts(field, DISTINCT_ITEMS)).toBe(true);
    expect(accepts(field, DUPLICATE_ITEMS)).toBe(false);
  });

  it("should_accept_anything_when_json_without_item_type", () => {
    expect(accepts({ type: "json" }, JSON_OBJECT_PAYLOAD)).toBe(true);
    expect(accepts({ type: "json" }, JSON_MIXED_PAYLOAD)).toBe(true);
  });

  it("should_accept_blob_when_type_file", () => {
    expect(accepts({ type: "file" }, blob())).toBe(true);
    expect(accepts({ type: "file" }, FILE_URL)).toBe(true);
    expect(accepts({ type: "image" }, NUMERIC_ID)).toBe(false);
  });

  it("should_accept_blob_list_when_file_item_type", () => {
    const field: Partial<FieldDef> = { type: "list", items: makeField({ type: "file" }) };

    expect(accepts(field, [blob(), OTHER_FILE_REF])).toBe(true);
    expect(accepts(field, blob())).toBe(false);
  });

  it.each(["file", "image"] as const)(
    "should_accept_list_when_type_%s_has_file_item_type",
    (type) => {
      const field: Partial<FieldDef> = { type: "list", items: makeField({ type }) };

      expect(accepts(field, [blob(), FILE_URL])).toBe(true);
      expect(accepts(field, blob())).toBe(false);
      expect(accepts(field, [NUMERIC_ID])).toBe(false);
    },
  );

  it("should_accept_null_when_nullable", () => {
    expect(accepts({ nullable: true }, null)).toBe(true);
    expect(accepts({ nullable: false, required: true }, null)).toBe(false);
  });

  it("should_require_field_when_create_and_required", () => {
    const schema = schemaFor({ required: true });

    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ [FIELD]: LONG_ENOUGH_VALUE }).success).toBe(true);
  });

  it("should_allow_omission_when_optional_field", () => {
    expect(schemaFor({ required: false }).safeParse({}).success).toBe(true);
  });

  it("should_allow_omission_when_required_field_has_default", () => {
    const schema = schemaFor({ required: true, default: DEFAULT_TITLE });

    expect(schema.safeParse({}).success).toBe(true);
  });

  it("should_require_a_field_on_create_when_its_default_covers_only_updates", () => {
    const schema = schemaFor({ required: true, default: DEFAULT_TITLE, defaultIn: ["update"] });

    expect(schema.safeParse({}).success).toBe(false);
  });

  it("should_make_all_fields_optional_when_update", () => {
    const schema = schemaFor({ required: true }, "update");

    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ [FIELD]: NUMERIC_ID }).success).toBe(false);
  });

  it("should_exclude_read_only_fields_when_create_or_update", () => {
    const resource = makeResource({
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true, required: true }),
        makeField({ name: FIELD }),
      ],
    });

    for (const mode of ["create", "update"] as const) {
      expect(Object.keys(formFieldSchemas(resource, mode))).toEqual([FIELD]);
    }
  });

  it("should_include_write_only_field_when_create", () => {
    const resource = makeResource({
      fields: [makeField({ name: FIELD, writeOnly: true, required: true })],
    });

    expect(Object.keys(formFieldSchemas(resource, "create"))).toEqual([FIELD]);
    expect(buildFormSchema(resource, "create").safeParse({}).success).toBe(false);
  });
});

describe("buildFormSchema rules", () => {
  const TRIGGER = "kind";
  const TRIGGER_VALUE = "special";
  const OTHER_VALUE = "plain";
  const holds = { field: TRIGGER, op: "eq", value: TRIGGER_VALUE } as const;
  const rulesResource = (field: Partial<FieldDef>) =>
    makeResource({
      fields: [makeField({ name: TRIGGER }), makeField({ name: FIELD, ...field })],
    });

  it("should_require_field_when_required_when_rule_holds", () => {
    const schema = buildFormSchema(rulesResource({ requiredWhen: holds }), "create");

    const missing = schema.safeParse({ [TRIGGER]: TRIGGER_VALUE });
    const empty = schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: "" });
    const filled = schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: ANY_VALUE });

    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.path).toEqual([FIELD]);
    expect(missing.error?.issues[0]?.message).toBe("Required");
    expect(empty.success).toBe(false);
    expect(filled.success).toBe(true);
  });

  it("should_not_require_field_when_required_when_rule_does_not_hold", () => {
    const schema = buildFormSchema(rulesResource({ requiredWhen: holds }), "create");

    expect(schema.safeParse({ [TRIGGER]: OTHER_VALUE }).success).toBe(true);
  });

  it("should_leave_untouched_field_alone_when_required_when_holds_in_update_mode", () => {
    const schema = buildFormSchema(rulesResource({ requiredWhen: holds }), "update");

    expect(schema.safeParse({ [TRIGGER]: TRIGGER_VALUE }).success).toBe(true);
  });

  it.each([
    ["null", null],
    ["an empty string", ""],
    ["an empty list", []],
  ])("should_require_field_when_required_when_holds_in_update_mode_and_value_is_%s", (_l, v) => {
    const field = { requiredWhen: holds, nullable: true, type: "json" } as const;
    const schema = buildFormSchema(rulesResource(field), "update");

    const result = schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: v });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Required");
  });

  it("should_require_null_field_when_required_when_holds_and_nullable", () => {
    const schema = buildFormSchema(
      rulesResource({ requiredWhen: holds, nullable: true }),
      "create",
    );

    expect(schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: null }).success).toBe(false);
  });

  it("should_still_validate_value_when_required_when_field_is_filled", () => {
    const field = { requiredWhen: holds, constraints: { minLength: MIN_LENGTH } };
    const schema = buildFormSchema(rulesResource(field), "create");

    expect(schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: SHORT_VALUE }).success).toBe(
      false,
    );
  });

  it("should_strip_hidden_field_when_visible_when_false", () => {
    const visibleWhen = { field: TRIGGER, op: "eq", value: TRIGGER_VALUE } as const;
    const schema = buildFormSchema(rulesResource({ visibleWhen }), "create");

    const hidden = schema.parse({ [TRIGGER]: OTHER_VALUE, [FIELD]: ANY_VALUE });
    const shown = schema.parse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: ANY_VALUE });

    expect(hidden).toEqual({ [TRIGGER]: OTHER_VALUE });
    expect(shown).toEqual({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: ANY_VALUE });
  });

  it("should_not_require_hidden_field_when_required_when_holds", () => {
    const field = { requiredWhen: { field: TRIGGER, op: "notEmpty" }, visibleWhen: holds } as const;
    const schema = buildFormSchema(rulesResource(field), "create");

    expect(schema.safeParse({ [TRIGGER]: OTHER_VALUE }).success).toBe(true);
  });

  it("should_allow_submit_when_required_field_is_hidden", () => {
    const visibleWhen = { field: TRIGGER, op: "eq", value: TRIGGER_VALUE } as const;
    const schema = buildFormSchema(rulesResource({ visibleWhen, required: true }), "create");

    expect(schema.safeParse({ [TRIGGER]: OTHER_VALUE }).success).toBe(true);
    expect(schema.safeParse({ [TRIGGER]: TRIGGER_VALUE }).success).toBe(false);
  });

  it("should_ignore_invalid_value_when_field_is_hidden", () => {
    const visibleWhen = { field: TRIGGER, op: "eq", value: TRIGGER_VALUE } as const;
    const field = { visibleWhen, constraints: { minLength: MIN_LENGTH } };
    const schema = buildFormSchema(rulesResource(field), "create");

    const result = schema.safeParse({ [TRIGGER]: OTHER_VALUE, [FIELD]: SHORT_VALUE });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ [TRIGGER]: OTHER_VALUE });
  });

  it("should_validate_field_when_visible_again", () => {
    const visibleWhen = { field: TRIGGER, op: "eq", value: TRIGGER_VALUE } as const;
    const field = { visibleWhen, constraints: { minLength: MIN_LENGTH } };
    const schema = buildFormSchema(rulesResource(field), "create");

    const result = schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: SHORT_VALUE });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([FIELD]);
  });

  it("should_report_all_errors_when_normal_field_invalid_and_required_when_unmet", () => {
    const resource = makeResource({
      fields: [
        makeField({ name: TRIGGER }),
        makeField({ name: FIELD, requiredWhen: holds }),
        makeField({ name: "other", constraints: { minLength: MIN_LENGTH } }),
      ],
    });
    const schema = buildFormSchema(resource, "create");

    const result = schema.safeParse({ [TRIGGER]: TRIGGER_VALUE, other: SHORT_VALUE });

    const paths = result.error?.issues.map((i) => i.path[0]).sort();
    expect(paths).toEqual(["other", FIELD]);
  });

  it("should_require_field_only_when_rule_holds_when_both_required_and_required_when_set", () => {
    const schema = buildFormSchema(
      rulesResource({ required: true, requiredWhen: holds }),
      "create",
    );

    expect(schema.safeParse({ [TRIGGER]: OTHER_VALUE }).success).toBe(true);
    expect(schema.safeParse({ [TRIGGER]: TRIGGER_VALUE }).success).toBe(false);
  });

  it("should_not_affect_schema_when_disabled_when_rule_holds", () => {
    const schema = buildFormSchema(
      rulesResource({ disabledWhen: holds, required: true }),
      "create",
    );

    expect(schema.safeParse({ [TRIGGER]: TRIGGER_VALUE }).success).toBe(false);
    expect(schema.parse({ [TRIGGER]: TRIGGER_VALUE, [FIELD]: ANY_VALUE })).toEqual({
      [TRIGGER]: TRIGGER_VALUE,
      [FIELD]: ANY_VALUE,
    });
  });
});

describe("formDefaults", () => {
  it("should_return_defaults_when_form_defaults_called", () => {
    const resource = makeResource({
      fields: [
        makeField({ name: "title", default: DEFAULT_TITLE }),
        makeField({ name: "note" }),
        makeField({ name: "id", readOnly: true, default: NUMERIC_ID }),
      ],
    });

    expect(formDefaults(resource)).toEqual({ title: DEFAULT_TITLE });
  });

  it("should_return_fresh_object_when_called_twice", () => {
    const resource = makeResource({
      fields: [makeField({ name: "title", default: DEFAULT_TITLE })],
    });

    const first = formDefaults(resource);
    first["title"] = CHANGED_TITLE;

    expect(formDefaults(resource)).toEqual({ title: DEFAULT_TITLE });
  });
});

describe("buildFormSchema structure", () => {
  const HAS_COMPANY = "hasCompany";
  const COMPANY = "company";
  const VAT = "vat";
  const BRANCH = "branch";
  const COMPANY_NAME = "Acme";
  const BRANCH_NAME = "Oslo";
  const PROTO_KEY = "__proto__";
  const PROTO_DEFAULT = { polluted: true };
  const companyResource = makeResource({
    fields: [
      makeField({ name: HAS_COMPANY, type: "boolean" }),
      makeField({ name: COMPANY, visibleWhen: { field: HAS_COMPANY, op: "eq", value: true } }),
      makeField({ name: VAT, requiredWhen: { field: COMPANY, op: "notEmpty" } }),
      makeField({ name: BRANCH, visibleWhen: { field: COMPANY, op: "notEmpty" } }),
    ],
  });

  it("should_fail_without_throwing_when_input_is_null", () => {
    const schema = buildFormSchema(companyResource, "create");

    expect(() => schema.safeParse(null)).not.toThrow();
    expect(schema.safeParse(null).success).toBe(false);
  });

  it("should_ignore_stale_hidden_value_when_evaluating_required_when", () => {
    const schema = buildFormSchema(companyResource, "create");

    const result = schema.safeParse({ [HAS_COMPANY]: false, [COMPANY]: COMPANY_NAME });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ [HAS_COMPANY]: false });
  });

  it("should_hide_field_when_its_trigger_field_is_hidden", () => {
    const schema = buildFormSchema(companyResource, "create");

    const result = schema.safeParse({
      [HAS_COMPANY]: false,
      [COMPANY]: COMPANY_NAME,
      [BRANCH]: BRANCH_NAME,
      [VAT]: ANY_VALUE,
    });

    expect(result.data).toEqual({ [HAS_COMPANY]: false, [VAT]: ANY_VALUE });
  });

  it("should_keep_visible_cascade_when_trigger_fields_are_visible", () => {
    const schema = buildFormSchema(companyResource, "create");
    const values = { [HAS_COMPANY]: true, [COMPANY]: COMPANY_NAME, [BRANCH]: BRANCH_NAME };

    const result = schema.safeParse(values);

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path)).toEqual([[VAT]]);
  });

  it("should_report_visible_field_issue_once_from_its_schema_when_invalid", () => {
    const visibleWhen = { field: HAS_COMPANY, op: "eq", value: true } as const;
    const resource = makeResource({
      fields: [
        makeField({ name: HAS_COMPANY, type: "boolean" }),
        makeField({ name: COMPANY, visibleWhen, constraints: { minLength: MIN_LENGTH } }),
      ],
    });

    const result = buildFormSchema(resource, "create").safeParse({
      [HAS_COMPANY]: true,
      [COMPANY]: SHORT_VALUE,
    });

    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]).toMatchObject({ code: "too_small", path: [COMPANY] });
  });

  it("should_expose_field_schemas_when_validating_single_field", () => {
    const schemas = formFieldSchemas(companyResource, "create");

    expect(Object.keys(schemas)).toEqual([HAS_COMPANY, COMPANY, VAT, BRANCH]);
    expect(schemas[HAS_COMPANY]?.safeParse(true).success).toBe(true);
    expect(schemas[HAS_COMPANY]?.safeParse(ANY_VALUE).success).toBe(false);
  });

  it("should_keep_own_key_and_prototype_when_field_is_named_proto", () => {
    const resource = makeResource({
      fields: [makeField({ name: PROTO_KEY, type: "json", default: PROTO_DEFAULT })],
    });

    const defaults = formDefaults(resource);
    const schemas = formFieldSchemas(resource, "create");

    expect(Object.getPrototypeOf(defaults)).toBe(Object.prototype);
    expect(Object.hasOwn(defaults, PROTO_KEY)).toBe(true);
    expect(Object.getPrototypeOf(schemas)).toBe(Object.prototype);
    expect(Object.hasOwn(schemas, PROTO_KEY)).toBe(true);
  });

  it("should_accept_blob_list_when_introspected_binary_array_is_image_list", () => {
    const photos = introspectedOrderField("photos", {
      type: "array",
      items: { type: "string", format: "binary" },
    });

    const schema = buildFormSchema(makeResource({ fields: [photos] }), "create");

    expect(photos.items?.type).toBe("image");
    expect(schema.safeParse({ photos: [new Blob(["x"])] }).success).toBe(true);
  });
});
