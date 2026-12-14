import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RULE_DEPTH, evaluateRule } from "../../src/rules/evaluate.js";
import type { Rule, RuleOp } from "../../src/model/index.js";

const FIELD = "status";
const OTHER_FIELD = "qty";
const PUBLISHED = "published";
const DRAFT = "draft";
const LOW = 1;
const MID = 5;
const HIGH = 9;
const EARLIER_DATE = "2026-01-01";
const LATER_DATE = "2026-06-01";
const EARLIER_DATETIME = "2026-01-01T10:00:00Z";
const LATER_DATETIME = "2026-01-01T12:00:00+01:00";
const GARBAGE = "not-a-date";

const cond = (op: RuleOp, value?: unknown, field = FIELD): Rule => ({ field, op, value });

describe("evaluateRule", () => {
  it("should_match_when_eq_values_equal", () => {
    expect(evaluateRule(cond("eq", PUBLISHED), { [FIELD]: PUBLISHED })).toBe(true);
    expect(evaluateRule(cond("eq", PUBLISHED), { [FIELD]: DRAFT })).toBe(false);
  });

  it("should_match_when_neq_values_differ", () => {
    expect(evaluateRule(cond("neq", PUBLISHED), { [FIELD]: DRAFT })).toBe(true);
    expect(evaluateRule(cond("neq", PUBLISHED), { [FIELD]: PUBLISHED })).toBe(false);
  });

  it("should_match_when_in_list_contains_value", () => {
    const rule = cond("in", [PUBLISHED, DRAFT]);

    expect(evaluateRule(rule, { [FIELD]: DRAFT })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: "other" })).toBe(false);
  });

  it("should_match_when_not_in_list_lacks_value", () => {
    const rule = cond("notIn", [PUBLISHED]);

    expect(evaluateRule(rule, { [FIELD]: DRAFT })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: PUBLISHED })).toBe(false);
  });

  it("should_be_false_when_in_or_not_in_value_is_not_array", () => {
    expect(evaluateRule(cond("in", PUBLISHED), { [FIELD]: PUBLISHED })).toBe(false);
    expect(evaluateRule(cond("notIn", PUBLISHED), { [FIELD]: DRAFT })).toBe(false);
  });

  it("should_compare_numbers_when_using_ordering_ops", () => {
    const values = { [FIELD]: MID };

    expect(evaluateRule(cond("gt", LOW), values)).toBe(true);
    expect(evaluateRule(cond("gt", MID), values)).toBe(false);
    expect(evaluateRule(cond("gte", MID), values)).toBe(true);
    expect(evaluateRule(cond("lt", HIGH), values)).toBe(true);
    expect(evaluateRule(cond("lt", MID), values)).toBe(false);
    expect(evaluateRule(cond("lte", MID), values)).toBe(true);
    expect(evaluateRule(cond("lte", LOW), values)).toBe(false);
  });

  it("should_compare_dates_when_both_are_iso_strings", () => {
    expect(evaluateRule(cond("lt", LATER_DATE), { [FIELD]: EARLIER_DATE })).toBe(true);
    expect(evaluateRule(cond("gt", LATER_DATE), { [FIELD]: EARLIER_DATE })).toBe(false);
    expect(evaluateRule(cond("gte", EARLIER_DATETIME), { [FIELD]: LATER_DATETIME })).toBe(true);
    expect(evaluateRule(cond("gt", LATER_DATETIME), { [FIELD]: EARLIER_DATETIME })).toBe(false);
  });

  it("should_be_false_when_ordering_mixed_or_non_comparable_types", () => {
    expect(evaluateRule(cond("gt", LOW), { [FIELD]: "five" })).toBe(false);
    expect(evaluateRule(cond("lt", LATER_DATE), { [FIELD]: GARBAGE })).toBe(false);
    expect(evaluateRule(cond("lte", LATER_DATE), { [FIELD]: MID })).toBe(false);
    expect(evaluateRule(cond("gte", LOW), {})).toBe(false);
  });

  it("should_treat_empty_values_as_empty_when_checking_empty", () => {
    for (const value of [undefined, null, "", []]) {
      expect(evaluateRule(cond("empty"), { [FIELD]: value })).toBe(true);
      expect(evaluateRule(cond("notEmpty"), { [FIELD]: value })).toBe(false);
    }
  });

  it("should_treat_filled_values_as_not_empty_when_checking_empty", () => {
    for (const value of [0, false, "x", [LOW]]) {
      expect(evaluateRule(cond("notEmpty"), { [FIELD]: value })).toBe(true);
      expect(evaluateRule(cond("empty"), { [FIELD]: value })).toBe(false);
    }
  });

  it("should_treat_missing_field_as_undefined_when_evaluating", () => {
    expect(evaluateRule(cond("eq", PUBLISHED), {})).toBe(false);
    expect(evaluateRule(cond("empty"), {})).toBe(true);
    expect(evaluateRule(cond("neq", PUBLISHED), {})).toBe(true);
  });

  it("should_not_read_prototype_properties_when_field_missing", () => {
    expect(evaluateRule(cond("empty", undefined, "toString"), {})).toBe(true);
  });

  it("should_require_every_child_when_all", () => {
    const rule: Rule = { all: [cond("eq", PUBLISHED), cond("gt", LOW, OTHER_FIELD)] };

    expect(evaluateRule(rule, { [FIELD]: PUBLISHED, [OTHER_FIELD]: MID })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: PUBLISHED, [OTHER_FIELD]: LOW })).toBe(false);
    expect(evaluateRule({ all: [] }, {})).toBe(true);
  });

  it("should_require_any_child_when_any", () => {
    const rule: Rule = { any: [cond("eq", PUBLISHED), cond("gt", LOW, OTHER_FIELD)] };

    expect(evaluateRule(rule, { [FIELD]: DRAFT, [OTHER_FIELD]: MID })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: DRAFT, [OTHER_FIELD]: LOW })).toBe(false);
    expect(evaluateRule({ any: [] }, {})).toBe(false);
  });

  it("should_invert_child_when_not", () => {
    const rule: Rule = { not: cond("eq", PUBLISHED) };

    expect(evaluateRule(rule, { [FIELD]: DRAFT })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: PUBLISHED })).toBe(false);
  });

  it("should_evaluate_nested_combinators_when_mixed", () => {
    const rule: Rule = {
      all: [
        { not: cond("empty") },
        { any: [cond("eq", PUBLISHED), cond("gte", HIGH, OTHER_FIELD)] },
      ],
    };

    expect(evaluateRule(rule, { [FIELD]: DRAFT, [OTHER_FIELD]: HIGH })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: DRAFT, [OTHER_FIELD]: LOW })).toBe(false);
    expect(evaluateRule(rule, { [OTHER_FIELD]: HIGH })).toBe(false);
  });

  it.each([MAX_RULE_DEPTH + 1, MAX_RULE_DEPTH + 2])(
    "should_return_false_when_whole_rule_has_depth_%i",
    (depth) => {
      let chain: Rule = cond("empty");
      for (let level = 2; level < depth; level += 1) chain = { not: chain };
      const rule: Rule = { all: [chain] };

      expect(evaluateRule(rule, {})).toBe(false);
      expect(evaluateRule({ not: rule }, {})).toBe(false);
    },
  );

  it("should_evaluate_rule_when_depth_is_at_limit", () => {
    let rule: Rule = cond("empty");
    for (let level = 1; level < MAX_RULE_DEPTH; level += 1) rule = { not: rule };

    expect(evaluateRule(rule, {})).toBe((MAX_RULE_DEPTH - 1) % 2 === 0);
  });

  it("should_return_false_when_rule_nesting_exceeds_depth_limit", () => {
    const TOO_DEEP = 5000;
    let rule: Rule = cond("empty");
    for (let i = 0; i < TOO_DEEP; i += 1) rule = { not: rule };

    expect(evaluateRule(rule, {})).toBe(false);
  });

  it("should_read_a_nested_path_when_the_field_names_an_object_member", () => {
    const rule: Rule = { field: "summary.state", op: "eq", value: PUBLISHED };

    expect(evaluateRule(rule, { summary: { state: PUBLISHED } })).toBe(true);
    expect(evaluateRule(rule, { summary: null })).toBe(false);
  });

  it("should_match_any_item_when_the_path_crosses_a_list", () => {
    const sent: Rule = { field: "emails[].kind", op: "eq", value: "paid" };
    const history = { emails: [{ kind: "reminder" }, { kind: "paid" }] };

    expect(evaluateRule(sent, history)).toBe(true);
    expect(evaluateRule(sent, { emails: [{ kind: "reminder" }] })).toBe(false);
    expect(evaluateRule({ not: sent }, { emails: [] })).toBe(true);
  });

  it("should_treat_a_list_path_without_items_as_empty", () => {
    const rule: Rule = { field: "emails[].kind", op: "empty" };

    expect(evaluateRule(rule, { emails: [] })).toBe(true);
    expect(evaluateRule(rule, { emails: [{ kind: "paid" }] })).toBe(false);
  });
});

