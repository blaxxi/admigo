import { z } from "zod";
import type { FieldConstraints, FieldDef } from "../model/index.js";
import { compilePattern } from "../internal/compile-pattern.js";
import { isIntegerText } from "../internal/exact-number.js";
import { compareExact, exactOf } from "../primitives/exact.js";
import type { Exact } from "../primitives/exact.js";
import { customIssueParams } from "./issues.js";

const TYPED = /^[+-]?\d*(?:\.(\d*))?$/;
const DIGIT = /\d/;
const PROBE_DIGITS = 40;

type Refinement = z.core.$RefinementCtx<string>;

function report(ctx: Refinement, code: string, params: Record<string, string | number> = {}) {
  ctx.addIssue({ code: "custom", params: { ...customIssueParams(code), ...params } });
}

function typedPlaces(field: FieldDef): number | undefined {
  const money = field.money;
  return money?.scale === "minor"
    ? (money.exponent ?? money.fractionDigits)
    : money?.fractionDigits;
}

function signed(c: FieldConstraints, pattern: RegExp | undefined): boolean {
  if (c.minimum !== undefined && c.minimum >= 0) return false;
  if (c.exclusiveMinimum !== undefined && c.exclusiveMinimum >= -1) return false;
  return pattern === undefined || !pattern.test("1") || pattern.test("-1");
}

function maxDigits(pattern: RegExp | undefined): number | undefined {
  if (pattern === undefined || pattern.test("9".repeat(PROBE_DIGITS))) return undefined;
  let longest = 0;
  for (let digits = 1; digits < PROBE_DIGITS; digits += 1)
    if (pattern.test("9".repeat(digits))) longest = digits;
  return longest === 0 ? undefined : longest;
}

function digitsOf(amount: Exact): number {
  const units = amount.units < 0n ? -amount.units : amount.units;
  return Math.max(units.toString().length - amount.scale, 1);
}

function beyond(amount: Exact, limit: number | undefined, inclusive: boolean, above: boolean) {
  const bound = limit === undefined ? undefined : exactOf(limit);
  if (bound === undefined) return false;
  const diff = compareExact(amount, bound);
  if (above) return inclusive ? diff > 0 : diff >= 0;
  return inclusive ? diff < 0 : diff <= 0;
}

function typedIssue(field: FieldDef, value: string, ctx: Refinement): void {
  const match = TYPED.exec(value.trim());
  const places = typedPlaces(field);
  const fraction = match?.[1];
  if (
    match !== null &&
    DIGIT.test(value) &&
    places !== undefined &&
    (fraction?.length ?? 0) > places
  )
    return report(ctx, "precision", { digits: places });
  report(ctx, "format", { format: "money" });
}

export function moneyTextSchema(field: FieldDef, c: FieldConstraints): z.ZodType {
  const minor = field.money?.scale === "minor";
  const pattern = c.pattern === undefined ? undefined : compilePattern(c.pattern);
  const longest = maxDigits(pattern);
  const mayBeNegative = signed(c, pattern);
  return z.string().superRefine((value, ctx) => {
    const amount = minor && !isIntegerText(value) ? undefined : exactOf(value);
    if (amount === undefined) return typedIssue(field, value, ctx);
    if (amount.units < 0n && !mayBeNegative) return report(ctx, "negative");
    if (
      (longest !== undefined && digitsOf(amount) > longest) ||
      beyond(amount, c.maximum, true, true) ||
      beyond(amount, c.exclusiveMaximum, false, true)
    )
      return report(ctx, "tooLarge");
    if (beyond(amount, c.minimum, true, false))
      return report(ctx, "minimum", { limit: c.minimum ?? 0 });
    if (beyond(amount, c.exclusiveMinimum, false, false))
      return report(ctx, "exclusiveMinimum", { limit: c.exclusiveMinimum ?? 0 });
    if (pattern !== undefined && !pattern.test(value)) report(ctx, "pattern");
  });
}
