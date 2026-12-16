import { exactOf } from "@admigo/core/primitives";
import { once } from "es-toolkit";
import { numberFormat } from "./number-format";
import type { NumberFormat } from "./number-format";

export type MoneyInput = number | Intl.StringNumericLiteral;

export type MoneyScale = "minor" | "decimal";

export type MoneySign = "auto" | "always";

export interface MoneyUnit {
  readonly scale?: MoneyScale | undefined;
  readonly exponent?: number | undefined;
}

export interface Amount {
  readonly units: bigint;
  readonly scale: number;
}

export type TypedAmount =
  | { readonly units: bigint; readonly scale: number }
  | { readonly empty: true }
  | { readonly text: string };

const INTEGER = /^-?\d+$/;
const TYPED = /^([+-])?(\d*)(?:\.(\d*))?$/;
const SPACES = /[\s\u00a0\u202f']/gu;
const RATIO_DIGITS = 12;

const CURRENCY = /^[A-Z]{3}$/;
const currencies = once(() => new Set(Intl.supportedValuesOf("currency")));

export function currencyCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const code = value.trim().toUpperCase();
  return CURRENCY.test(code) && currencies().has(code) ? code : undefined;
}

const WELL_FORMED_CURRENCY = /^[A-Za-z]{3}$/;
const PLAIN_DIGITS = 2;

export function currencyDigits(currency: string): number {
  if (!WELL_FORMED_CURRENCY.test(currency)) return PLAIN_DIGITS;
  return (
    numberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ??
    PLAIN_DIGITS
  );
}

export function exactAmount(value: unknown): Amount | undefined {
  if (typeof value === "bigint") return { units: value, scale: 0 };
  return exactOf(typeof value === "string" ? value.trim() : value);
}

function isInteger(value: unknown): boolean {
  if (typeof value === "number") return Number.isSafeInteger(value);
  return typeof value === "bigint" || (typeof value === "string" && INTEGER.test(value.trim()));
}

export function minorExponent(unit: MoneyUnit, currency: string): number {
  return unit.exponent ?? currencyDigits(currency);
}

export function majorAmount(value: unknown, unit: MoneyUnit, currency: string): Amount | undefined {
  if (unit.scale !== "minor") return exactAmount(value);
  if (!isInteger(value)) return undefined;
  const amount = exactAmount(value);
  return amount === undefined
    ? undefined
    : { units: amount.units, scale: amount.scale + minorExponent(unit, currency) };
}

function trimmed({ units, scale }: Amount): Amount {
  let shown = { units, scale };
  while (shown.scale > 0 && shown.units % 10n === 0n)
    shown = { units: shown.units / 10n, scale: shown.scale - 1 };
  return shown;
}

function absolute(units: bigint): bigint {
  return units < 0n ? -units : units;
}

export function amountText(amount: Amount): Intl.StringNumericLiteral {
  const { units, scale } = trimmed(amount);
  const digits = absolute(units)
    .toString()
    .padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  const text = `${units < 0n ? "-" : ""}${whole}${fraction === "" ? "" : `.${fraction}`}`;
  return text as Intl.StringNumericLiteral;
}

export function amountPlaces(amount: Amount): number {
  return trimmed(amount).scale;
}

function aligned(left: Amount, right: Amount): readonly [bigint, bigint, number] {
  const scale = Math.max(left.scale, right.scale);
  return [
    left.units * 10n ** BigInt(scale - left.scale),
    right.units * 10n ** BigInt(scale - right.scale),
    scale,
  ];
}

export function addAmounts(left: Amount, right: Amount): Amount {
  const [a, b, scale] = aligned(left, right);
  return { units: a + b, scale };
}

export function subtractAmounts(left: Amount, right: Amount): Amount {
  const [a, b, scale] = aligned(left, right);
  return { units: a - b, scale };
}

export function changeRatio(current: Amount, previous: Amount): number | undefined {
  if (previous.units === 0n) return undefined;
  const [now, before] = aligned(current, previous);
  const ratio = ((now - before) * 10n ** BigInt(RATIO_DIGITS)) / absolute(before);
  return Number(amountText({ units: ratio, scale: RATIO_DIGITS }));
}

export function amountNumber(amount: Amount): number {
  return Number(amountText(amount));
}

export function listDigits(amount: Amount, digits: number, fixed = false): number {
  const units = absolute(amount.units);
  const unit = 10n ** BigInt(Math.max(amount.scale - digits, 0));
  const shown = fixed ? units * 2n >= unit : units >= unit;
  return units !== 0n && amount.scale > digits && !shown ? amountPlaces(amount) : digits;
}

const SIGNIFICANT_DIGITS = 2;

function wholeDigits(units: bigint): number {
  return absolute(units).toString().length;
}

