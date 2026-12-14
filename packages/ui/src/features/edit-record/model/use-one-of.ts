import type { FieldDef } from "@admigo/core";
import { useMemo, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { anchorOf, branches, startChoices } from "./form-branches";
import type { Branches, FormChoices } from "./form-branches";

type Values = Record<string, unknown>;

export interface OneOf {
  readonly groups: FormChoices;
  readonly choices: readonly number[];
  readonly branched: Branches;
  readonly anchors: ReadonlyMap<string, number>;
  readonly choose: (form: UseFormReturn<Values, Branches>, index: number, next: number) => void;
}

const NO_GROUPS: FormChoices = [];

export function useOneOf(
  declared: FormChoices | undefined,
  fields: readonly FieldDef[],
  startValues: Values,
): OneOf {
  const groups = declared ?? NO_GROUPS;
  const [choices, setChoices] = useState(() => startChoices(groups, startValues));
  const branched = useMemo(() => branches(groups, choices), [groups, choices]);
  const anchors = useMemo(
    () =>
      new Map(
        groups.flatMap((group, index) => {
          const anchor = anchorOf(
            group,
            fields.map((field) => field.name),
          );
          return anchor === undefined ? [] : [[anchor, index] as const];
        }),
      ),
    [groups, fields],
  );
  const choose = (form: UseFormReturn<Values, Branches>, index: number, next: number) => {
    const current = choices[index] ?? 0;
    if (next < 0 || next === current) return;
    for (const name of groups[index]?.options[current]?.fields ?? []) {
      form.setValue(name, null, { shouldDirty: true });
      form.clearErrors(name);
    }
    setChoices((all) => all.map((choice, at) => (at === index ? next : choice)));
  };
  return { groups, choices, branched, anchors, choose };
}
