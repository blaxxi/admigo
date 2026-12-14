import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import {
  editedMoney,
  moneyCurrency,
  moneyPlaces,
  storedMoney,
  unitSuffix,
} from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import type { Formatters } from "@/shared/i18n";
import type { MoneyInput } from "@/shared/lib";
import { typedAmount } from "@/shared/lib";
import { BARE, Shell } from "./field-shell";
import type { FieldInputProps } from "./field-input";
import { placeholderOf } from "../model/input-values";

function numberValue(text: string, integer: boolean): number | null {
  if (text.trim() === "") return null;
  const parsed = Number(text);
  if (Number.isNaN(parsed)) return null;
  return integer ? Math.trunc(parsed) : parsed;
}

type Numbers = Formatters["numberFormat"];

function currencySymbol(numbers: Numbers, currency: string): string {
  const part = numbers({ style: "currency", currency })
    .formatToParts(0)
    .find((item) => item.type === "currency");
  return part?.value ?? currency;
}

function decimalSeparator(numbers: Numbers): string {
  return (
    numbers()
      .formatToParts(1.1)
      .find((part) => part.type === "decimal")?.value ?? "."
  );
}

function parseAmount(text: string, numbers: Numbers, integer: boolean): number | null {
  const separator = decimalSeparator(numbers);
  const normal = text
    .replace(/[\s\u00a0\u202f']/gu, "")
    .replaceAll(separator === "," ? "." : ",", "")
    .replace(separator, ".");
  return numberValue(normal, integer);
}

function amountText(value: unknown, numbers: Numbers, digits: number | undefined): string {
  return typeof value === "number" ? plainAmount(value, numbers, digits) : "";
}

function plainAmount(value: MoneyInput, numbers: Numbers, digits: number | undefined): string {
  return numbers({
    useGrouping: false,
    ...(digits === undefined
      ? { maximumFractionDigits: 20 }
      : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  }).format(value);
}

function MoneyInput(props: FieldInputProps): ReactElement {
  const format = useFormat();
  const { field, value, invalid, describedBy, onChange, onBlur, id, compact, status } = props;
  const currency = moneyCurrency(field, props.values ?? {}, format.currency);
  const places = moneyPlaces(field, currency);
  const exact = editedMoney(field, value, currency);
  const { locale } = format.numberFormat().resolvedOptions();
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const shown =
    exact === undefined
      ? typeof value === "string"
        ? value
        : ""
      : plainAmount(exact.amount, format.numberFormat, exact.digits);
  return (
    <Shell
      compact={compact}
      status={status}
      prefix={<span className="text-sm">{currencySymbol(format.numberFormat, currency)}</span>}
    >
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholderOf(field, field.emptyText)}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={editing ?? shown}
        onFocus={() => setEditing(shown)}
        onBlur={() => {
          setEditing(undefined);
          onBlur();
        }}
        onChange={(event) => {
          setEditing(event.target.value);
          onChange(storedMoney(field, typedAmount(event.target.value, locale, places)));
        }}
        className={cn(BARE, "text-end tabular-nums")}
      />
    </Shell>
  );
}

export function AmountInput(props: FieldInputProps): ReactElement {
  const format = useFormat();
  const { field, value, invalid, describedBy, onChange, onBlur, id, compact, status } = props;
  const [editing, setEditing] = useState<string | undefined>(undefined);
  if (field.type === "money") return <MoneyInput {...props} />;
  return (
    <Shell compact={compact} status={status} suffix={unitSuffix(field)}>
      <input
        id={id}
        type="text"
        inputMode={field.type === "integer" ? "numeric" : "decimal"}
        autoComplete="off"
        placeholder={placeholderOf(field, field.emptyText)}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={editing ?? amountText(value, format.numberFormat, undefined)}
        onFocus={() => setEditing(amountText(value, format.numberFormat, undefined))}
        onBlur={() => {
          setEditing(undefined);
          onBlur();
        }}
        onChange={(event) => {
          setEditing(event.target.value);
          onChange(parseAmount(event.target.value, format.numberFormat, field.type === "integer"));
        }}
        className={cn(BARE, "text-end tabular-nums")}
      />
    </Shell>
  );
}