describe("evaluateRule with paths and field comparisons", () => {
  it("should_read_a_nested_value_when_the_field_is_a_dotted_path", () => {
    const rule: Rule = { field: "draft_revision.status", op: "eq", value: "review" };

    expect(evaluateRule(rule, { draft_revision: { status: "review" } })).toBe(true);
    expect(evaluateRule(rule, { draft_revision: null })).toBe(false);
  });

  it("should_read_one_list_item_when_the_path_names_its_position", () => {
    const rule: Rule = { field: "subscriptions.0.state", op: "eq", value: "active" };
    const latest = { subscriptions: [{ state: "active" }, { state: "expired" }] };

    expect(evaluateRule(rule, latest)).toBe(true);
    expect(evaluateRule({ ...rule, field: "subscriptions.1.state" }, latest)).toBe(false);
    expect(
      evaluateRule({ field: "subscriptions.0.state", op: "empty" }, { subscriptions: [] }),
    ).toBe(true);
  });

  it("should_compare_two_fields_when_the_rule_names_a_value_field", () => {
    const rule: Rule = { field: "card_country", op: "neq", valueField: "visitor_country" };

    expect(evaluateRule(rule, { card_country: "DE", visitor_country: "PL" })).toBe(true);
    expect(evaluateRule(rule, { card_country: "PL", visitor_country: "PL" })).toBe(false);
  });

  describe("relative to now", () => {
    const NOW = "2026-11-19T12:00:00Z";
    const HOUR_AGO = "2026-11-19T11:00:00Z";
    const THREE_HOURS_AGO = "2026-11-19T09:00:00Z";
    const IN_TWO_HOURS = "2026-11-19T14:00:00Z";
    const TOMORROW_NOON = "2026-11-20T13:00:00Z";
    const at = (field: string, value: string) => ({ [field]: value });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(NOW));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("should_compare_a_moment_with_now_when_the_value_is_now", () => {
      expect(evaluateRule(cond("lt", "now", "at"), at("at", HOUR_AGO))).toBe(true);
      expect(evaluateRule(cond("gt", "now", "at"), at("at", HOUR_AGO))).toBe(false);
    });

    it("should_shift_now_by_minutes_hours_or_days_when_the_value_has_an_offset", () => {
      expect(evaluateRule(cond("lt", "now-120m", "at"), at("at", THREE_HOURS_AGO))).toBe(true);
      expect(evaluateRule(cond("lt", "now-120m", "at"), at("at", HOUR_AGO))).toBe(false);
      const soon: Rule = {
        all: [cond("gte", "now", "at"), cond("lt", "now+24h", "at")],
      };
      expect(evaluateRule(soon, at("at", IN_TWO_HOURS))).toBe(true);
      expect(evaluateRule(soon, at("at", TOMORROW_NOON))).toBe(false);
      expect(evaluateRule(cond("lt", "now+1d", "at"), at("at", TOMORROW_NOON))).toBe(false);
    });

    it("should_not_match_when_the_value_is_not_a_moment", () => {
      expect(evaluateRule(cond("lt", "now", "at"), at("at", GARBAGE))).toBe(false);
    });
  });

  it("should_match_some_only_when_one_list_item_meets_every_condition", () => {
    const rule: Rule = {
      field: "warnings[]",
      op: "some",
      where: {
        all: [
          { field: "blocking", op: "eq", value: true },
          { field: "resolved_at", op: "empty" },
        ],
      },
    };
    const split = { warnings: [{ blocking: true, resolved_at: LATER_DATE }, { blocking: false }] };
    const open = { warnings: [{ blocking: false }, { blocking: true, resolved_at: null }] };

    expect(evaluateRule(rule, split)).toBe(false);
    expect(evaluateRule(rule, open)).toBe(true);
    expect(evaluateRule({ ...rule, field: "warnings" }, open)).toBe(true);
    expect(evaluateRule(rule, { warnings: null })).toBe(false);
  });

  it("should_read_the_record_holding_the_list_under_parent_in_a_some_rule", () => {
    const rule: Rule = {
      field: "history[]",
      op: "some",
      where: { field: "day", op: "eq", valueField: "$parent.day" },
    };

    expect(evaluateRule(rule, { day: "mon", history: [{ day: "sun" }, { day: "mon" }] })).toBe(
      true,
    );
    expect(evaluateRule(rule, { day: "tue", history: [{ day: "mon" }] })).toBe(false);
  });

  it("should_read_a_plain_list_item_as_value_in_a_some_rule", () => {
    const rule: Rule = {
      field: "tags",
      op: "some",
      where: { field: "$value", op: "startsWith", value: "beta" },
    };

    expect(evaluateRule(rule, { tags: ["stable", "beta-2"] })).toBe(true);
    expect(evaluateRule(rule, { tags: ["stable"] })).toBe(false);
  });

  it("should_compare_the_item_count_of_a_list_for_a_hash_field", () => {
    const rule: Rule = { field: "#selected_pages", op: "neq", valueField: "page_count" };

    expect(evaluateRule(rule, { selected_pages: [1, 2], page_count: 5 })).toBe(true);
    expect(evaluateRule(rule, { selected_pages: [1, 2], page_count: 2 })).toBe(false);
  });

  describe("relative to now", () => {
    const NOW = "2026-11-19T12:00:00Z";
    const HOUR_AGO = "2026-11-19T11:00:00Z";
    const THREE_HOURS_AGO = "2026-11-19T09:00:00Z";
    const IN_TWO_HOURS = "2026-11-19T14:00:00Z";
    const TOMORROW_NOON = "2026-11-20T13:00:00Z";
    const at = (field: string, value: string) => ({ [field]: value });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(NOW));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("should_compare_a_moment_with_now_when_the_value_is_now", () => {
      expect(evaluateRule(cond("lt", "now", "at"), at("at", HOUR_AGO))).toBe(true);
      expect(evaluateRule(cond("gt", "now", "at"), at("at", HOUR_AGO))).toBe(false);
    });

    it("should_shift_now_by_minutes_hours_or_days_when_the_value_has_an_offset", () => {
      expect(evaluateRule(cond("lt", "now-120m", "at"), at("at", THREE_HOURS_AGO))).toBe(true);
      expect(evaluateRule(cond("lt", "now-120m", "at"), at("at", HOUR_AGO))).toBe(false);
      const soon: Rule = {
        all: [cond("gte", "now", "at"), cond("lt", "now+24h", "at")],
      };
      expect(evaluateRule(soon, at("at", IN_TWO_HOURS))).toBe(true);
      expect(evaluateRule(soon, at("at", TOMORROW_NOON))).toBe(false);
      expect(evaluateRule(cond("lt", "now+1d", "at"), at("at", TOMORROW_NOON))).toBe(false);
    });

    it("should_not_match_when_the_value_is_not_a_moment", () => {
      expect(evaluateRule(cond("lt", "now", "at"), at("at", GARBAGE))).toBe(false);
    });
  });

  it("should_compare_integer_strings_exactly_when_they_pass_safe_integers", () => {
    const rule = cond("gt", "9007199254740992");

    expect(evaluateRule(rule, { [FIELD]: "9007199254740993" })).toBe(true);
    expect(evaluateRule(rule, { [FIELD]: "9007199254740992" })).toBe(false);
  });

  it("should_compare_an_integer_string_with_a_number_when_a_rule_bounds_money", () => {
    expect(evaluateRule(cond("lt", 0), { [FIELD]: "-5000000" })).toBe(true);
    expect(evaluateRule(cond("gte", 0), { [FIELD]: "-5000000" })).toBe(false);
    expect(evaluateRule(cond("gte", 0.5), { [FIELD]: "1.25" })).toBe(true);
  });

  it("should_find_a_numeric_string_equal_to_the_number_it_spells", () => {
    expect(evaluateRule(cond("eq", 30), { [FIELD]: "30.00" })).toBe(true);
    expect(evaluateRule(cond("neq", 30), { [FIELD]: "30.00" })).toBe(false);
    expect(evaluateRule(cond("in", [1, 7]), { [FIELD]: "7" })).toBe(true);
    expect(evaluateRule(cond("eq", "7"), { [FIELD]: "007" })).toBe(false);
    expect(evaluateRule(cond("eq", "true"), { [FIELD]: true })).toBe(false);
    expect(evaluateRule(cond("eq", 0), { [FIELD]: "" })).toBe(false);
    expect(evaluateRule(cond("eq", 0), { [FIELD]: null })).toBe(false);
  });

  it("should_find_moments_equal_across_time_zones", () => {
    expect(evaluateRule(cond("eq", "2026-01-01T11:00:00Z"), { [FIELD]: LATER_DATETIME })).toBe(
      true,
    );
  });

  it("should_not_compare_numbers_when_the_string_is_not_numeric", () => {
    expect(evaluateRule(cond("gt", 0), { [FIELD]: "12abc" })).toBe(false);
  });
});

