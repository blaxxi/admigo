import { evaluateRule, fillTemplate } from "@admigo/core";
import type { FieldDef, ResourceDef, TemplateOptions } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { pick } from "es-toolkit/object";

type Row = Readonly<Record<string, unknown>>;

export type Tone = NonNullable<FieldDef["tones"]>[number]["tone"];

function filled(value: unknown): value is string | number | boolean {
  return (
    (typeof value === "string" && value !== "") ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

export function toneOf(field: FieldDef, record: Row): Tone | undefined {
  return field.tones?.find((rule) => evaluateRule(rule.when, { ...record }))?.tone;
}

export type CellSurface = "list" | "record";

const SURFACE_DISPLAY = [
  "format",
  "unit",
  "fractionDigits",
  "durationStyle",
  "durationSpaced",
  "dateStyle",
  "timeStyle",
  "datePattern",
  "secondary",
] as const;

export function onSurface(field: FieldDef, surface: CellSurface): FieldDef {
  if (surface === "list") {
    const secondary = field.surfaces?.list?.secondary;
    return secondary === undefined ? field : { ...field, secondary };
  }
  const own = field.surfaces?.record;
  if (own === undefined) return field;
  const display = pick(own, [...SURFACE_DISPLAY]);
  return Object.keys(display).length === 0 ? field : { ...field, ...display };
}

export function secondaryTemplates(field: FieldDef): readonly string[] {
  return field.secondary === undefined ? [] : [field.secondary].flat();
}

export function secondaryLines(
  field: FieldDef,
  record: Row,
  format?: TemplateOptions["format"],
): readonly string[] {
  return secondaryTemplates(field).flatMap((template) => {
    const text = fillTemplate(template, record, {
      partial: true,
      ...(format !== undefined && { format }),
    });
    return text === undefined || text === "" ? [] : [text];
  });
}

const SINGLE = /^\{([^{}]+)\}$/;

export function secondaryTone(def: ResourceDef, template: string, record: Row): Tone | undefined {
  const name = template.match(SINGLE)?.[1];
  const shown = def.fields.find((candidate) => candidate.name === name);
  return shown === undefined ? undefined : toneOf(shown, record);
}

export function secondaryItems(
  def: ResourceDef,
  field: FieldDef,
  record: Row,
): readonly string[] | undefined {
  const name = typeof field.secondary === "string" ? field.secondary.match(SINGLE)?.[1] : undefined;
  const value = name === undefined ? undefined : get(record, name);
  if (!Array.isArray(value)) return undefined;
  const labels = def.fields.find((candidate) => candidate.name === name)?.items?.enumLabels;
  return value.filter(filled).map((item) => labels?.[String(item)] ?? String(item));
}

export function prefixed(field: FieldDef, text: string): string {
  return field.prefix === undefined ? text : `${field.prefix}${text}`;
}

export function transformed(field: FieldDef, text: string): string {
  switch (field.transform) {
    case "uppercase":
      return text.toLocaleUpperCase();
    case "lowercase":
      return text.toLocaleLowerCase();
    case "trim":
      return text.trim();
    case "negate":
    case undefined:
      return text;
    default: {
      const never: never = field.transform;
      return never;
    }
  }
}
