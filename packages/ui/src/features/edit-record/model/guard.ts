import { isRecord } from "@admigo/core/primitives";
import { AdminError, evaluateRule } from "@admigo/core";
import type { ActionDef, FieldDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { editedMoney } from "@/entities/resource";
import { addAmounts, amountText, exactAmount } from "@/shared/lib";
import type { Amount } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;
type Rule = NonNullable<ActionDef["visibleWhen"]>;
type Review = NonNullable<ActionDef["review"]>;
type Conflict = NonNullable<ActionDef["conflict"]>;
type ReviewValue = NonNullable<Review["values"]>[string];

export const FORM_KEY = "$form";
export const REVIEW_KEY = "$review";
export const FOUND_KEY = "$found";
const RECORD_KEY = "$record";
const NEGATIVE = "-";
const ALWAYS: Rule = { all: [] };
const ZERO: Amount = { units: 0n, scale: 0 };

export function isGuarded(action: ActionDef): boolean {
  return (
    action.review !== undefined ||
    action.idempotencyKey !== undefined ||
    action.conflict !== undefined ||
    action.lockAfterAmbiguous !== undefined
  );
}

export function idempotencyValue(key: ActionDef["idempotencyKey"]): string | undefined {
  return key === undefined
    ? undefined
    : `${key.prefix ?? ""}${crypto.randomUUID().replaceAll("-", "")}`;
}

export function isAmbiguous(error: unknown): boolean {
  return error instanceof AdminError && (error.delivery === "sent" || (error.status ?? 0) >= 500);
}

export function isConflict(error: unknown): boolean {
  return error instanceof AdminError && (error.kind === "conflict" || error.status === 409);
}

function term(scope: Row, path: string): Amount | undefined {
  const negative = path.startsWith(NEGATIVE);
  const amount = exactAmount(get(scope, negative ? path.slice(NEGATIVE.length) : path));
  if (amount === undefined) return undefined;
  return negative ? { units: -amount.units, scale: amount.scale } : amount;
}

function summed(scope: Row, value: ReviewValue): string | undefined {
  let total = ZERO;
  for (const path of value.sum) {
    const amount = term(scope, path);
    if (amount === undefined) return undefined;
    total = addAmounts(total, amount);
  }
  const shown = value.abs === true && total.units < 0n ? { ...total, units: -total.units } : total;
  return amountText(shown);
}

function fieldAt(path: string, record: readonly FieldDef[], body: readonly FieldDef[]) {
  const plain = path.startsWith(NEGATIVE) ? path.slice(NEGATIVE.length) : path;
  const [head = "", name = ""] = plain.split(".");
  if (head === FORM_KEY) return body.find((field) => field.name === name);
  if (head === RECORD_KEY) return record.find((field) => field.name === name);
  const own = record.find((field) => field.name === plain);
  if (own !== undefined || name === "") return own;
  return record.find((field) => field.name === head)?.fields?.find((field) => field.name === name);
}

function exactField(field: FieldDef, value: unknown, currency: string): FieldDef {
  const digits =
    field.money === undefined ? undefined : editedMoney(field, value, currency)?.digits;
  return digits === undefined || field.money === undefined
    ? field
    : { ...field, money: { ...field.money, fractionDigits: digits } };
}

function objectField(name: string, fields: readonly FieldDef[]): FieldDef {
  return {
    name,
    type: "object",
    label: name,
    nullable: true,
    readOnly: true,
    required: false,
    fields,
  };
}

export interface Reviewed {
  readonly values: Row;
  readonly fields: readonly FieldDef[];
}

export interface ReviewInput {
  readonly review: Review | undefined;
  readonly record: Row;
  readonly body: Row;
  readonly recordFields: readonly FieldDef[];
  readonly bodyFields: readonly FieldDef[];
  readonly currency: string;
  readonly found?: Row;
}

export function reviewed({
  review,
  record,
  body,
  recordFields,
  bodyFields,
  currency,
  found,
}: ReviewInput): Reviewed {
  const base: Row = { ...record, [RECORD_KEY]: record, [FORM_KEY]: body };
  const sums = Object.entries(review?.values ?? {}).flatMap(([name, value]) => {
    const total = summed(base, value);
    const like = value.sum.map((path) => fieldAt(path, recordFields, bodyFields)).find(Boolean);
    return total === undefined ? [] : [{ name, total, like }];
  });
  const digitsOf = (like: FieldDef) =>
    Math.max(
      0,
      ...sums.flatMap((sum) =>
        sum.like === like ? [editedMoney(like, sum.total, currency)?.digits ?? 0] : [],
      ),
    );
  const sumFields = sums.map(({ name, like }): FieldDef => {
    if (like === undefined) return objectField(name, []);
    const money =
      like.money === undefined ? {} : { money: { ...like.money, fractionDigits: digitsOf(like) } };
    return { ...like, name, ...money };
  });
  const exact = bodyFields.map((field) => exactField(field, body[field.name], currency));
  const foundFields = bodyFields.map((field) => exactField(field, found?.[field.name], currency));
  return {
    values: {
      ...base,
      [REVIEW_KEY]: Object.fromEntries(sums.map(({ name, total }) => [name, total])),
      ...(found === undefined ? {} : { [FOUND_KEY]: found }),
    },
    fields: [
      ...recordFields,
      objectField(RECORD_KEY, recordFields),
      objectField(FORM_KEY, exact),
      objectField(REVIEW_KEY, sumFields),
      objectField(FOUND_KEY, foundFields),
    ],
  };
}

export function holds(rule: Rule, values: Row): boolean {
  return evaluateRule(rule, { ...values });
}

type Check = NonNullable<Review["checks"]>[number];

export function failedCheck(review: Review | undefined, values: Row): Check | undefined {
  return review?.checks?.find((check) => holds(check.when, values));
}

export function reviewBody(review: Review | undefined, values: Row): string | undefined {
  return review?.bodyWhen?.find((entry) => holds(entry.when, values))?.text ?? review?.body;
}

export type ConflictOutcome =
  | { readonly kind: "found" }
  | { readonly kind: "mismatch"; readonly found: Row }
  | { readonly kind: "missing" };

function itemsOf(conflict: Conflict, answer: unknown): readonly Row[] {
  const list: unknown =
    conflict.items !== undefined
      ? get(answer, conflict.items)
      : Array.isArray(answer)
        ? answer
        : (get(answer, "items") ?? get(answer, "data"));
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

function same(left: unknown, right: unknown): boolean {
  return String(left ?? "") === String(right ?? "");
}

export function settleConflict(conflict: Conflict, answer: unknown, body: Row): ConflictOutcome {
  const found = itemsOf(conflict, answer).find(
    (item) => conflict.where === undefined || holds(conflict.where, { ...item, [FORM_KEY]: body }),
  );
  if (found === undefined) return { kind: "missing" };
  return conflict.match.every((name) => same(found[name], body[name]))
    ? { kind: "found" }
    : { kind: "mismatch", found };
}

export function lockedFields(
  fields: readonly FieldDef[],
  locked: readonly string[],
  hint: string | undefined,
): readonly FieldDef[] {
  if (locked.length === 0) return fields;
  return fields.map((field) =>
    locked.includes(field.name)
      ? { ...field, disabledWhen: ALWAYS, ...(hint === undefined ? {} : { description: hint }) }
      : field,
  );
}
