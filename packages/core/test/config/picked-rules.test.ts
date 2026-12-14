import { describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/validate/index.js";
import { evaluateRule } from "../../src/rules/evaluate.js";
import { buildFormSchema } from "../../src/forms/schema.js";
import type { Rule } from "../../src/model/index.js";
import { makeCatalog, makeField, makeResource } from "../factories.js";

const BLOCKED: Rule = { field: "$picked.registry_id.blocked", op: "eq", value: true };

function sources(rule: Rule) {
  return makeResource({
    name: "sources",
    path: "/sources",
    fields: [
      makeField({ name: "id", type: "integer", readOnly: true }),
      makeField({
        name: "registry_id",
        type: "relation",
        relation: { resource: "registries", kind: "belongsTo" },
      }),
      makeField({ name: "basis", visibleWhen: rule }),
    ],
  });
}

const registries = makeResource({ name: "registries", path: "/registries" });

describe("rules over a picked record", () => {
  it("should_accept_a_path_into_the_record_a_relation_field_picked", () => {
    expect(validateConfig(makeCatalog([sources(BLOCKED), registries], []))).toEqual([]);
  });

  it("should_accept_a_rule_over_the_option_chosen_in_a_form_group", () => {
    const chosen: Rule = { field: "$choice.Input method", op: "eq", value: "Publisher URL" };

    expect(validateConfig(makeCatalog([sources(chosen), registries], []))).toEqual([]);
  });

  it("should_report_a_picked_path_through_an_unknown_field", () => {
    const codes = validateConfig(
      makeCatalog([sources({ ...BLOCKED, field: "$picked.ghost.blocked" }), registries], []),
    ).map((issue) => issue.code);

    expect(codes).toContain("rule.unknownField");
  });

  it("should_read_the_picked_record_the_form_supplies", () => {
    expect(evaluateRule(BLOCKED, { $picked: { registry_id: { blocked: true } } })).toBe(true);
    expect(evaluateRule(BLOCKED, { registry_id: 4 })).toBe(false);
  });
});

describe("form rules over a picked record", () => {
  const fields = [
    makeField({
      name: "registry_id",
      type: "relation",
      relation: { resource: "registries", kind: "belongsTo" },
    }),
    makeField({ name: "basis", requiredWhen: BLOCKED }),
  ];
  const schema = buildFormSchema({ fields }, "create");

  it("should_require_a_field_when_the_picked_record_asks_for_it", () => {
    const result = schema.safeParse({
      registry_id: 4,
      $picked: { registry_id: { blocked: true } },
    });

    expect(result.success).toBe(false);
  });

  it("should_leave_the_picked_record_out_of_the_values", () => {
    const result = schema.safeParse({
      registry_id: 4,
      basis: "Court order",
      $picked: { registry_id: { blocked: true } },
    });

    expect(result.success && Object.keys(result.data)).toEqual(["registry_id", "basis"]);
  });
});
