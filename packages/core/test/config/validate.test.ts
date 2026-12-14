import { describe, expect, it } from "vitest";
import type { Rule } from "../../src/model/index.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { makeCatalog, makeField, makeOperation, makeResource } from "../factories.js";

const RESOURCE = "products";
const FIELD = "status";
const KNOWN_FIELD = "title";
const UNKNOWN_FIELD = "nope";
const OTHER_RESOURCE = "categories";
const KNOWN_OPERATION = "listTags";
const UNKNOWN_OPERATION = "listGhosts";
const MAX_DEPTH = 10;
const INVALID_PATTERN = "(";
const PROTO_KEY = "__proto__";
const KNOWN_PARAM = "p";
const UNKNOWN_PARAM = "ghost";
const knownOperation = makeOperation({
  id: KNOWN_OPERATION,
  params: [
    { name: KNOWN_PARAM, in: "query", required: false, field: makeField({ name: KNOWN_PARAM }) },
  ],
});

function resourceWith(field: Parameters<typeof makeField>[0]) {
  return makeResource({
    name: RESOURCE,
    fields: [makeField({ name: KNOWN_FIELD }), makeField({ name: FIELD, ...field })],
  });
}

function nest(depth: number): Rule {
  let rule: Rule = { field: KNOWN_FIELD, op: "empty" };
  for (let i = 1; i < depth; i += 1) rule = { not: rule };
  return rule;
}

