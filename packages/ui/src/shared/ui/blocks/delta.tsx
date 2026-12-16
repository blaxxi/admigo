import {
  ArrowDown02Icon,
  ArrowDownRight01Icon,
  ArrowUp02Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { MetricPolarity } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { amountNumber, amountText, changeRatio, exactAmount, subtractAmounts } from "@/shared/lib";

export type DeltaMode = "percent" | "points" | "absolute";

export type DeltaTrend = "good" | "bad" | "flat";

export type DeltaFromZero = "new" | "absolute" | "hide";

export interface DeltaProps {
  readonly value: number | string | null | undefined;
  readonly previous: number | string | null | undefined;
  readonly mode?: DeltaMode;
  readonly polarity?: MetricPolarity;
  readonly format?: (value: number | Intl.StringNumericLiteral) => string;
  readonly digits?: number;
  readonly fromZero?: DeltaFromZero;
  readonly arrow?: boolean | "diagonal";
  readonly sign?: "auto" | "always";
  readonly className?: string;
}

const MINUS = "−";
const SIGN = /^[+\-−]/u;
const POINTS = 100;
const WHOLE_FROM = 10;

function shownDigits(points: number, digits: number): number {
  return Math.abs(Number(points.toFixed(digits))) >= WHOLE_FROM ? 0 : digits;
}
const TONES: Record<DeltaTrend, string> = {
  good: "text-success-foreground",
  bad: "text-destructive-foreground",
  flat: "text-text-secondary",
};

export function trendOf(change: number, polarity: MetricPolarity): DeltaTrend {
  if (change === 0 || polarity === "neutral") return "flat";
  return (polarity === "up-good" ? change > 0 : change < 0) ? "good" : "bad";
}

export function Delta({
  value,
  previous,
  mode = "percent",
  polarity = "up-good",
  format,
  digits = 1,
  fromZero = "new",
  arrow = false,
  sign = "auto",
  className,
}: DeltaProps): ReactElement | null {
  const { t } = useTranslation();
  const formats = useFormat();
  const now = exactAmount(value);
  const before = exactAmount(previous);
  if (now === undefined || before === undefined) return null;
  const signed = (digits: number, style?: "percent") =>
    formats.numberFormat({
      ...(style === undefined ? {} : { style }),
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay: "exceptZero",
    });
  const change = subtractAmounts(now, before);
  const difference = change.units > 0n ? 1 : change.units < 0n ? -1 : 0;
  const fresh = mode === "percent" && before.units === 0n && now.units !== 0n;
  if (fresh && fromZero === "hide") return null;
  const shown = fresh && fromZero === "absolute" ? "absolute" : mode;
  const share = amountNumber(change) * POINTS;
  const ratio = changeRatio(now, before) ?? 0;
  const text =
    fresh && fromZero === "new"
      ? t(($) => $.blocks.delta.new)
      : shown === "points"
        ? t(($) => $.blocks.delta.points, {
            value: signed(shownDigits(share, digits)).format(share),
          })
        : shown === "absolute"
          ? `${difference > 0 ? "+" : ""}${(format ?? formats.number)(amountText(change))}`
          : signed(shownDigits(ratio * POINTS, digits), "percent").format(ratio);
  const trend = trendOf(difference, polarity);
  const up = difference > 0;
  const glyph =
    arrow === "diagonal"
      ? up
        ? ArrowUpRight01Icon
        : ArrowDownRight01Icon
      : up
        ? ArrowUp02Icon
        : ArrowDown02Icon;
  return (
    <span
      data-slot="delta"
      data-trend={difference > 0 ? "up" : difference < 0 ? "down" : "flat"}
      data-tone={trend}
      data-polarity={polarity === "down-good" ? "inverse" : polarity}
      className={cn("font-medium tabular-nums", TONES[trend], className)}
    >
      {arrow !== false && difference !== 0 && !(fresh && fromZero === "new") ? (
        <>
          <span className="sr-only">{text.replace("-", MINUS)}</span>
          <span aria-hidden="true" className="inline-flex items-center gap-0.5">
            <span
              data-slot="delta-arrow"
              data-arrow={arrow === "diagonal" ? "diagonal" : "straight"}
              className="inline-flex [&_svg]:size-3"
            >
              <HugeiconsIcon icon={glyph} strokeWidth={2} />
            </span>
            {sign === "always" ? text.replace("-", MINUS) : text.replace(SIGN, "")}
          </span>
        </>
      ) : (
        text.replace("-", MINUS)
      )}
    </span>
  );
}
