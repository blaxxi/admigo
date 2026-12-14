import type { RuleOp, Sort } from "../model/index.js";
import { isIsoDateString } from "../internal/iso-date.js";
import { compilePattern } from "../internal/compile-pattern.js";
import { compareExact, exactOf } from "../primitives/exact.js";
import { isEmptyValue } from "../primitives/value.js";

const RELATIVE = /^now(?:([+-])(\d+)([mhd]))?$/;
const UNIT_MS: Readonly<Record<string, number>> = { m: 60_000, h: 3_600_000, d: 86_400_000 };
const collator = new Intl.Collator(undefined, { numeric: true });

export function relativeMoment(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = RELATIVE.exec(value);
  if (match === null) return undefined;
  const [, sign, amount, unit] = match;
  const offset = amount === undefined ? 0 : Number(amount) * (UNIT_MS[unit ?? ""] ?? 0);
  return Date.now() + (sign === "-" ? -offset : offset);
}

function momentOf(value: unknown): number | undefined {
  return isIsoDateString(value) ? new Date(value).getTime() : undefined;
}

function compare(left: unknown, right: unknown): number | undefined {
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "boolean" && typeof right === "boolean") return Number(left) - Number(right);
  if (isEmptyValue(left) || isEmptyValue(right)) return undefined;
  const a = exactOf(left);
  const b = exactOf(right);
  if (a !== undefined && b !== undefined) return compareExact(a, b);
  const from = momentOf(left);
  const to = relativeMoment(right) ?? momentOf(right);
  if (from !== undefined && to !== undefined) return from - to;
  const plain = [a, b, from, to].every((read) => read === undefined);
  return plain && typeof left === "string" && typeof right === "string"
    ? collator.compare(left, right)
    : undefined;
}

function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  const texts = [left, right].filter((value) => typeof value === "string").length;
  if (texts === 2) return momentOf(left) !== undefined && momentOf(left) === momentOf(right);
  return texts === 1 && compare(left, right) === 0;
}

function within(value: unknown, list: unknown): boolean {
  return Array.isArray(list) && list.some((item) => equal(value, item));
}

export function meets(op: RuleOp, actual: unknown, expected: unknown): boolean {
  switch (op) {
    case "eq":
      return equal(actual, expected);
    case "neq":
      return !equal(actual, expected);
    case "in":
      return within(actual, expected);
    case "notIn":
      return Array.isArray(expected) && !within(actual, expected);
    case "empty":
      return isEmptyValue(actual);
    case "notEmpty":
    case "some":
      return !isEmptyValue(actual);
    case "startsWith":
      return (
        typeof actual === "string" && typeof expected === "string" && actual.startsWith(expected)
      );
    case "matches": {
      const pattern = typeof expected === "string" ? compilePattern(expected) : undefined;
      return typeof actual === "string" && pattern !== undefined && pattern.test(actual);
    }
    case "gt":
      return (compare(actual, expected) ?? Number.NaN) > 0;
    case "gte":
      return (compare(actual, expected) ?? Number.NaN) >= 0;
    case "lt":
      return (compare(actual, expected) ?? Number.NaN) < 0;
    case "lte":
      return (compare(actual, expected) ?? Number.NaN) <= 0;
  }
}

export function textsOf(value: unknown): readonly string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [String(value)];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(textsOf) : [];
}

function order(left: unknown, right: unknown): number {
  return (
    compare(left, right) ?? collator.compare(textsOf(left).join(" "), textsOf(right).join(" "))
  );
}

type Row = Readonly<Record<string, unknown>>;

export function compareRows(sort: readonly Sort[]): (left: Row, right: Row) => number {
  return (left, right) => {
    for (const { field, dir } of sort) {
      const a = left[field];
      const b = right[field];
      if (isEmptyValue(a) !== isEmptyValue(b)) return isEmptyValue(a) ? 1 : -1;
      const step = isEmptyValue(a) ? 0 : order(a, b);
      if (step !== 0) return dir === "asc" ? step : -step;
    }
    return 0;
  };
}
