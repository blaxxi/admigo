import { useFormat } from "@/shared/i18n";
import {
  currencyDigits,
  exactAmount,
  listDigits,
  majorUnits,
  summaryDigits,
} from "@/shared/lib/format/money";
import type { MoneyInput, MoneyScale } from "@/shared/lib/format/money";

export type { MoneyScale };

export type ValueFormat = "number" | "money" | "percent" | "duration" | ((value: number) => string);

export type FormatValue = number | string;

function numeric(value: FormatValue): number {
  return typeof value === "number" ? value : Number(value);
}

export function useMajorUnits(
  format: ValueFormat | undefined,
  currency?: string,
  scale?: MoneyScale,
  exponent?: number,
): (value: FormatValue) => MoneyInput {
  const formats = useFormat();
  if (format !== "money") return (value) => (typeof value === "number" ? value : numeric(value));
  const code = currency ?? formats.currency;
  return (value) => majorUnits(value, scale, code, exponent);
}

export function useValueFormat(
  format: ValueFormat = "number",
  currency?: string,
  scale?: MoneyScale,
  exponent?: number,
  digits?: number,
): (value: FormatValue) => string {
  const formats = useFormat();
  const major = useMajorUnits(format, currency, scale, exponent);
  if (typeof format === "function") return (value) => format(numeric(value));
  switch (format) {
    case "money": {
      const code = currency ?? formats.currency;
      const base = digits ?? currencyDigits(code);
      return (value) => {
        const shown = major(value);
        const amount = exactAmount(shown);
        if (amount === undefined) return formats.moneyIn(shown, code);
        const places =
          digits === undefined ? listDigits(amount, base) : summaryDigits(amount, base, true);
        return formats.moneyIn(shown, code, places);
      };
    }
    case "percent":
      return (value) => formats.percent(numeric(value));
    case "duration":
      return (value) => formats.duration(numeric(value));
    default:
      return (value) => formats.number(numeric(value));
  }
}

export function useValueTick(
  format: ValueFormat = "number",
  currency?: string,
  scale?: MoneyScale,
  exponent?: number,
): (value: FormatValue) => string {
  const formats = useFormat();
  const major = useMajorUnits(format, currency, scale, exponent);
  if (typeof format === "function") return (value) => format(numeric(value));
  const style =
    format === "money"
      ? { style: "currency" as const, currency: currency ?? formats.currency }
      : format === "percent"
        ? { style: "percent" as const }
        : {};
  const compact = formats.numberFormat({
    notation: "compact",
    maximumFractionDigits: 1,
    ...style,
  });
  return format === "duration"
    ? (value) => formats.duration(numeric(value))
    : (value) => compact.format(major(value));
}
