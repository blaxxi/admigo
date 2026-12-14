import { getProperty } from "dot-prop";
import type { DeriveRule, FieldDef, Rule } from "../model/index.js";
import { evaluateRule, itemScope } from "../rules/evaluate.js";
import { isRecord } from "../primitives/value.js";
import { fillTemplate } from "../rules/template.js";
import type { TemplateOptions } from "../rules/template.js";

type Row = Readonly<Record<string, unknown>>;
type Lookup = Extract<DeriveRule, { readonly lookup: unknown }>["lookup"];
type Find = Extract<DeriveRule, { readonly find: unknown }>;

function items(row: Row, path: string): readonly unknown[] {
  const value: unknown = getProperty(row, path);
  return Array.isArray(value) ? value : [];
}

function looked(row: Row, { ids, from, key, label }: Lookup): readonly string[] {
  const candidates = items(row, from).filter(isRecord);
  return items(row, ids).flatMap((id) => {
    const hit = candidates.find((candidate) => getProperty(candidate, key) === id);
    const text: unknown = hit === undefined ? undefined : getProperty(hit, label);
    return typeof text === "string" && text !== "" ? [text] : [];
  });
}

function matches(row: Row, path: string, where: Rule): readonly unknown[] {
  return items(row, path).filter((item) => evaluateRule(where, itemScope(item, { ...row })));
}

function found(row: Row, { find, where, value }: Find): unknown {
  const [hit] = where === undefined ? items(row, find).filter(isRecord) : matches(row, find, where);
  const picked: unknown = hit === undefined ? undefined : getProperty(hit, value);
  return picked ?? null;
}

export function deriveValue(field: FieldDef, row: Row, options: TemplateOptions = {}): unknown {
  const rule = field.derive;
  if (rule === undefined) return row[field.name];
  const fill = (template: string): string | null => fillTemplate(template, row, options) ?? null;
  if ("count" in rule) {
    const value: unknown = getProperty(row, rule.count);
    if (!Array.isArray(value)) return null;
    return rule.where === undefined ? value.length : matches(row, rule.count, rule.where).length;
  }
  if ("find" in rule) return found(row, rule);
  if ("flags" in rule)
    return Object.entries(rule.flags).flatMap(([path, label]) =>
      getProperty(row, path) === true ? [label] : [],
    );
  if ("lookup" in rule) return looked(row, rule.lookup);
  if ("template" in rule) return fill(rule.template);
  const hit = rule.cases.find((entry) => evaluateRule(entry.when, { ...row }));
  const value = hit?.value ?? rule.otherwise;
  return value === undefined ? null : fill(value);
}

export function withDerived<T>(record: T, fields: readonly FieldDef[]): T {
  const rules = fields.filter((field) => field.derive !== undefined);
  if (rules.length === 0 || !isRecord(record)) return record;
  const derived: Record<string, unknown> = { ...record };
  for (const field of rules) derived[field.name] = deriveValue(field, derived, { fields });
  return derived as T;
}
