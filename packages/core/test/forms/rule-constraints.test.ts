import { describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/validate/index.js";
import { configOverridesSchema } from "../../src/config/schema.js";
import { issueMessages } from "../../src/forms/issues.js";
import { buildFormSchema } from "../../src/forms/schema.js";
import type { FormatIssue } from "../../src/forms/types.js";
import type { FieldDef } from "../../src/model/index.js";
import { makeCatalog, makeField, makeResource } from "../factories.js";

const OPENING = { field: "kind", op: "eq", value: "opening" } as const;
const TOP_UP = { field: "kind", op: "eq", value: "top_up" } as const;

const fields: readonly FieldDef[] = [
  makeField({ name: "kind", type: "enum", enumValues: ["top_up", "opening"], required: true }),
  makeField({
    name: "amount",
    type: "number",
    required: true,
    constraints: { minimum: 0 },
    constraintsWhen: [{ when: TOP_UP, constraints: { exclusiveMinimum: 0 } }],
    descriptionWhen: [{ when: OPENING, text: "Credit left at the start of the date." }],
  }),
];

describe("constraints by rule", () => {
  const schema = buildFormSchema({ fields }, "create");

  it("should_apply_the_constraints_of_the_case_whose_rule_holds", () => {
    const result = schema.safeParse({ kind: "top_up", amount: 0 });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["amount"]);
  });

  function messageOf(
    shown: readonly FieldDef[],
    format: FormatIssue,
    values: Readonly<Record<string, unknown>>,
  ): string | undefined {
    const result = buildFormSchema({ fields: shown }, "create", format).safeParse(values, {
      error: issueMessages(format, shown),
    });
    return result.error?.issues[0]?.message;
  }

  it("should_name_the_bound_of_the_case_whose_rule_holds", () => {
    const named: FormatIssue = (issue) => `${issue.code}:${String(issue.params["limit"])}`;

    expect(messageOf(fields, named, { kind: "top_up", amount: 0 })).toBe("exclusiveMinimum:0");
  });

  it("should_word_a_failed_check_with_the_field_message_for_its_code", () => {
    const worded: readonly FieldDef[] = fields.map((field) =>
      field.name === "amount"
        ? {
            ...field,
            messages: {
              minimum: "Enter an amount of {limit} or more.",
              exclusiveMinimum: "Enter an amount above {limit}.",
            },
          }
        : field,
    );
    const code: FormatIssue = (issue) => issue.code;

    expect(messageOf(worded, code, { kind: "top_up", amount: 0 })).toBe("Enter an amount above 0.");
    expect(messageOf(worded, code, { kind: "opening", amount: -1 })).toBe(
      "Enter an amount of 0 or more.",
    );
  });

  it("should_keep_the_field_constraints_when_no_case_holds", () => {
    expect(schema.safeParse({ kind: "opening", amount: 0 }).success).toBe(true);
    expect(schema.safeParse({ kind: "opening", amount: -1 }).success).toBe(false);
  });

  it("should_accept_rule_cases_in_overrides", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: {
        balances: {
          fields: {
            amount: {
              constraintsWhen: [{ when: TOP_UP, constraints: { exclusiveMinimum: 0 } }],
              descriptionWhen: [{ when: OPENING, text: "Credit left." }],
              messages: { exclusiveMinimum: "Enter an amount above $0." },
            },
          },
        },
      },
    });

    expect(parsed.success).toBe(true);
  });

  it("should_report_a_case_rule_over_an_unknown_field", () => {
    const ghost = { field: "ghost", op: "empty" } as const;
    const resource = makeResource({
      name: "balances",
      path: "/balances",
      fields: [
        makeField({ name: "id", type: "integer", readOnly: true }),
        makeField({
          name: "amount",
          type: "number",
          constraintsWhen: [{ when: ghost, constraints: { minimum: 1 } }],
          descriptionWhen: [{ when: ghost, text: "Never" }],
        }),
      ],
    });

    const codes = validateConfig(makeCatalog([resource], [])).map((issue) => issue.path);

    expect(codes).toEqual(
      expect.arrayContaining([
        expect.stringContaining("constraintsWhen[0].when"),
        expect.stringContaining("descriptionWhen[0].when"),
      ]),
    );
  });
});
