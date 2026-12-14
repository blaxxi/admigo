import type { FieldDef, ResourceDef } from "@admigo/core";
import type { Formatters, Labels } from "@/shared/i18n";
import { displayPhone, replacedText, webHref } from "@/shared/lib";
import type { CellKind } from "./cell-kind";
import { isoMoment, linkText } from "./field-roles";
import { prefixed, transformed } from "./field-rules";
import { moneyOf } from "./money";
import { numberStyle, numberText } from "./number-display";
import { periodUnit } from "./period";
import { plainText, vocabularyOf } from "./presentation";

type Row = Readonly<Record<string, unknown>>;

export interface CellTextContext {
  readonly def: ResourceDef;
  readonly format: Formatters;
  readonly label: Pick<Labels, "enumValue">;
  readonly now: Date;
  readonly digits?: number | undefined;
}

export interface DateTextOptions {
  readonly time: boolean;
  readonly relative?: boolean;
  readonly year?: boolean;
  readonly seconds?: boolean;
  readonly pattern?: string | undefined;
}

export function dateText(
  value: string,
  options: DateTextOptions,
  format: Formatters,
  now: Date,
): string {
  if (options.relative === true) return format.relative(value, now);
  const clock = { seconds: options.time && options.seconds === true };
  if (options.pattern !== undefined)
    return format.patterned(value, options.pattern, { time: options.time, ...clock });
  if (options.year === true)
    return options.time ? format.dateTime(value, clock) : format.date(value);
  return options.time ? format.listDateTime(value, now, clock) : format.listDate(value, now);
}

export function fieldDateOptions(field: FieldDef, time: boolean): DateTextOptions {
  return {
    time,
    year: field.dateStyle === "medium",
    seconds: field.timeStyle === "seconds",
    pattern: field.datePattern,
  };
}

export function enumText(
  def: ResourceDef,
  field: FieldDef,
  value: unknown,
  label: CellTextContext["label"],
): { readonly full: string; readonly short: string | undefined } {
  return {
    full: label.enumValue(def, field, typeof value === "number" ? value : String(value)),
    short: field.surfaces?.list?.enumLabels?.[String(value)],
  };
}

export function numberCellText(
  field: FieldDef,
  value: unknown,
  record: Row | undefined,
  ctx: {
    readonly def?: ResourceDef | undefined;
    readonly format: Formatters;
    readonly digits?: number | undefined;
  },
): string {
  if (typeof value !== "number") return String(value);
  const digits = field.fractionDigits ?? (field.unitField === undefined ? ctx.digits : undefined);
  return numberText(numberStyle(field, record, ctx.def), value, ctx.format, digits);
}

export type MoneyDigits = "list" | "summary" | "exact" | "record";

export function moneyCellText(
  field: FieldDef,
  record: Row,
  format: Formatters,
  digits: MoneyDigits = "list",
): string | undefined {
  const money = moneyOf(field, record, format.currency);
  if (money === undefined) return undefined;
  const zero = field.money?.zero;
  if (zero !== undefined && Number(money.amount) === 0) return zero;
  if (money.unit !== undefined) return `${format.number(money.amount)} ${money.unit}`;
  const summary =
    digits === "summary" || (digits === "record" && Math.abs(Number(money.amount)) < 1);
  return format.moneyIn(
    money.amount,
    money.currency,
    summary ? money.summary : digits === "list" ? money.digits : money.exact,
    money.sign,
  );
}

export function namedText(field: FieldDef, value: string, format: Formatters): string {
  const vocabulary = vocabularyOf(field);
  if (vocabulary === "locale") return format.language(value);
  if (vocabulary === "timeZone") return format.zone(value);
  return value;
}

export function codeText(field: FieldDef, value: unknown): string {
  return prefixed(field, transformed(field, replacedText(field, plainText(value))));
}

function plainCellText(
  field: FieldDef,
  value: unknown,
  format: Formatters,
  now: Date,
): string | undefined {
  const raw = plainText(value);
  if (webHref(raw) !== undefined) return linkText(raw);
  const moment = isoMoment(raw);
  if (moment !== undefined)
    return dateText(
      raw,
      fieldDateOptions(field, moment === "datetime" && field.format !== "date"),
      format,
      now,
    );
  return namedText(field, replacedText(field, raw), format);
}

export function cellText(
  kind: CellKind,
  field: FieldDef,
  record: Row,
  ctx: CellTextContext,
): string | undefined {
  const value = record[field.name];
  if (value === undefined || value === null || value === "") return undefined;
  const { def, format, now } = ctx;
  switch (kind) {
    case "id":
      return typeof value === "number" || typeof value === "string"
        ? prefixed(field, String(value))
        : undefined;
    case "year":
      return String(value);
    case "number":
      return field.format === "share" || field.format === "progress"
        ? undefined
        : numberCellText(field, value, record, ctx);
    case "money":
      return moneyCellText(field, record, format);
    case "status":
    case "tag": {
      const { full, short } = enumText(def, field, value, ctx.label);
      return short ?? full;
    }
    case "date": {
      const unit = periodUnit(field);
      return unit === undefined
        ? dateText(String(value), fieldDateOptions(field, false), format, now)
        : format.period(String(value), unit);
    }
    case "datetime":
      return dateText(
        String(value),
        { ...fieldDateOptions(field, true), relative: field.format === "relative" },
        format,
        now,
      );
    case "phone":
      return displayPhone(String(value), format.phoneCountry).text;
    case "code":
      return codeText(field, value);
    case "email":
      return plainText(value);
    case "longText":
      return namedText(field, replacedText(field, plainText(value)), format);
    case "url":
    case "color":
    case "custom":
    case "text":
      return plainCellText(field, value, format, now);
    default:
      return undefined;
  }
}
