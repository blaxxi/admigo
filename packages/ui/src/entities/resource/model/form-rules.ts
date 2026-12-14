import { evaluateRule, fillTemplate } from "@admigo/core";
import type { FieldDef } from "@admigo/core";

export type Rule = NonNullable<FieldDef["visibleWhen"]>;
type Values = Readonly<Record<string, unknown>>;

export const PICKED = "$picked";
export const SUBJECT = "$record";
export const CHOICE = "$choice";
const PICKED_PREFIX = `${PICKED}.`;
const CHOICE_PREFIX = `${CHOICE}.`;
const HEAD = /^([^.[\]]+)/;

export function rulePaths(rule: Rule): string[] {
  if ("all" in rule) return rule.all.flatMap(rulePaths);
  if ("any" in rule) return rule.any.flatMap(rulePaths);
  if ("not" in rule) return rulePaths(rule.not);
  return rule.valueField === undefined ? [rule.field] : [rule.field, rule.valueField];
}

function headOf(path: string): string {
  return HEAD.exec(path)?.[1] ?? path;
}

export function ruleFields(rules: readonly Rule[]): string[] {
  return [
    ...new Set(
      rules
        .flatMap(rulePaths)
        .filter((path) => !path.startsWith(CHOICE_PREFIX))
        .map((path) =>
          headOf(path.startsWith(PICKED_PREFIX) ? path.slice(PICKED_PREFIX.length) : path),
        ),
    ),
  ];
}

export function pickedFields(rules: readonly Rule[]): string[] {
  return [
    ...new Set(
      rules
        .flatMap(rulePaths)
        .filter((path) => path.startsWith(PICKED_PREFIX))
        .map((path) => headOf(path.slice(PICKED_PREFIX.length))),
    ),
  ];
}

export function fieldRules(fields: readonly FieldDef[]): Rule[] {
  return fields.flatMap((field) => [
    ...[field.visibleWhen, field.disabledWhen, field.requiredWhen].filter(
      (rule): rule is Rule => rule !== undefined,
    ),
    ...(field.constraintsWhen ?? []).map((entry) => entry.when),
    ...(field.descriptionWhen ?? []).map((entry) => entry.when),
    ...(field.placeholderWhen ?? []).map((entry) => entry.when),
  ]);
}

export function described(field: FieldDef, values: Values, subject: Values = {}): FieldDef {
  const ruled = field.descriptionWhen?.find((entry) => evaluateRule(entry.when, { ...values }));
  const hinted = field.placeholderWhen?.find((entry) => evaluateRule(entry.when, { ...values }));
  const required = holds(field.requiredWhen, values);
  const worded = {
    ...field,
    ...(ruled === undefined ? {} : { description: ruled.text }),
    ...(hinted === undefined ? {} : { placeholder: hinted.text }),
    ...(required ? { required: true, nullable: false } : {}),
  };
  if (worded.helpLink === undefined) return worded;
  const { helpLink, ...rest } = worded;
  const href = fillTemplate(
    helpLink.href,
    { ...subject, ...values },
    {
      format: ({ value }) => encodeURIComponent(String(value)),
    },
  );
  return href === undefined ? rest : { ...rest, helpLink: { label: helpLink.label, href } };
}

export function holds(rule: Rule | undefined, values: Values): boolean {
  return rule !== undefined && evaluateRule(rule, { ...values });
}

export function shows(field: FieldDef, values: Values): boolean {
  return field.visibleWhen === undefined || evaluateRule(field.visibleWhen, { ...values });
}
