import type { Writable } from "type-fest";
import type { FieldDef, Rule } from "../model/index.js";
import { ruleFields } from "../rules/evaluate.js";

export type FieldPatch = Partial<
  Pick<
    FieldDef,
    | "required"
    | "nullable"
    | "readOnly"
    | "constraints"
    | "enumValues"
    | "enumLabels"
    | "visibleWhen"
    | "disabledWhen"
    | "requiredWhen"
  >
>;

export interface RuntimeRules {
  readonly fields: Readonly<Record<string, FieldPatch>>;
  readonly dropped: readonly string[];
}

export interface MergedRules {
  readonly fields: readonly FieldDef[];
  readonly dropped: readonly string[];
}

const RULE_KEYS = ["visibleWhen", "disabledWhen", "requiredWhen"] as const;

function referencesUnknown(rule: Rule | undefined, known: ReadonlySet<string>): boolean {
  return rule !== undefined && ruleFields(rule).some((name) => !known.has(name));
}

function knownRules(
  name: string,
  patch: FieldPatch,
  known: ReadonlySet<string>,
): { readonly patch: FieldPatch; readonly dropped: readonly string[] } {
  const unknown = RULE_KEYS.filter((key) => referencesUnknown(patch[key], known));
  const kept: Writable<FieldPatch> = { ...patch };
  for (const key of unknown) delete kept[key];
  return {
    patch: kept,
    dropped: unknown.map((key) => `rules.${name}.${key}`),
  };
}

function patched(field: FieldDef, patch: FieldPatch): FieldDef {
  const constraints =
    patch.constraints === undefined
      ? field.constraints
      : { ...field.constraints, ...patch.constraints };
  return { ...field, ...patch, ...(constraints !== undefined && { constraints }) };
}

export function mergeRules(fields: readonly FieldDef[], rules: RuntimeRules): MergedRules {
  const known = new Set(fields.map((field) => field.name));
  const patches = new Map<string, FieldPatch>();
  const dropped = [...rules.dropped];
  for (const [name, patch] of Object.entries(rules.fields)) {
    if (!known.has(name)) {
      dropped.push(`rules.${name}`);
      continue;
    }
    const checked = knownRules(name, patch, known);
    patches.set(name, checked.patch);
    dropped.push(...checked.dropped);
  }
  const merged = fields.map((field) => {
    const patch = patches.get(field.name);
    return patch === undefined ? field : patched(field, patch);
  });
  return { fields: merged, dropped };
}
