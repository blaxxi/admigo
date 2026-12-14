import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { FieldDef } from "../../src/model/index.js";
import type { FormMode } from "../../src/forms/types.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

interface CapturedIssue {
  readonly code: string;
  readonly field: string;
  readonly params: Readonly<Record<string, string | number>>;
}

const FIELD = "title";
const TRIGGER = "kind";
const TRIGGER_VALUE = "special";
const FORMATTED = "formatted";
const MIN_LENGTH = 3;
const MAX_LENGTH = 2;
const SHORT_VALUE = "ab";
const LONG_VALUE = "abc";
const PATTERN = "^a+$";
const NON_MATCHING_VALUE = "b";
const BOUND = 0;
const MAXIMUM = 10;
const ABOVE_MAXIMUM = 11;
const STEP = 5;
const OFF_STEP = 7;
const MIN_ITEMS = 2;
const ENUM_VALUES = ["draft", "published"];
const UNKNOWN_ENUM_VALUE = "archived";
const DUPLICATE_ITEMS = ["a", "a"];
const GARBAGE = "not-an-email";
const NUMBER_VALUE = 42;
const FRACTION = 1.5;
const SLASH_PATTERN = "^a/b$";
const SLASHLESS_VALUE = "ab";
const INVALID_RELATION = true;
const NUMERIC_ENUM_VALUES = [1, 2, 3];
const HUGE = 1e300;
const NOT_AN_OBJECT = "values";
const REQUIRED_ISSUE = { code: "required", field: FIELD, params: {} };
const DEFAULT_MIN_LENGTH_MESSAGE = "Too small: expected string to have >=3 characters";

function formFor(field: Partial<FieldDef>, issues?: CapturedIssue[], mode: FormMode = "create") {
  const resource = makeResource({
    fields: [makeField({ name: TRIGGER }), makeField({ name: FIELD, ...field })],
  });
  const config = resolveConfig(makeGenerated({ resources: [resource] }), defineConfig({}));
  const formatIssue = (issue: CapturedIssue) => {
    issues?.push(issue);
    return FORMATTED;
  };
  const admin = createAdmin(config, {
    adapter: fakeAdapter().adapter,
    ...(issues !== undefined && { formatIssue }),
  });
  return admin.resource(resource.name).form(mode);
}

async function issuesFor(
  field: Partial<FieldDef>,
  value: unknown,
  mode: FormMode = "create",
): Promise<CapturedIssue[]> {
  const issues: CapturedIssue[] = [];
  const values = value === undefined ? {} : { [FIELD]: value };

  const result = await formFor(field, issues, mode).schema["~standard"].validate(values);

  expect(result.issues?.every((issue) => issue.message === FORMATTED)).toBe(true);
  return issues;
}

