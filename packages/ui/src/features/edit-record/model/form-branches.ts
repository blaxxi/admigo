import { isEmptyValue } from "@admigo/core/primitives";
import type { FormSettings } from "@/shared/config";

export type FormChoices = NonNullable<FormSettings["oneOf"]>;

export interface Branches {
  readonly hidden: ReadonlySet<string>;
  readonly required: readonly string[];
  readonly chosen: Readonly<Record<string, string | undefined>>;
}

type Values = Readonly<Record<string, unknown>>;

export function startChoices(groups: FormChoices, values: Values): readonly number[] {
  return groups.map((group) =>
    Math.max(
      0,
      group.options.findIndex((option) =>
        option.fields.some((name) => !isEmptyValue(values[name])),
      ),
    ),
  );
}

export function branches(groups: FormChoices, choices: readonly number[]): Branches {
  const chosen = groups.map((group, index) => group.options[choices[index] ?? 0]);
  const required = chosen.flatMap((option) => option?.fields ?? []);
  const hidden = groups.flatMap((group, index) =>
    group.options.flatMap((option, at) => (at === (choices[index] ?? 0) ? [] : option.fields)),
  );
  return {
    hidden: new Set(hidden.filter((name) => !required.includes(name))),
    required,
    chosen: Object.fromEntries(groups.map((group, index) => [group.label, chosen[index]?.label])),
  };
}

export function anchorOf(group: FormChoices[number], order: readonly string[]): string | undefined {
  const names = group.options.flatMap((option) => option.fields);
  return order.find((name) => names.includes(name));
}
