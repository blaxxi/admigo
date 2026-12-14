import { useMemo } from "react";
import type { DateInput } from "@/shared/lib/format/date";
import {
  amountText,
  currencyDigits,
  exactDigits,
  listDigits,
  majorAmount,
} from "@/shared/lib/format/money";
import type { MoneyScale, MoneySign } from "@/shared/lib/format/money";
import type { Formatters } from "./formatters";
import { useFormat } from "./provider";

const PERCENT_DIGITS = 1;

export interface AppFormat {
  readonly locale: string;
  readonly currency: string;
  readonly timeZone: string;
  readonly number: (value: number, options?: { readonly digits?: number }) => string;
  readonly money: (
    value: number | string,
    options?: {
      readonly currency?: string;
      readonly digits?: number | "exact";
      readonly scale?: MoneyScale;
      readonly exponent?: number;
      readonly sign?: MoneySign;
    },
  ) => string;
  readonly percent: (share: number, options?: { readonly digits?: number }) => string;
  readonly duration: (
    ms: number,
    options?: { readonly style?: "precise"; readonly spaced?: boolean },
  ) => string;
  readonly date: (value: DateInput, options?: { readonly style?: "day" }) => string;
  readonly dateTime: (value: DateInput, options?: { readonly seconds?: boolean }) => string;
  readonly relative: (
    value: DateInput,
    options?: Date | { readonly now?: Date; readonly style?: "strict"; readonly suffix?: boolean },
  ) => string;
}

export function useAppFormat(): AppFormat {
  const formats = useFormat();
  return useMemo(() => appFormat(formats), [formats]);
}

export function appFormat(formats: Formatters): AppFormat {
  return {
    locale: formats.locale,
    currency: formats.currency,
    timeZone: formats.timeZone,
    number: (value, options) => formats.number(value, options?.digits),
    money: (value, options) => {
      const currency = options?.currency ?? formats.currency;
      const amount = majorAmount(
        value,
        { scale: options?.scale, exponent: options?.exponent },
        currency,
      );
      if (amount === undefined) return String(value);
      const own = options?.digits;
      const digits =
        own === "exact"
          ? exactDigits(amount, currencyDigits(currency))
          : (own ?? listDigits(amount, currencyDigits(currency)));
      return formats.moneyIn(amountText(amount), currency, digits, options?.sign);
    },
    percent: (share, options) => formats.percent(share, options?.digits ?? PERCENT_DIGITS),
    duration: (ms, options) =>
      formats.duration(ms, {
        precise: options?.style === "precise",
        spaced: options?.spaced === true,
      }),
    date: (value, options) =>
      options?.style === "day" ? formats.monthDay(value) : formats.date(value),
    dateTime: (value, options) => formats.dateTime(value, options),
    relative: (value, options) =>
      options instanceof Date || options === undefined
        ? formats.relative(value, options)
        : formats.relative(value, options.now, {
            ...(options.style === undefined ? {} : { style: options.style }),
            ...(options.suffix === undefined ? {} : { suffix: options.suffix }),
          }),
  };
}
