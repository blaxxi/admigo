import { evaluateRule, fillTemplate } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { get } from "es-toolkit/compat";

type Picker = NonNullable<FieldDef["picker"]>;
type Row = Readonly<Record<string, unknown>>;

export interface PickerEmpty {
  readonly title?: string;
  readonly description?: string;
}

export function optionLabel(
  picker: Picker | undefined,
  row: Row,
  fallback: string,
  fill: (template: string, row: Row) => string | undefined = fillTemplate,
): string {
  const base = (picker?.label === undefined ? undefined : fill(picker.label, row)) ?? fallback;
  const suffix = (picker?.labelWhen ?? [])
    .filter((rule) => evaluateRule(rule.when, { ...row }))
    .map((rule) => rule.suffix)
    .join("");
  return `${base}${suffix}`;
}

export function pickerEmpty(picker: Picker | undefined, searching: boolean): PickerEmpty {
  const copy = picker?.empty;
  if (!searching) {
    const title = copy?.title ?? copy?.text;
    return {
      ...(title === undefined ? {} : { title }),
      ...(copy?.description === undefined ? {} : { description: copy.description }),
    };
  }
  const filtered = copy?.filtered;
  return typeof filtered === "string" ? { title: filtered } : (filtered ?? {});
}

export function unavailableLabel(
  picker: Picker | undefined,
  record: unknown,
  value: string | number,
): string {
  const from = picker?.unavailable?.from;
  const rows: unknown = from === undefined ? undefined : get(record, from.path);
  const row: unknown = Array.isArray(rows)
    ? rows.find(
        (candidate: unknown) => String(get(candidate, from?.valueField ?? "id")) === String(value),
      )
    : undefined;
  if (typeof row !== "object" || row === null) return String(value);
  const shown: unknown = from?.labelField === undefined ? undefined : get(row, from.labelField);
  if (typeof shown === "string" || typeof shown === "number") return String(shown);
  return optionLabel(picker, { ...row }, String(value));
}