describe("validateConfig", () => {
  it("should_return_empty_when_config_is_clean", () => {
    const resources = [
      resourceWith({
        visibleWhen: { all: [{ field: KNOWN_FIELD, op: "notEmpty" }] },
        disabledWhen: { field: KNOWN_FIELD, op: "eq", value: "x" },
        requiredWhen: { field: KNOWN_FIELD, op: "in", value: ["a"] },
        options: { kind: "resource", resource: RESOURCE, labelField: KNOWN_FIELD },
      }),
    ];

    expect(validateConfig(makeCatalog(resources, []))).toEqual([]);
  });

  it("should_report_issue_when_rule_references_unknown_field", () => {
    const resources = [resourceWith({ visibleWhen: { field: UNKNOWN_FIELD, op: "empty" } })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: FIELD,
        path: `resources.${RESOURCE}.fields.${FIELD}.visibleWhen`,
        code: "rule.unknownField",
        message: expect.stringContaining(UNKNOWN_FIELD),
      },
    ]);
  });

  it("should_accept_a_rule_path_into_a_known_field", () => {
    const resources = [
      resourceWith({
        visibleWhen: {
          all: [
            { field: `${KNOWN_FIELD}.state`, op: "eq", value: "a" },
            { field: `${KNOWN_FIELD}[].kind`, op: "notEmpty" },
          ],
        },
      }),
    ];

    expect(validateConfig(makeCatalog(resources, []))).toEqual([]);
  });

  it("should_accept_count_and_per_item_rules_over_a_known_list", () => {
    const resources = [
      resourceWith({
        visibleWhen: {
          all: [
            { field: `#${KNOWN_FIELD}`, op: "gt", value: 1 },
            {
              field: `${KNOWN_FIELD}[]`,
              op: "some",
              where: { field: "blocking", op: "eq", value: true },
            },
          ],
        },
      }),
    ];

    expect(validateConfig(makeCatalog(resources, []))).toEqual([]);
  });

  it("should_report_an_unknown_filter_in_a_field_template", () => {
    const resources = [
      resourceWith({
        derive: { cases: [{ when: { field: KNOWN_FIELD, op: "empty" }, value: "{x|shout}" }] },
        secondary: "{y|label|upper}",
      }),
    ];

    const issues = validateConfig(makeCatalog(resources, []));

    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ["template.unknownFilter", `resources.${RESOURCE}.fields.${FIELD}.derive.cases[0].value`],
    ]);
  });

  it("should_report_an_unknown_filter_in_a_secondary_line", () => {
    const resources = [resourceWith({ secondary: ["{x}", "{y|shout}"] })];

    const issues = validateConfig(makeCatalog(resources, []));

    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ["template.unknownFilter", `resources.${RESOURCE}.fields.${FIELD}.secondary[1]`],
    ]);
  });

  it("should_report_an_unknown_filter_in_an_empty_hint", () => {
    const resources = [resourceWith({ emptyHint: "{x|shout}" })];

    const issues = validateConfig(makeCatalog(resources, []));

    expect(issues.map((issue) => [issue.code, issue.path])).toEqual([
      ["template.unknownFilter", `resources.${RESOURCE}.fields.${FIELD}.emptyHint`],
    ]);
  });

  it("should_report_a_rule_path_whose_head_is_unknown", () => {
    const resources = [
      resourceWith({ visibleWhen: { field: `${UNKNOWN_FIELD}[].kind`, op: "empty" } }),
    ];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((issue) => issue.code)).toEqual(["rule.unknownField"]);
  });

  it("should_report_nested_path_when_unknown_field_inside_combinators", () => {
    const rule: Rule = {
      all: [{ field: KNOWN_FIELD, op: "empty" }, { not: { field: UNKNOWN_FIELD, op: "empty" } }],
    };
    const resources = [resourceWith({ requiredWhen: rule })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.fields.${FIELD}.requiredWhen.all[1].not`,
    ]);
  });

  it("should_check_every_rule_kind_when_all_three_present", () => {
    const bad: Rule = { field: UNKNOWN_FIELD, op: "empty" };
    const resources = [resourceWith({ visibleWhen: bad, disabledWhen: bad, requiredWhen: bad })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((i) => i.path.split(".").pop())).toEqual([
      "visibleWhen",
      "disabledWhen",
      "requiredWhen",
    ]);
  });

  it("should_report_issue_when_field_pattern_is_not_a_valid_regexp", () => {
    const resources = [resourceWith({ constraints: { pattern: INVALID_PATTERN } })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: FIELD,
        path: `resources.${RESOURCE}.fields.${FIELD}.constraints.pattern`,
        code: "field.invalidPattern",
        message: expect.stringContaining(INVALID_PATTERN),
      },
    ]);
  });

  it("should_accept_pattern_when_it_compiles_with_or_without_unicode_flag", () => {
    const resources = [
      resourceWith({ constraints: { pattern: "^\\p{L}+$" } }),
      makeResource({
        name: OTHER_RESOURCE,
        fields: [makeField({ constraints: { pattern: "^\\_[a-z]+$" } })],
      }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it.each(["gt", "gte", "lt", "lte"] as const)(
    "should_report_issue_when_%s_value_is_neither_number_nor_iso_date",
    (op) => {
      const resources = [resourceWith({ visibleWhen: { field: KNOWN_FIELD, op, value: "soon" } })];

      const issues = validateConfig(makeCatalog(resources));

      expect(issues.map((i) => i.message)).toEqual([
        `Operator "${op}" requires a number, an ISO date or now with an offset`,
      ]);
    },
  );

  it.each([
    ["startsWith", 3, 'Operator "startsWith" requires a string value'],
    ["matches", "(", 'Operator "matches" requires a valid regular expression'],
  ] as const)("should_report_issue_when_%s_value_is_unusable", (op, value, message) => {
    const resources = [resourceWith({ visibleWhen: { field: KNOWN_FIELD, op, value } })];

    expect(validateConfig(makeCatalog(resources)).map((i) => i.message)).toEqual([message]);
  });

  it("should_accept_text_matching_rules_with_string_values", () => {
    const resources = [
      resourceWith({
        visibleWhen: {
          all: [
            { field: KNOWN_FIELD, op: "startsWith", value: "idem_" },
            { field: KNOWN_FIELD, op: "matches", value: "^idem_\\w+$" },
          ],
        },
      }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it.each([
    ["a number", 3],
    ["an ISO date", "2026-11-08"],
    ["an ISO datetime", "2026-11-08T10:00:00Z"],
    ["now", "now"],
    ["now with an offset", "now-120m"],
  ])("should_accept_ordering_value_when_it_is_%s", (_label, value) => {
    const resources = [resourceWith({ visibleWhen: { field: KNOWN_FIELD, op: "gt", value } })];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it.each(["eq", "neq"] as const)("should_report_issue_when_%s_has_no_value", (op) => {
    const resources = [resourceWith({ visibleWhen: { field: KNOWN_FIELD, op } })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((i) => i.message)).toEqual([`Operator "${op}" requires a value`]);
  });

  it("should_accept_eq_when_value_is_null", () => {
    const resources = [
      resourceWith({ visibleWhen: { field: KNOWN_FIELD, op: "eq", value: null } }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it("should_report_issue_when_depends_on_param_missing_on_operation", () => {
    const options = {
      kind: "operation",
      operationId: KNOWN_OPERATION,
      valueField: "id",
      labelField: "name",
      dependsOn: { field: KNOWN_FIELD, param: UNKNOWN_PARAM },
    } as const;

    const issues = validateConfig(makeCatalog([resourceWith({ options })], [knownOperation]));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: FIELD,
        path: `resources.${RESOURCE}.fields.${FIELD}.options.dependsOn.param`,
        code: "options.unknownParam",
        message: `Param "${UNKNOWN_PARAM}" does not exist on operation "${KNOWN_OPERATION}"`,
      },
    ]);
  });

  it("should_check_every_dependency_when_options_depend_on_several_fields", () => {
    const options = {
      kind: "operation",
      operationId: KNOWN_OPERATION,
      valueField: "id",
      labelField: "name",
      dependsOn: [
        { field: KNOWN_FIELD, param: KNOWN_PARAM },
        { field: "missing_field", param: UNKNOWN_PARAM },
      ],
    } as const;

    const issues = validateConfig(makeCatalog([resourceWith({ options })], [knownOperation]));

    expect(issues.map((issue) => issue.code)).toEqual([
      "options.unknownParam",
      "options.unknownDependency",
    ]);
  });

  it("should_accept_depends_on_param_when_operation_declares_it", () => {
    const options = {
      kind: "operation",
      operationId: KNOWN_OPERATION,
      valueField: "id",
      labelField: "name",
      dependsOn: { field: KNOWN_FIELD, param: KNOWN_PARAM },
    } as const;

    expect(validateConfig(makeCatalog([resourceWith({ options })], [knownOperation]))).toEqual([]);
  });

  it("should_report_issue_when_field_is_named_proto", () => {
    const resources = [makeResource({ name: RESOURCE, fields: [makeField({ name: PROTO_KEY })] })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: PROTO_KEY,
        path: `resources.${RESOURCE}.fields.${PROTO_KEY}`,
        code: "field.reservedName",
        message: `Field name "${PROTO_KEY}" is reserved and cannot be used in forms`,
      },
    ]);
  });

  it("should_report_issue_when_in_value_is_not_array", () => {
    const resources = [resourceWith({ visibleWhen: { field: KNOWN_FIELD, op: "in", value: "a" } })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("array");
  });

  it("should_report_issue_when_option_source_resource_unknown", () => {
    const resources = [
      resourceWith({ options: { kind: "resource", resource: OTHER_RESOURCE, labelField: "name" } }),
    ];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toEqual([
      {
        resource: RESOURCE,
        field: FIELD,
        path: `resources.${RESOURCE}.fields.${FIELD}.options`,
        code: "options.unknownResource",
        message: expect.stringContaining(OTHER_RESOURCE),
      },
    ]);
  });

  it("should_accept_option_source_resource_when_it_exists", () => {
    const resources = [
      resourceWith({
        options: { kind: "resource", resource: OTHER_RESOURCE, labelField: KNOWN_FIELD },
      }),
      makeResource({ name: OTHER_RESOURCE, fields: [makeField({ name: KNOWN_FIELD })] }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it("should_report_issue_when_operation_unknown", () => {
    const options = {
      kind: "operation",
      operationId: UNKNOWN_OPERATION,
      valueField: "id",
      labelField: "name",
    } as const;
    const resources = [resourceWith({ options })];

    const issues = validateConfig(makeCatalog(resources, [knownOperation]));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain(UNKNOWN_OPERATION);
  });

  it("should_accept_operation_when_it_is_known", () => {
    const options = {
      kind: "operation",
      operationId: KNOWN_OPERATION,
      valueField: "id",
      labelField: "name",
    } as const;

    expect(validateConfig(makeCatalog([resourceWith({ options })], [knownOperation]))).toEqual([]);
  });

  it("should_report_issue_when_depends_on_field_missing", () => {
    const resources = [
      resourceWith({
        options: {
          kind: "resource",
          resource: RESOURCE,
          labelField: KNOWN_FIELD,
          dependsOn: { field: UNKNOWN_FIELD, filterField: KNOWN_FIELD },
        },
      }),
    ];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain(UNKNOWN_FIELD);
  });

  it("should_report_issue_when_operation_depends_on_field_missing", () => {
    const options = {
      kind: "operation",
      operationId: KNOWN_OPERATION,
      valueField: "id",
      labelField: "name",
      dependsOn: { field: UNKNOWN_FIELD, param: "p" },
    } as const;

    expect(validateConfig(makeCatalog([resourceWith({ options })], [knownOperation]))).toHaveLength(
      1,
    );
  });

  it("should_report_issue_when_nesting_too_deep", () => {
    const resources = [resourceWith({ visibleWhen: nest(MAX_DEPTH + 1) })];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain(String(MAX_DEPTH));
  });

  it("should_accept_rule_when_nesting_at_limit", () => {
    const resources = [resourceWith({ visibleWhen: nest(MAX_DEPTH) })];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it("should_report_depends_on_issue_under_depends_on_path", () => {
    const resources = [
      resourceWith({
        options: {
          kind: "resource",
          resource: RESOURCE,
          labelField: KNOWN_FIELD,
          dependsOn: { field: UNKNOWN_FIELD, filterField: KNOWN_FIELD },
        },
      }),
    ];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.fields.${FIELD}.options.dependsOn`,
    ]);
  });

  it("should_report_issue_when_label_or_value_field_missing_on_target_resource", () => {
    const options = {
      kind: "resource",
      resource: OTHER_RESOURCE,
      valueField: UNKNOWN_FIELD,
      labelField: UNKNOWN_FIELD,
    } as const;
    const resources = [
      resourceWith({ options }),
      makeResource({ name: OTHER_RESOURCE, fields: [makeField({ name: KNOWN_FIELD })] }),
    ];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.fields.${FIELD}.options.valueField`,
      `resources.${RESOURCE}.fields.${FIELD}.options.labelField`,
    ]);
  });

  it("should_report_issue_when_filter_field_missing_on_target_resource", () => {
    const options = {
      kind: "resource",
      resource: OTHER_RESOURCE,
      labelField: KNOWN_FIELD,
      dependsOn: { field: KNOWN_FIELD, filterField: UNKNOWN_FIELD },
    } as const;
    const resources = [
      resourceWith({ options }),
      makeResource({ name: OTHER_RESOURCE, fields: [makeField({ name: KNOWN_FIELD })] }),
    ];

    const issues = validateConfig(makeCatalog(resources));

    expect(issues.map((i) => i.path)).toEqual([
      `resources.${RESOURCE}.fields.${FIELD}.options.dependsOn.filterField`,
    ]);
  });

  it("should_report_issue_when_bulk_operation_id_is_unknown_or_unusable", () => {
    const memberOperation = makeOperation({ id: "products.publish", scope: "member" });
    const resources = [
      makeResource({
        name: RESOURCE,
        bulk: { updateOperationId: memberOperation.id, deleteOperationId: UNKNOWN_OPERATION },
      }),
    ];

    const issues = validateConfig(makeCatalog(resources, [memberOperation]));

    expect(issues.map((i) => [i.path, i.message])).toEqual([
      [
        `resources.${RESOURCE}.bulk.updateOperationId`,
        `Bulk operation "${memberOperation.id}" is not a collection operation`,
      ],
      [
        `resources.${RESOURCE}.bulk.deleteOperationId`,
        `Bulk operation "${UNKNOWN_OPERATION}" is not defined`,
      ],
    ]);
  });
});
