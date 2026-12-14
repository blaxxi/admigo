import { isRecord } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { omit } from "es-toolkit";
import { get } from "es-toolkit/compat";
import { pickText } from "./pick-source";
import { optionLabel } from "./picker-copy";
import { holds } from "./form-rules";

type Row = Readonly<Record<string, unknown>>;
type Source = NonNullable<FieldDef["options"]>;

export interface SourceOption {
  readonly value: string | number;
  readonly label: string;
  readonly disabled: boolean;
  readonly hidden?: true;
  readonly row: Row;
  readonly item?: Row;
  readonly image?: string;
  readonly description?: string;
}

const ENVELOPES = ["data", "items", "results"] as const;

const EACH = "[]";

const parents = new WeakMap<Row, Row>();
const PARENT = "$parent";

function nestedRows(body: unknown, path: string): readonly Row[] {
  const steps = path.split(EACH).map((step) => step.replace(/^\./, ""));
  const found = steps.reduce<readonly { readonly value: unknown; readonly parent?: Row }[]>(
    (entries, step) =>
      entries.flatMap(({ value, parent }) => {
        const inner: unknown = step === "" ? value : get(value, step);
        const owner = step === "" ? parent : isRecord(value) ? value : parent;
        if (!Array.isArray(inner))
          return [{ value: inner, ...(parent === undefined ? {} : { parent }) }];
        return inner.map((item: unknown) => ({
          value: item,
          ...(owner === undefined ? {} : { parent: owner }),
        }));
      }),
    [{ value: body }],
  );
  return found.flatMap(({ value, parent }) => {
    if (!isRecord(value)) return [];
    if (parent !== undefined && parent !== value) parents.set(value, parent);
    return [value];
  });
}

function withParent(row: Row): Row {
  const parent = parents.get(row);
  return parent === undefined ? row : { ...row, [PARENT]: withParent(parent) };
}

export function rowsAt(body: unknown, path: string | undefined): readonly Row[] {
  if (path?.includes(EACH) === true) return nestedRows(body, path);
  const found: unknown = path === undefined ? body : get(body, path);
  if (Array.isArray(found)) return found.filter(isRecord);
  if (path === undefined && isRecord(found)) {
    for (const key of ENVELOPES) {
      const inner = found[key];
      if (Array.isArray(inner)) return inner.filter(isRecord);
    }
  }
  return [];
}

function scalar(value: unknown): value is string | number {
  return typeof value === "string" || typeof value === "number";
}

const FORM = "$form";

export function ruleOptions(
  source: Source,
  options: readonly SourceOption[],
  values?: Row,
): readonly SourceOption[] {
  const { disabledWhen, hiddenWhen } = source;
  if (disabledWhen === undefined && hiddenWhen === undefined) return options;
  return options.map((option) => {
    const context = { ...withParent(option.row), [FORM]: values ?? {} };
    return {
      ...omit(option, ["hidden"]),
      disabled: holds(disabledWhen, context),
      ...(holds(hiddenWhen, context) ? { hidden: true as const } : {}),
    };
  });
}

export function offeredOptions(
  options: readonly SourceOption[],
  held: readonly unknown[],
): readonly SourceOption[] {
  return options.filter(
    (option) =>
      option.hidden !== true || held.some((value) => String(value) === String(option.value)),
  );
}

export function sourceOptions(
  source: Source,
  rows: readonly Row[],
  idField = "id",
  picker?: FieldDef["picker"],
  itemFields?: readonly string[],
): readonly SourceOption[] {
  if (source.kind === "static")
    return ruleOptions(
      source,
      source.options.map((option) => ({
        value: option.value,
        label: option.label,
        disabled: false,
        row: { ...option },
      })),
    );
  const valueField = source.valueField ?? idField;
  const seen = new Set<string | number>();
  const built = rows.flatMap((row) => {
    const item = itemFields === undefined ? undefined : itemOf(row, itemFields);
    const value: unknown = item === undefined ? get(row, valueField) : itemKey(item);
    if (!scalar(value) || seen.has(value)) return [];
    seen.add(value);
    const read = withParent(row);
    const label = pickText(read, source.labelField);
    const image = pickText(read, source.imageField);
    const description = pickText(read, source.descriptionField);
    return [
      {
        value,
        label: optionLabel(picker, read, label === "" ? String(value) : label),
        disabled: false,
        row,
        ...(item === undefined ? {} : { item }),
        ...(image === "" ? {} : { image }),
        ...(description === "" ? {} : { description }),
      },
    ];
  });
  return ruleOptions(source, built);
}

export function itemOf(row: Row, fields: readonly string[]): Row {
  return Object.fromEntries(fields.flatMap((name) => (name in row ? [[name, row[name]]] : [])));
}

export function itemKey(item: Row): string {
  return JSON.stringify(item);
}

export function preselectedOptions(
  source: Source,
  options: readonly SourceOption[],
): readonly SourceOption[] {
  if (source.kind === "static") return [];
  const rule = source.preselectWhen;
  if (rule === undefined && source.preselect === undefined) return [];
  const chosen = options.filter(
    (option) =>
      !option.disabled &&
      option.hidden !== true &&
      (rule === undefined || evaluateRule(rule, { ...option.row })),
  );
  return source.preselect === "first" ? chosen.slice(0, 1) : chosen;
}
