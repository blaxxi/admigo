import { nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import type { Formatters } from "@/shared/i18n";
import { currencyCode } from "@/shared/lib";
import { numberRole } from "./field-roles";

export type NumberStyle =
  | { readonly kind: "grouped" }
  | { readonly kind: "plain" }
  | { readonly kind: "percent"; readonly scale: number }
  | {
      readonly kind: "duration";
      readonly ms: number;
      readonly precise: boolean;
      readonly spaced: boolean;
    }
  | { readonly kind: "unit"; readonly unit: string }
  | { readonly kind: "bytes" }
  | { readonly kind: "money"; readonly currency: string };

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const PERCENT = 100;
const PERCENT_DIGITS = 1;
const BYTE_STEP = 1000;
const SHARE_WORDS: ReadonlySet<string> = new Set(["share", "proportion", "fraction"]);
const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte", "petabyte"] as const;

const DURATION_UNITS: Readonly<Record<string, number>> = {
  ms: 1,
  s: SECOND_MS,
  sec: SECOND_MS,
  second: SECOND_MS,
  seconds: SECOND_MS,
  min: MINUTE_MS,
  minute: MINUTE_MS,
  minutes: MINUTE_MS,
  h: HOUR_MS,
  hour: HOUR_MS,
  hours: HOUR_MS,
  d: DAY_MS,
  day: DAY_MS,
  days: DAY_MS,
};

type Row = Readonly<Record<string, unknown>>;

function unitWord(def: ResourceDef | undefined, field: FieldDef, unit: string): string {
  const source = def?.fields.find((candidate) => candidate.name === field.unitField);
  return source?.enumLabels?.[unit] ?? unit;
}

export function numberStyle(field: FieldDef, record: Row = {}, def?: ResourceDef): NumberStyle {
  const own = field.unitField === undefined ? undefined : record[field.unitField];
  if (typeof own === "string" && own.trim() !== "") {
    const currency = currencyCode(own);
    return currency === undefined
      ? { kind: "unit", unit: unitWord(def, field, own.trim()) }
      : { kind: "money", currency };
  }
  const role = numberRole(field);
  if (role === "year" || role === "identifier") return { kind: "plain" };
  if (field.format === "percent") return { kind: "percent", scale: 1 };
  if (field.unit === "%") return { kind: "percent", scale: PERCENT };
  if (field.format === "duration")
    return {
      kind: "duration",
      ms: DURATION_UNITS[field.unit ?? "ms"] ?? 1,
      precise: field.durationStyle === "precise",
      spaced: field.durationSpaced === true,
    };
  if (field.format === "bytes") return { kind: "bytes" };
  if (field.unit !== undefined) return { kind: "unit", unit: field.unit };
  return readsAsPercent(field, record[field.name])
    ? { kind: "percent", scale: PERCENT }
    : { kind: "grouped" };
}

function readsAsPercent(field: FieldDef, value: unknown): boolean {
  return (
    field.format === undefined &&
    SHARE_WORDS.has(nameWords(field.name).at(-1) ?? "") &&
    typeof value === "number" &&
    value > 1 &&
    value <= PERCENT
  );
}

function bytesText(value: number, format: Pick<Formatters, "numberFormat">): string {
  const step = Math.min(
    BYTE_UNITS.length - 1,
    Math.max(0, Math.floor(Math.log(Math.abs(value)) / Math.log(BYTE_STEP))),
  );
  const unit = BYTE_UNITS[step] ?? "byte";
  return format
    .numberFormat({
      style: "unit",
      unit,
      unitDisplay: step === 0 ? "long" : "short",
      maximumFractionDigits: step === 0 ? 0 : 1,
    })
    .format(value / BYTE_STEP ** step);
}

export function numberText(
  style: NumberStyle,
  value: number,
  format: Pick<Formatters, "number" | "numberFormat" | "percent" | "duration" | "moneyIn">,
  digits?: number,
): string {
  switch (style.kind) {
    case "plain":
      return String(value);
    case "percent":
      return format.percent(value / style.scale, PERCENT_DIGITS);
    case "duration":
      return format.duration(value * style.ms, { precise: style.precise, spaced: style.spaced });
    case "unit":
      return `${format.number(value, digits)} ${style.unit}`;
    case "money":
      return format.moneyIn(value, style.currency);
    case "bytes":
      return bytesText(value, format);
    case "grouped":
      return format.number(value, digits);
    default: {
      const never: never = style;
      return never;
    }
  }
}

export function unitSuffix(field: FieldDef): string | undefined {
  if (field.format === "percent") return undefined;
  return field.unit;
}
