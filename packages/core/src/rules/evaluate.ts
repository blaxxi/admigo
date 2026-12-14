import type { Rule, RuleCondition } from "../model/index.js";
import { readField } from "../internal/field-path.js";
import { isEmptyValue, isRecord } from "../primitives/value.js";
import { meets } from "./compare.js";

export const MAX_RULE_DEPTH = 10;

const EACH = "[]";

export function itemScope(item: unknown, holder: Record<string, unknown>): Record<string, unknown> {
  return isRecord(item) ? { ...item, $parent: holder } : { $value: item, $parent: holder };
}

function someItem(rule: RuleCondition, values: Record<string, unknown>): boolean {
  const field = rule.field.endsWith(EACH) ? rule.field.slice(0, -EACH.length) : rule.field;
  const items = readField(values, field).values[0];
  const where = rule.where;
  return (
    Array.isArray(items) &&
    items.some((item: unknown) =>
      where === undefined ? isRecord(item) : evaluateTree(where, itemScope(item, values)),
    )
  );
}

function evaluateCondition(rule: RuleCondition, values: Record<string, unknown>): boolean {
  if (rule.op === "some") return someItem(rule, values);
  const read = readField(values, rule.field);
  const expected =
    rule.valueField === undefined ? rule.value : readField(values, rule.valueField).values[0];
  if (!read.each) return meets(rule.op, read.values[0], expected);
  if (rule.op === "empty") return read.values.every(isEmptyValue);
  return read.values.some((item) => meets(rule.op, item, expected));
}

function childrenOf(rule: Rule): readonly Rule[] {
  if ("all" in rule) return rule.all;
  if ("any" in rule) return rule.any;
  if ("not" in rule) return [rule.not];
  return rule.where === undefined ? [] : [rule.where];
}

export function ruleFields(rule: Rule): readonly string[] {
  if ("field" in rule)
    return rule.valueField === undefined ? [rule.field] : [rule.field, rule.valueField];
  return childrenOf(rule).flatMap(ruleFields);
}

function exceedsDepth(rule: Rule, depth: number): boolean {
  if (depth > MAX_RULE_DEPTH) return true;
  return childrenOf(rule).some((child) => exceedsDepth(child, depth + 1));
}

function evaluateTree(rule: Rule, values: Record<string, unknown>): boolean {
  if ("all" in rule) return rule.all.every((child) => evaluateTree(child, values));
  if ("any" in rule) return rule.any.some((child) => evaluateTree(child, values));
  if ("not" in rule) return !evaluateTree(rule.not, values);
  return evaluateCondition(rule, values);
}

export function evaluateRule(rule: Rule, values: Record<string, unknown>): boolean {
  return !exceedsDepth(rule, 1) && evaluateTree(rule, values);
}
