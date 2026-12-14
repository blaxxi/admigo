import type { FieldDef } from "@admigo/core";
import { useMemo } from "react";
import { useWatch } from "react-hook-form";
import type { Control } from "react-hook-form";
import {
  CHOICE,
  fieldRules,
  PICKED,
  pickedFields,
  pickedNeeds,
  ruleFields,
  sourceNeeds,
  SUBJECT,
} from "@/entities/resource";
import type { Rule } from "@/entities/resource";
import type { FormSettings } from "@/shared/config";
import type { Branches } from "./form-branches";
import { usePicked } from "./use-picked";

type Values = Record<string, unknown>;
type Notice = NonNullable<FormSettings["notices"]>[number];
type Picked = ReturnType<typeof usePicked>;

export interface FormRules {
  readonly pickedNames: string[];
  readonly ruleNames: string[];
}

export function useFormRules(
  fields: readonly FieldDef[],
  notices: readonly Notice[] | undefined,
  submitRule: Rule | undefined,
): FormRules {
  const rules = useMemo(
    () => [
      ...fieldRules(fields),
      ...(notices ?? []).map((notice) => notice.when),
      ...(submitRule === undefined ? [] : [submitRule]),
    ],
    [fields, notices, submitRule],
  );
  const pickedNames = useMemo(() => pickedNeeds(fields, pickedFields(rules)), [fields, rules]);
  const ruleNames = useMemo(
    () => [
      ...new Set([
        ...ruleFields(rules),
        ...pickedNames,
        ...fields
          .filter((field) => pickedNames.includes(field.name))
          .flatMap((field) => sourceNeeds(field).watched),
      ]),
    ],
    [rules, pickedNames, fields],
  );
  return { pickedNames, ruleNames };
}

export interface RuleScope {
  readonly control: Control<Values>;
  readonly fields: readonly FieldDef[];
  readonly rules: FormRules;
  readonly record: Readonly<Values> | undefined;
  readonly scope: Readonly<Values> | undefined;
  readonly worked: Readonly<Values> | undefined;
  readonly branched: Branches;
}

export interface RuleContext {
  readonly values: Readonly<Values>;
  readonly picked: Picked;
}

export function useRuleContext({
  control,
  fields,
  rules,
  record,
  scope,
  worked,
  branched,
}: RuleScope): RuleContext {
  const ruled: unknown[] = useWatch({ control, name: rules.ruleNames });
  const ruleValues = useMemo(
    () => ({
      ...record,
      ...Object.fromEntries(rules.ruleNames.map((name, index) => [name, ruled[index]])),
      ...scope,
      [SUBJECT]: worked,
    }),
    [record, rules.ruleNames, ruled, worked, scope],
  );
  const picked = usePicked(fields, rules.pickedNames, ruleValues);
  const values = useMemo(
    () => ({ ...ruleValues, [PICKED]: picked, [CHOICE]: branched.chosen }),
    [ruleValues, picked, branched],
  );
  return { values, picked };
}

function watchedBy(field: FieldDef): readonly string[] {
  return [
    ...(field.money?.currencyField === undefined ? [] : [field.money.currencyField]),
    ...sourceNeeds(field).watched,
  ];
}

export function useSiblings(
  { control, fields, record, scope, worked }: Omit<RuleScope, "rules" | "branched">,
  picked: Picked,
): Readonly<Values> {
  const names = useMemo(() => [...new Set(fields.flatMap((field) => watchedBy(field)))], [fields]);
  const watched: unknown[] = useWatch({ control, name: names });
  return useMemo(
    () => ({
      ...record,
      ...Object.fromEntries(names.map((name, index) => [name, watched[index]])),
      ...scope,
      [SUBJECT]: worked,
      [PICKED]: picked,
    }),
    [record, names, watched, worked, picked, scope],
  );
}
