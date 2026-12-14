import type { FieldDef } from "@admigo/core";
import { useFormat } from "@/shared/i18n";
import { moneyOf } from "./money";

export function useMoneyText(): (
  field: FieldDef | undefined,
  value: number | Intl.StringNumericLiteral,
) => string {
  const format = useFormat();
  return (field, value) => {
    const money =
      field === undefined ? undefined : moneyOf(field, { [field.name]: value }, format.currency);
    return money === undefined
      ? format.money(value)
      : format.moneyIn(money.amount, money.currency, money.digits, money.sign);
  };
}
