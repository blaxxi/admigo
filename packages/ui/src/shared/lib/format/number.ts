import { trueMinus } from "./money";
import type { MoneyInput } from "./money";
import { numberFormat } from "./number-format";
import type { NumberFormat } from "./number-format";

const SECOND = 1000;
const UNITS = [
  { unit: "day", ms: 86_400_000 },
  { unit: "hour", ms: 3_600_000 },
  { unit: "minute", ms: 60_000 },
  { unit: "second", ms: SECOND },
] as const;
const MAX_UNITS = 2;
const MINUTE = 60 * SECOND;
const PRECISE_DIGITS = 1;

const MAX_FRACTION_DIGITS = 3;
const COMPACT_FROM = 100_000;
const COMPACT_DIGITS = 1;

export interface NumberOptions {
  readonly grouping?: boolean;
}

export function numberFormatter(
  language: string,
  { grouping }: NumberOptions = {},
): (value: MoneyInput, digits?: number) => string {
  const useGrouping = grouping === false ? false : undefined;
  const format = numberFormat(language, { useGrouping });
  const fixed = new Map<number, NumberFormat>();
  const formatOf = (digits: number) => {
    const known = fixed.get(digits);
    if (known !== undefined) return known;
    const made = numberFormat(language, {
      useGrouping,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    fixed.set(digits, made);
    return made;
  };
  return (value, digits) =>
    trueMinus((digits === undefined ? format : formatOf(digits)).format(value));
}

export function countFormatter(
  language: string,
  options: NumberOptions = {},
): (value: number) => string {
  const exact = numberFormatter(language, options);
  const compact = numberFormat(language, {
    notation: "compact",
    maximumFractionDigits: COMPACT_DIGITS,
  });
  return (value) =>
    Math.abs(value) < COMPACT_FROM ? exact(value) : trueMinus(compact.format(value));
}

function decimalsOf(value: number): number {
  if (Number.isInteger(value)) return 0;
  const text = value.toString();
  const exponent = text.indexOf("e-");
  if (exponent !== -1) return MAX_FRACTION_DIGITS;
  return text.length - text.indexOf(".") - 1;
}

export function fractionDigits(values: readonly unknown[]): number | undefined {
  const numbers = values.filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  if (numbers.length === 0) return undefined;
  return Math.min(MAX_FRACTION_DIGITS, Math.max(...numbers.map(decimalsOf)));
}

const PERCENT_DIGITS = 1;

export function percentFormatter(
  language: string,
  { grouping }: NumberOptions = {},
): (share: number, digits?: number) => string {
  const useGrouping = grouping === false ? false : undefined;
  const fixed = numberFormat(language, {
    useGrouping,
    style: "percent",
    minimumFractionDigits: PERCENT_DIGITS,
    maximumFractionDigits: PERCENT_DIGITS,
  });
  const trimmed = new Map<number, NumberFormat>();
  const trimmedOf = (digits: number) => {
    const known = trimmed.get(digits);
    if (known !== undefined) return known;
    const made = numberFormat(language, {
      useGrouping,
      style: "percent",
      maximumFractionDigits: digits,
    });
    trimmed.set(digits, made);
    return made;
  };
  return (share, digits) =>
    trueMinus((digits === undefined ? fixed : trimmedOf(digits)).format(share));
}

export interface DurationOptions {
  readonly precise?: boolean;
  readonly spaced?: boolean;
}

function spacedText(format: NumberFormat, value: number): string {
  return format
    .formatToParts(value)
    .map((part, index, parts) => {
      const before = parts[index - 1];
      const joins =
        before !== undefined &&
        before.type !== "literal" &&
        part.type !== "literal" &&
        (part.type === "unit") !== (before.type === "unit");
      return joins ? ` ${part.value}` : part.value;
    })
    .join("");
}

export function durationFormatter(
  language: string,
): (ms: number, options?: DurationOptions) => string {
  const formats = UNITS.map(
    ({ unit, ms }) =>
      [ms, numberFormat(language, { style: "unit", unit, unitDisplay: "narrow" })] as const,
  );
  const millis = numberFormat(language, {
    style: "unit",
    unit: "millisecond",
    unitDisplay: "narrow",
    maximumFractionDigits: 0,
  });
  const seconds = numberFormat(language, {
    style: "unit",
    unit: "second",
    unitDisplay: "narrow",
    minimumFractionDigits: PRECISE_DIGITS,
    maximumFractionDigits: PRECISE_DIGITS,
  });
  return (value, options = {}) => {
    const text = (format: NumberFormat, amount: number) =>
      options.spaced === true ? spacedText(format, amount) : format.format(amount);
    if (value > 0 && value < SECOND) return text(millis, value);
    if (options.precise === true && value === 0) return text(millis, value);
    if (options.precise === true && value >= 0 && value < MINUTE)
      return text(seconds, value / SECOND);
    let rest = Math.max(0, Math.round(value / SECOND) * SECOND);
    const parts: string[] = [];
    for (const [ms, format] of formats) {
      if (parts.length === MAX_UNITS) break;
      const count = Math.floor(rest / ms);
      if (count === 0 && parts.length === 0) continue;
      rest -= count * ms;
      if (count > 0) parts.push(text(format, count));
    }
    const last = formats.at(-1)?.[1];
    if (parts.length > 0) return parts.join(" ");
    return last === undefined ? "" : text(last, 0);
  };
}
