import NumberFlow from "@number-flow/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useFormat } from "@/shared/i18n";
import { amountPlaces, currencyDigits, exactAmount, summaryDigits } from "@/shared/lib";
import type { NumberFormat } from "@/shared/lib";

export type NumberKind = "number" | "money" | "decimal";

export interface NumberShape {
  readonly kind?: NumberKind;
  readonly currency?: string;
  readonly digits?: number;
}

export interface FlowNumberProps extends NumberShape {
  readonly value: number;
  readonly className?: string;
}

const WHOLE_MONEY_FROM = 1000;
const DECIMALS = 2;
const MOST_DIGITS = 20;
const FLOAT_PRECISION = 12;
const SPACE = /^\s$/u;
const GROUPED = 10_000;
const WIDE_GROUPS = "[&_number-flow-react::part(group)]:min-w-[0.25em]";

export function flowGroups(numbers: NumberFormat): string | undefined {
  const spaced = numbers
    .formatToParts(GROUPED)
    .some((part) => part.type === "group" && SPACE.test(part.value));
  return spaced ? WIDE_GROUPS : undefined;
}

function places(value: number, base: number, fixed: boolean): number {
  const amount = exactAmount(value);
  return amount === undefined ? base : summaryDigits(amount, base, fixed);
}

function exactPlaces(value: number): number {
  const amount = exactAmount(Number(value.toPrecision(FLOAT_PRECISION)));
  return amount === undefined ? 0 : Math.min(amountPlaces(amount), MOST_DIGITS);
}

function numberOptions(value: number, shape: NumberShape, fallback: string) {
  const { kind = "number", digits } = shape;
  if (kind === "money") {
    const currency = shape.currency ?? fallback;
    const base = digits ?? currencyDigits(currency);
    return {
      style: "currency" as const,
      currency,
      maximumFractionDigits:
        Math.abs(value) >= WHOLE_MONEY_FROM ? 0 : places(value, base, digits !== undefined),
    };
  }
  if (kind === "decimal") {
    const base = digits ?? DECIMALS;
    return { maximumFractionDigits: places(value, base, digits !== undefined) };
  }
  return { maximumFractionDigits: digits ?? 0 };
}

export function useFlowText(): (value: number, shape?: NumberKind | NumberShape) => string {
  const format = useFormat();
  return (value, shape = "number") => {
    const own = typeof shape === "string" ? { kind: shape } : shape;
    return format.numberFormat(numberOptions(value, own, format.currency)).format(value);
  };
}

export function FlowNumber({ value, className, ...shape }: FlowNumberProps): ReactElement {
  const format = useFormat();
  const options = numberOptions(value, shape, format.currency);
  const numbers = format.numberFormat(options);
  const rounded = exactPlaces(value) > options.maximumFractionDigits;
  const spoken = rounded
    ? format.numberFormat({ ...options, maximumFractionDigits: exactPlaces(value) })
    : numbers;
  const { locale, useGrouping } = numbers.resolvedOptions();
  return (
    <data value={String(value)} className={cn("tabular-nums", flowGroups(numbers), className)}>
      <span className="sr-only">{spoken.format(value)}</span>
      <NumberFlow
        aria-hidden
        value={value}
        locales={locale}
        format={{ ...options, useGrouping }}
        willChange={false}
      />
    </data>
  );
}