export function summaryDigits(amount: Amount, digits: number, fixed = false): number {
  const shown = trimmed(amount);
  const units = absolute(shown.units);
  const one = 10n ** BigInt(shown.scale);
  if (units === 0n || units >= one) return digits;
  const kept = shown.scale <= digits || units >= 10n ** BigInt(shown.scale - digits);
  if (fixed && kept) return digits;
  const significant = shown.scale - wholeDigits(units) + SIGNIFICANT_DIGITS;
  return Math.max(digits, Math.min(significant, shown.scale));
}

export function exactDigits(amount: Amount, digits: number): number {
  return Math.max(digits, amountPlaces(amount));
}

export function majorUnits(
  value: number | string,
  scale: MoneyScale | undefined,
  currency: string,
  exponent?: number,
): MoneyInput {
  if (scale !== "minor" && typeof value === "number") return value;
  const amount = majorAmount(value, { scale, exponent }, currency);
  if (amount !== undefined) return amountText(amount);
  return typeof value === "number" ? value : Number.NaN;
}

function separators(locale: string): { readonly decimal: string; readonly group: string } {
  const parts = numberFormat(locale).formatToParts(1234.5);
  return {
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
    group: parts.find((part) => part.type === "group")?.value ?? ",",
  };
}

export function typedAmount(text: string, locale: string, places: number | undefined): TypedAmount {
  const { decimal, group } = separators(locale);
  const plain = text.replace(SPACES, "");
  if (plain === "") return { empty: true };
  const normal = plain
    .replaceAll(group === decimal ? "" : group, "")
    .replaceAll(decimal === "," ? "." : "\u0000", "")
    .replace(decimal, ".");
  const match = TYPED.exec(normal);
  const [, sign, whole = "", fraction = ""] = match ?? [];
  if (match === null || (whole === "" && fraction === "")) return { text: normal };
  if (places !== undefined && fraction.length > places) return { text: normal };
  const scale = places ?? fraction.length;
  const units = BigInt(`${whole || "0"}${fraction.padEnd(scale, "0")}`);
  return { units: sign === "-" ? -units : units, scale };
}

export interface MoneyParts {
  readonly whole: string;
  readonly fraction: string;
  readonly suffix: string;
}

const HYPHEN_MINUS = "-";
const TRUE_MINUS = "\u2212";
const FRACTION_PARTS: ReadonlySet<Intl.NumberFormatPartTypes> = new Set(["decimal", "fraction"]);

export function trueMinus(text: string): string {
  return text.replaceAll(HYPHEN_MINUS, TRUE_MINUS);
}

export interface MoneyOptions {
  readonly display?: "symbol" | "narrowSymbol" | "code" | "name";
  readonly grouping?: boolean;
  readonly digits?: number;
  readonly sign?: MoneySign;
}

function codedFormat(
  language: string,
  code: string,
  options: Intl.NumberFormatOptions,
): NumberFormat {
  const plain = numberFormat(language, options);
  const formatToParts = (value: Parameters<NumberFormat["format"]>[0]) => [
    ...plain.formatToParts(value),
    { type: "literal" as const, value: " " },
    { type: "currency" as const, value: code },
  ];
  return {
    format: (value) => `${plain.format(value)} ${code}`,
    formatToParts,
    formatRange: (start, end) => `${plain.formatRange(start, end)} ${code}`,
    resolvedOptions: () => plain.resolvedOptions(),
  };
}

function currencyFormat(
  language: string,
  currency: string,
  { display, grouping, digits, sign }: MoneyOptions = {},
): NumberFormat {
  const shared = {
    useGrouping: grouping === false ? false : undefined,
    ...(sign === "always" ? { signDisplay: "exceptZero" as const } : {}),
  };
  if (!WELL_FORMED_CURRENCY.test(currency)) {
    const places = digits ?? PLAIN_DIGITS;
    return codedFormat(language, currency, {
      ...shared,
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    });
  }
  return numberFormat(language, {
    style: "currency",
    currency,
    currencyDisplay: display,
    ...shared,
    ...(digits === undefined
      ? {}
      : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  });
}

export function moneyFormatter(
  language: string,
  currency: string,
  options: MoneyOptions = {},
): (value: MoneyInput) => string {
  const format = currencyFormat(language, currency, options);
  return (value) => trueMinus(format.format(value));
}

export function moneyParts(
  language: string,
  currency: string,
  value: MoneyInput,
  options: MoneyOptions = {},
): MoneyParts {
  const parts = currencyFormat(language, currency, options).formatToParts(value);
  const join = (list: readonly Intl.NumberFormatPart[]) =>
    trueMinus(list.map((part) => part.value).join(""));
  const start = parts.findIndex((part) => FRACTION_PARTS.has(part.type));
  if (start === -1) return { whole: join(parts), fraction: "", suffix: "" };
  const end = parts.findLastIndex((part) => FRACTION_PARTS.has(part.type)) + 1;
  return {
    whole: join(parts.slice(0, start)),
    fraction: join(parts.slice(start, end)),
    suffix: join(parts.slice(end)),
  };
}
