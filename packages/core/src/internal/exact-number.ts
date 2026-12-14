import { exactOf } from "../primitives/exact.js";

const INTEGER = /^-?\d+$/;

export function isIntegerText(value: string): boolean {
  return INTEGER.test(value);
}

export function isMoneyAmount(value: unknown, minor: boolean): boolean {
  if (typeof value === "number")
    return minor ? Number.isSafeInteger(value) : Number.isFinite(value);
  if (typeof value !== "string") return false;
  return minor ? isIntegerText(value) : exactOf(value) !== undefined;
}

export function canonicalText(value: string): string | undefined {
  const amount = exactOf(value);
  if (amount === undefined) return undefined;
  const negative = amount.units < 0n;
  const digits = (negative ? -amount.units : amount.units)
    .toString()
    .padStart(amount.scale + 1, "0");
  const whole = digits.slice(0, digits.length - amount.scale);
  const fraction = digits.slice(digits.length - amount.scale);
  return `${negative ? "-" : ""}${whole}${fraction === "" ? "" : `.${fraction}`}`;
}

const ZERO = /^0(?:\.0*)?$/;

export function negated(value: unknown): unknown {
  if (typeof value === "number") return value === 0 ? 0 : -value;
  if (typeof value !== "string") return value;
  const text = canonicalText(value);
  if (text === undefined) return value;
  if (text.startsWith("-")) return text.slice(1);
  return ZERO.test(text) ? text : `-${text}`;
}