describe("form issue formatting", () => {
  it("should_pass_minLength_code_and_limit_when_string_is_short", async () => {
    const issues = await issuesFor({ constraints: { minLength: MIN_LENGTH } }, SHORT_VALUE);

    expect(issues).toEqual([{ code: "minLength", field: FIELD, params: { limit: MIN_LENGTH } }]);
  });

  it("should_pass_required_code_when_value_is_missing", async () => {
    const issues = await issuesFor({ required: true }, undefined);

    expect(issues).toEqual([{ code: "required", field: FIELD, params: {} }]);
  });

  it("should_pass_required_code_when_required_value_is_null", async () => {
    const issues = await issuesFor({ required: true }, null);

    expect(issues).toEqual([REQUIRED_ISSUE]);
  });

  it.each<[string, Partial<FieldDef>]>([
    ["string", { constraints: { minLength: MIN_LENGTH } }],
    ["email", { type: "email" }],
    ["enum", { type: "enum", enumValues: ENUM_VALUES }],
    ["relation", { type: "relation" }],
  ])("should_pass_required_code_when_required_%s_is_empty", async (_label, field) => {
    const created = await issuesFor({ required: true, ...field }, "");
    const updated = await issuesFor({ required: true, ...field }, "", "update");

    expect(created).toEqual([REQUIRED_ISSUE]);
    expect(updated).toEqual([REQUIRED_ISSUE]);
  });

  it("should_keep_required_message_when_required_string_is_empty_without_formatter", async () => {
    const form = formFor({ required: true });

    const result = await form.schema["~standard"].validate({ [FIELD]: "" });

    expect(result.issues?.map((issue) => issue.message)).toEqual(["Required"]);
  });

  it("should_accept_empty_string_as_absent_when_field_is_optional", async () => {
    const optional = await formFor({}, []).schema["~standard"].validate({ [FIELD]: "" });
    const nullable = await formFor({ required: true, nullable: true }, []).schema[
      "~standard"
    ].validate({ [FIELD]: "" });

    expect(optional).toEqual({ value: { [FIELD]: undefined } });
    expect(nullable).toEqual({ value: { [FIELD]: "" } });
  });

  it.each<[string, Partial<FieldDef>, unknown]>([
    ["missing_string_enum", { enumValues: ENUM_VALUES }, undefined],
    ["null_string_enum", { enumValues: ENUM_VALUES }, null],
    ["missing_numeric_enum", { enumValues: NUMERIC_ENUM_VALUES }, undefined],
    ["null_numeric_enum", { enumValues: NUMERIC_ENUM_VALUES }, null],
  ])("should_pass_required_code_when_value_is_%s", async (_label, field, value) => {
    const issues = await issuesFor({ type: "enum", required: true, ...field }, value);

    expect(issues).toEqual([REQUIRED_ISSUE]);
  });

  it.each([HUGE, -HUGE])(
    "should_pass_type_code_when_integer_exceeds_safe_range_with_%d",
    async (value) => {
      const issues = await issuesFor({ type: "integer" }, value);

      expect(issues).toEqual([{ code: "type", field: FIELD, params: { expected: "integer" } }]);
    },
  );

  it("should_pass_type_object_when_form_input_is_not_an_object", async () => {
    const issues: CapturedIssue[] = [];

    const result = await formFor({}, issues).schema["~standard"].validate(NOT_AN_OBJECT);

    expect(result.issues?.map((issue) => issue.message)).toEqual([FORMATTED]);
    expect(issues).toEqual([{ code: "type", field: "", params: { expected: "object" } }]);
  });

  it("should_pass_exclusiveMinimum_when_bound_is_exclusive", async () => {
    const field = { type: "number", constraints: { exclusiveMinimum: BOUND } } as const;

    const issues = await issuesFor(field, BOUND);

    expect(issues).toEqual([{ code: "exclusiveMinimum", field: FIELD, params: { limit: BOUND } }]);
  });

  it.each<[string, Partial<FieldDef>, unknown, CapturedIssue["params"]]>([
    ["maxLength", { constraints: { maxLength: MAX_LENGTH } }, LONG_VALUE, { limit: MAX_LENGTH }],
    ["pattern", { constraints: { pattern: PATTERN } }, NON_MATCHING_VALUE, { pattern: PATTERN }],
    [
      "maximum",
      { type: "integer", constraints: { maximum: MAXIMUM } },
      ABOVE_MAXIMUM,
      {
        limit: MAXIMUM,
      },
    ],
    [
      "exclusiveMaximum",
      { type: "number", constraints: { exclusiveMaximum: BOUND } },
      BOUND,
      {
        limit: BOUND,
      },
    ],
    [
      "multipleOf",
      { type: "number", constraints: { multipleOf: STEP } },
      OFF_STEP,
      {
        divisor: STEP,
      },
    ],
    [
      "minItems",
      { type: "list", items: makeField({ type: "string" }), constraints: { minItems: MIN_ITEMS } },
      [LONG_VALUE],
      { limit: MIN_ITEMS },
    ],
    [
      "uniqueItems",
      { type: "list", items: makeField({ type: "string" }), constraints: { uniqueItems: true } },
      DUPLICATE_ITEMS,
      {},
    ],
    [
      "enum",
      { type: "enum", enumValues: ENUM_VALUES },
      UNKNOWN_ENUM_VALUE,
      {
        values: ENUM_VALUES.join(", "),
      },
    ],
    ["format", { type: "email" }, GARBAGE, { format: "email" }],
    ["type", {}, NUMBER_VALUE, { expected: "string" }],
    ["type", { type: "integer" }, FRACTION, { expected: "integer" }],
    ["type", { type: "relation" }, INVALID_RELATION, { expected: "relation" }],
    ["type", { type: "file" }, NUMBER_VALUE, { expected: "file" }],
    [
      "pattern",
      { constraints: { pattern: SLASH_PATTERN } },
      SLASHLESS_VALUE,
      {
        pattern: SLASH_PATTERN,
      },
    ],
  ])("should_pass_%s_code_when_constraint_fails", async (code, field, value, params) => {
    const issues = await issuesFor(field, value);

    expect(issues).toEqual([{ code, field: FIELD, params }]);
  });

  it("should_name_the_item_when_legacy_json_array_items_are_invalid", async () => {
    const issues = await issuesFor({ type: "list", items: makeField({ type: "integer" }) }, [
      LONG_VALUE,
    ]);

    expect(issues).toEqual([{ code: "type", field: "title.0", params: { expected: "integer" } }]);
  });

  it("should_pass_required_code_when_required_when_rule_holds", async () => {
    const issues: CapturedIssue[] = [];
    const field = { requiredWhen: { field: TRIGGER, op: "eq", value: TRIGGER_VALUE } } as const;

    const result = await formFor(field, issues).schema["~standard"].validate({
      [TRIGGER]: TRIGGER_VALUE,
    });

    expect(result.issues?.map((issue) => issue.message)).toEqual([FORMATTED]);
    expect(issues).toEqual([{ code: "required", field: FIELD, params: {} }]);
  });

  it("should_name_field_when_field_schema_reports_issue", async () => {
    const issues: CapturedIssue[] = [];
    const form = formFor({ constraints: { minLength: MIN_LENGTH } }, issues);

    const result = await form.fieldSchemas[FIELD]?.["~standard"].validate(SHORT_VALUE);

    expect(result?.issues?.map((issue) => issue.message)).toEqual([FORMATTED]);
    expect(issues).toEqual([{ code: "minLength", field: FIELD, params: { limit: MIN_LENGTH } }]);
  });

  it("should_keep_default_messages_when_no_formatter", async () => {
    const form = formFor({ constraints: { minLength: MIN_LENGTH } });

    const result = await form.schema["~standard"].validate({ [FIELD]: SHORT_VALUE });

    expect(result.issues?.map((issue) => issue.message)).toEqual([DEFAULT_MIN_LENGTH_MESSAGE]);
  });

  it("should_leave_global_zod_config_untouched_when_formatting", async () => {
    const form = formFor({ constraints: { minLength: MIN_LENGTH } }, []);
    await form.schema["~standard"].validate({ [FIELD]: SHORT_VALUE });

    const bare = z.string().min(MIN_LENGTH).safeParse(SHORT_VALUE);

    expect(bare.error?.issues[0]?.message).toBe(DEFAULT_MIN_LENGTH_MESSAGE);
  });
});
