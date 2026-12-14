import type { FieldDef } from "@admigo/core";
import {
  amountText,
  currencyCode,
  currencyDigits,
  exactAmount,
  exactDigits,
  listDigits,
  majorAmount,
  summaryDigits,
} from "@/shared/lib";
import type { MoneyInput, MoneySign, TypedAmount } from "@/shared/lib";

export interface MoneyValue {
  readonly amount: MoneyInput;
  readonly currency: string;
  readonly digits: number;
  readonly exact: number;
  readonly summary: number;
  readonly sign?: MoneySign;
  readonly unit?: string;
}

type Row = Readonly<Record<string, unknown>>;

function rowUnit(field: FieldDef, record: Row): string | undefined {
  const name = field.money?.currencyField;
  const own = name === undefined ? undefined : record[name];
  return typeof own === "string" && own.trim() !== "" && currencyCode(own) === undefined
    ? own.trim()
    : undefined;
}

export function moneyCurrency(field: FieldDef, record: Row, fallback: string): string {
  const meta = field.money;
  const own =
    meta?.currencyField === undefined ? undefined : currencyCode(record[meta.currencyField]);
  return own ?? meta?.currency ?? fallback;
}

export function moneyDigits(field: FieldDef, currency: string): number {
  return field.money?.fractionDigits ?? currencyDigits(currency);
}

export function moneyPlaces(field: FieldDef, currency: string): number | undefined {
  const meta = field.money;
  if (meta?.scale === "minor") return meta.exponent ?? moneyDigits(field, currency);
  return meta?.fractionDigits;
}

function unitOf(field: FieldDef, currency: string) {
  return { scale: field.money?.scale, exponent: moneyPlaces(field, currency) };
}

export function moneyOf(field: FieldDef, record: Row, fallback: string): MoneyValue | undefined {
  const raw = record[field.name];
  const currency = moneyCurrency(field, record, fallback);
  const unit = rowUnit(field, record);
  const sign = field.money?.sign === "always" ? { sign: "always" as const } : {};
  if (unit !== undefined) {
    const plain = exactAmount(raw);
    return plain === undefined
      ? undefined
      : { amount: amountText(plain), currency, digits: 0, exact: 0, summary: 0, unit, ...sign };
  }
  const amount = majorAmount(raw, unitOf(field, currency), currency);
  if (amount === undefined) return undefined;
  const digits = moneyDigits(field, currency);
  const declared = field.money?.fractionDigits !== undefined;
  return {
    amount: amountText(amount),
    currency,
    digits: listDigits(amount, digits, declared),
    exact: exactDigits(amount, digits),
    summary: summaryDigits(amount, digits, declared),
    ...sign,
  };
}

export function editedMoney(
  field: FieldDef,
  value: unknown,
  currency: string,
): { readonly amount: MoneyInput; readonly digits: number } | undefined {
  const amount = majorAmount(value, unitOf(field, currency), currency);
  if (amount === undefined) return undefined;
  return { amount: amountText(amount), digits: exactDigits(amount, moneyDigits(field, currency)) };
}

function wire(field: FieldDef, text: string, integer: boolean): string | number {
  if (field.money?.encoding === "string") return text;
  const number = Number(text);
  return integer && !Number.isSafeInteger(number) ? text : number;
}

export function storedMoney(field: FieldDef, typed: TypedAmount): unknown {
  if ("empty" in typed) return null;
  if ("text" in typed) return typed.text;
  if (field.money?.scale === "minor") return wire(field, typed.units.toString(), true);
  return wire(field, amountText(typed), false);
}
