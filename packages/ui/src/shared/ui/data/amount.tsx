import { cn } from "cn";
import type { ReactElement } from "react";
import { useFormat } from "@/shared/i18n";
import type { MoneyInput, MoneySign } from "@/shared/lib/format/money";

export interface AmountProps {
  readonly value: MoneyInput;
  readonly dimCents?: boolean;
  readonly currency?: boolean;
  readonly code?: string;
  readonly digits?: number;
  readonly sign?: MoneySign;
  readonly title?: string;
  readonly className?: string;
}

export function Amount({
  value,
  dimCents = false,
  currency = false,
  code: shownCode,
  digits,
  sign,
  title,
  className,
}: AmountProps): ReactElement {
  const format = useFormat();
  const iso = shownCode ?? format.currency;
  const code = currency ? (
    <span className="ms-1 text-sm font-normal text-text-tertiary">{iso}</span>
  ) : null;
  if (!dimCents) {
    return (
      <data value={String(value)} title={title} className={cn("tabular-nums", className)}>
        {format.moneyIn(value, iso, digits, sign)}
        {code}
      </data>
    );
  }
  const { whole, fraction, suffix } = format.moneyParts(value, iso, digits, sign);
  return (
    <data value={String(value)} title={title} className={cn("tabular-nums", className)}>
      {whole}
      <span className="text-text-tertiary">{fraction}</span>
      {suffix}
      {code}
    </data>
  );
}
