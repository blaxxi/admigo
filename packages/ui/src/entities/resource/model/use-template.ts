import { deriveValue, fillTemplate, fillTemplateParts } from "@admigo/core";
import type { FieldDef, ResourceDef, TemplateOptions, TemplatePart } from "@admigo/core";
import { useCallback, useMemo } from "react";
import { useFormat, useLabel } from "@/shared/i18n";
import type { Formatters, Labels } from "@/shared/i18n";
import { countryCode, countryName, replacedText, useMinute } from "@/shared/lib";
import { moneyOf } from "./money";
import { numberStyle, numberText } from "./number-display";

type Row = Readonly<Record<string, unknown>>;
type TemplateFormat = NonNullable<TemplateOptions["format"]>;
type TemplateValue = Parameters<TemplateFormat>[0];
type Style = NonNullable<TemplateValue["style"]>;

interface FillOptions {
  readonly def?: ResourceDef;
  readonly partial?: boolean;
}

export interface TemplateFill {
  (template: string, record: Row, options?: FillOptions): string | undefined;
}

export interface TemplatePartsFill {
  (template: string, record: Row, options?: FillOptions): readonly TemplatePart[] | undefined;
}

const TIME = /T\d/;
const PERCENT_DIGITS = 1;

function ownStyle(field: FieldDef | undefined): Style | undefined {
  switch (field?.type) {
    case "date":
    case "datetime":
      return "date";
    case "money":
      return "money";
    case "enum":
    case "boolean":
      return "label";
    default:
      return field?.enumLabels === undefined ? undefined : "label";
  }
}

const MEASURABLE: ReadonlySet<FieldDef["type"]> = new Set(["integer", "number", "json", "object"]);

function measured(field: FieldDef): boolean {
  return (
    MEASURABLE.has(field.type) &&
    (field.format !== undefined ||
      field.unit !== undefined ||
      field.unitField !== undefined ||
      field.fractionDigits !== undefined)
  );
}

const NUMERAL = /^-?\d+(?:\.\d+)?$/;

function numeric(value: TemplateValue["value"]): number | undefined {
  if (typeof value === "number") return value;
  return typeof value === "string" && NUMERAL.test(value.trim()) ? Number(value) : undefined;
}

function dateText(
  value: TemplateValue["value"],
  field: FieldDef | undefined,
  format: Formatters,
  now: Date,
  day: boolean,
  seconds: boolean,
): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (field?.format === "relative") return format.relative(value, now);
  if (field?.datePattern !== undefined && !day)
    return format.patterned(value, field.datePattern, {
      time: field.type === "datetime" && field.format !== "date",
      seconds: seconds || field.timeStyle === "seconds",
    });
  const time =
    !day &&
    (field === undefined
      ? typeof value === "string" && TIME.test(value)
      : field.type === "datetime" && field.format !== "date");
  if (!time) return format.date(value);
  return format.dateTime(value, { seconds: seconds || field?.timeStyle === "seconds" });
}

function styled(
  { value, style, field, values, seconds }: TemplateValue,
  def: ResourceDef | undefined,
  format: Formatters,
  label: Labels,
  now: Date,
): string | undefined {
  switch (style ?? ownStyle(field)) {
    case "label":
      if (field === undefined || def === undefined) return undefined;
      return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? label.enumValue(def, field, value)
        : undefined;
    case "date":
      return dateText(value, field, format, now, style === "date", seconds === true);
    case "time":
      return typeof value === "string" && TIME.test(value)
        ? format.clock(value, { seconds: seconds === true || field?.timeStyle === "seconds" })
        : undefined;
    case "relative":
      return typeof value === "string" || typeof value === "number"
        ? format.relative(value, now)
        : undefined;
    case "number":
      return typeof value === "number" ? format.number(value) : undefined;
    case "percent": {
      const number = numeric(value);
      return number === undefined
        ? undefined
        : format.percent(number, field?.fractionDigits ?? PERCENT_DIGITS);
    }
    case "duration": {
      const number = numeric(value);
      return number === undefined
        ? undefined
        : format.duration(number, { precise: true, spaced: true });
    }
    case "language":
      return typeof value === "string" ? format.language(value) : undefined;
    case "country": {
      const code = countryCode(value);
      return code === undefined ? undefined : countryName(format.locale, code);
    }
    case "money": {
      if (field === undefined) return typeof value === "number" ? format.money(value) : undefined;
      const money = moneyOf(field, { ...values, [field.name]: value }, format.currency);
      if (money === undefined) return undefined;
      if (Number(money.amount) === 0 && field.money?.zero !== undefined) return field.money.zero;
      return money.unit === undefined
        ? format.moneyIn(money.amount, money.currency, money.digits, money.sign)
        : `${format.number(money.amount)} ${money.unit}`;
    }
    case undefined: {
      const number = numeric(value);
      if (number !== undefined && field !== undefined && measured(field))
        return numberText(numberStyle(field, values, def), number, format, field.fractionDigits);
      return typeof value === "string" && field?.replace !== undefined
        ? replacedText(field, value)
        : undefined;
    }
  }
}

function useStyle(minute: number | undefined): (def: ResourceDef | undefined) => TemplateFormat {
  const format = useFormat();
  const label = useLabel();
  return useCallback(
    (def) => (value) =>
      styled(value, def, format, label, minute === undefined ? new Date() : new Date(minute)),
    [format, label, minute],
  );
}

export function useTemplateFormat(): (def: ResourceDef | undefined) => TemplateFormat {
  return useStyle(useMinute());
}

function formatted(record: Row, options: TemplateOptions, def: ResourceDef | undefined): Row {
  const derived = def?.fields.filter((field) => field.derive !== undefined) ?? [];
  return derived.reduce<Row>(
    (current, field) => ({ ...current, [field.name]: deriveValue(field, current, options) }),
    record,
  );
}

interface Templates {
  readonly fill: TemplateFill;
  readonly parts: TemplatePartsFill;
  readonly derive: (def: ResourceDef, field: FieldDef, record: Row) => unknown;
}

function useTemplates(minute: number | undefined): Templates {
  const style = useStyle(minute);
  return useMemo(() => {
    const options = (given: FillOptions | undefined): TemplateOptions => ({
      ...(given?.def === undefined ? {} : { fields: given.def.fields }),
      partial: given?.partial === true,
      format: style(given?.def),
    });
    return {
      fill: (template, record, given) => {
        const filled = options(given);
        return fillTemplate(template, formatted(record, filled, given?.def), filled);
      },
      parts: (template, record, given) => {
        const filled = options(given);
        return fillTemplateParts(template, formatted(record, filled, given?.def), filled);
      },
      derive: (def, field, record) =>
        deriveValue(field, record, { fields: def.fields, format: style(def) }),
    };
  }, [style]);
}

export function useTemplate(): TemplateFill {
  return useTemplates(useMinute()).fill;
}

export function useTemplateParts(): TemplatePartsFill {
  return useTemplates(useMinute()).parts;
}

export function useDerivedValue(): (def: ResourceDef, field: FieldDef, record: Row) => unknown {
  return useTemplates(useMinute()).derive;
}

const UNTIMED = -1;

export function useTimedTemplates(timed: boolean): Templates {
  const minute = useMinute((now) => (timed ? now : UNTIMED));
  return useTemplates(minute === UNTIMED ? undefined : minute);
}