describe("text matching rules", () => {
  const KEY = "reference";
  const ADMIN_REF = "idem_7f2c";

  it("should_match_when_the_text_starts_with_the_prefix", () => {
    const rule = cond("startsWith", "idem_", KEY);

    expect(evaluateRule(rule, { [KEY]: ADMIN_REF })).toBe(true);
    expect(evaluateRule(rule, { [KEY]: "ord_7f2c" })).toBe(false);
    expect(evaluateRule(rule, { [KEY]: null })).toBe(false);
    expect(evaluateRule(rule, { [KEY]: 42 })).toBe(false);
  });

  it("should_match_when_the_text_matches_the_pattern", () => {
    const rule = cond("matches", "^idem_[0-9a-f]+$", KEY);

    expect(evaluateRule(rule, { [KEY]: ADMIN_REF })).toBe(true);
    expect(evaluateRule(rule, { [KEY]: "idem_xyz" })).toBe(false);
    expect(evaluateRule(rule, { [KEY]: undefined })).toBe(false);
  });

  it("should_not_match_when_the_pattern_is_invalid", () => {
    expect(evaluateRule(cond("matches", "(", KEY), { [KEY]: "(" })).toBe(false);
  });

  it("should_read_a_negated_prefix_as_does_not_start_with", () => {
    const rule: Rule = { not: cond("startsWith", "idem_", KEY) };

    expect(evaluateRule(rule, { [KEY]: "ord_1" })).toBe(true);
  });
});
