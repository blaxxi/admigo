import { parseISO } from "date-fns";
import { useTranslation } from "react-i18next";
import { useFormat, useLabel } from "@/shared/i18n";
import { currencyDigits, exactAmount, majorUnits, summaryDigits } from "@/shared/lib";
import type { Metric, MetricSpec } from "./spec";

const MINUS = "−";

export interface MetricFormat {
  readonly label: string;
  readonly money: boolean;
  readonly value: (value: number) => string;
  readonly tick: (value: number) => string;
  readonly date: (key: string) => string;
}

function isMoney(metric: Metric): boolean {
  return metric.fn !== "count" && metric.field.type === "money";
}

export function useMetricFormat(spec: MetricSpec): MetricFormat {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const { metric, resource } = spec;
  const money = isMoney(metric) && spec.format === undefined;
  const meta = metric.fn === "count" ? undefined : metric.field.money;
  const currency = meta?.currency ?? format.currency;
  const major = (value: number) =>
    money ? majorUnits(value, meta?.scale, currency, meta?.exponent) : value;
  const fixed = meta?.fractionDigits;
  const moneyText = (value: number) => {
    const shown = major(value);
    const amount = exactAmount(shown);
    const places =
      amount === undefined
        ? undefined
        : summaryDigits(amount, fixed ?? currencyDigits(currency), fixed !== undefined);
    return format.moneyIn(shown, currency, places);
  };
  const compact = format.numberFormat({
    notation: "compact",
    maximumFractionDigits: 1,
    ...(money ? { style: "currency", currency } : {}),
  });
  const day = format.dateFormat({ month: "short", day: "numeric" });
  const item = label.resourceOneInline(resource.def) ?? label.resourceInline(resource.def);
  const derived =
    metric.fn === "count"
      ? t(($) => $.dashboard.tiles.count, { resource: label.resource(resource.def) })
      : metric.fn === "sum"
        ? t(($) => $.dashboard.tiles.sum, { field: label.field(resource.def, metric.field) })
        : t(($) => $.dashboard.tiles.average, { item });
  return {
    label: spec.label ?? derived,
    money,
    value:
      spec.format ?? ((value) => (money ? moneyText(value) : format.number(Math.round(value)))),
    tick: (value) => compact.format(major(value)).replace("-", MINUS),
    date: (key) => day.format(parseISO(key)),
  };
}
