import { describe, expect, it } from "vitest";
import { configOverridesSchema } from "../../src/config/schema.js";
import { issueMessages } from "../../src/forms/issues.js";
import { buildFormSchema } from "../../src/forms/schema.js";
import type { FormatIssue } from "../../src/forms/types.js";
import type { FieldDef } from "../../src/model/index.js";
import { makeField } from "../factories.js";

const coded: FormatIssue = (issue) =>
  `${issue.field}:${issue.code}:${String(issue.params["other"])}`;

function issuesOf(
  fields: readonly FieldDef[],
  values: Readonly<Record<string, unknown>>,
  mode: "create" | "update" = "create",
): readonly string[] {
  const result = buildFormSchema({ fields }, mode, coded).safeParse(values, {
    error: issueMessages(coded, fields),
  });
  return result.error?.issues.map((issue) => issue.message) ?? [];
}

const since = makeField({ name: "since", label: "Start date", type: "date" });
const daysBack = makeField({
  name: "lookback_days",
  label: "Look-back days",
  type: "integer",
  nullable: true,
  exclusiveWith: ["since"],
});

describe("fields that exclude each other", () => {
  const fields = [since, daysBack];

  it("should_reject_the_declaring_field_when_both_are_filled", () => {
    expect(issuesOf(fields, { since: "2026-01-01", lookback_days: 3 })).toEqual([
      "lookback_days:exclusive:Start date",
    ]);
  });

  it("should_accept_either_field_alone_or_neither", () => {
    expect(issuesOf(fields, { since: "2026-01-01", lookback_days: null })).toEqual([]);
    expect(issuesOf(fields, { since: "", lookback_days: 0 })).toEqual([]);
    expect(issuesOf(fields, {})).toEqual([]);
  });

  it("should_word_the_issue_with_the_field_message", () => {
    const worded = [since, { ...daysBack, messages: { exclusive: "Pick {other} or days" } }];

    expect(issuesOf(worded, { since: "2026-01-01", lookback_days: 3 })).toEqual([
      "Pick Start date or days",
    ]);
  });
});

describe("fields filled together", () => {
  const free = makeField({
    name: "free",
    label: "Free uses",
    type: "integer",
    nullable: true,
    requiredTogether: ["per"],
  });
  const per = makeField({ name: "per", label: "Per paid uses", type: "integer", nullable: true });
  const fields = [free, per];

  it("should_ask_for_the_empty_field_when_only_one_is_filled", () => {
    expect(issuesOf(fields, { free: 2, per: null })).toEqual(["per:requiredTogether:Free uses"]);
    expect(issuesOf(fields, { free: null, per: 10 })).toEqual([
      "free:requiredTogether:Per paid uses",
    ]);
  });

  it("should_accept_both_or_neither", () => {
    expect(issuesOf(fields, { free: 2, per: 10 })).toEqual([]);
    expect(issuesOf(fields, { free: null, per: null })).toEqual([]);
  });
});

describe("a bound read from another field", () => {
  const price = makeField({
    name: "price",
    label: "Price per use",
    type: "money",
    money: { scale: "minor", exponent: 6, encoding: "string" },
  });
  const reduced = makeField({
    name: "reduced",
    label: "Reduced price",
    type: "money",
    nullable: true,
    money: { scale: "minor", exponent: 6, encoding: "string" },
    maximumFrom: "price",
  });
  const fields = [price, reduced];

  it("should_reject_a_value_above_the_other_field", () => {
    expect(issuesOf(fields, { price: "1500", reduced: "90000000000000001" })).toEqual([
      "reduced:maximumFrom:Price per use",
    ]);
    expect(issuesOf(fields, { price: "1500", reduced: "1501" })).toEqual([
      "reduced:maximumFrom:Price per use",
    ]);
  });

  it("should_accept_a_value_up_to_the_other_field_or_an_empty_one", () => {
    expect(issuesOf(fields, { price: "1500", reduced: "1500" })).toEqual([]);
    expect(issuesOf(fields, { price: "1500", reduced: null })).toEqual([]);
    expect(issuesOf(fields, { reduced: "10" }, "update")).toEqual([]);
  });

  it("should_compare_numbers_by_a_minimum_from_another_field", () => {
    const low = makeField({ name: "low", label: "Low", type: "integer" });
    const high = makeField({ name: "high", label: "High", type: "integer", minimumFrom: "low" });

    expect(issuesOf([low, high], { low: 10, high: 9 })).toEqual(["high:minimumFrom:Low"]);
    expect(issuesOf([low, high], { low: 10, high: 10 })).toEqual([]);
  });
});

describe("cross-field rules in overrides", () => {
  it("should_accept_the_rules_on_a_field_override", () => {
    const parsed = configOverridesSchema.safeParse({
      resources: {
        accounts: {
          fields: {
            lookback_days: { exclusiveWith: ["since"], messages: { exclusive: "One of them" } },
            free: { requiredTogether: ["per"] },
            reduced: { maximumFrom: "price", minimumFrom: "floor" },
          },
        },
      },
    });

    expect(parsed.success).toBe(true);
  });
});
