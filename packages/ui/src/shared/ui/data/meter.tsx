import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";

export type MeterTone = "neutral" | "positive" | "negative" | "warning";

export interface MeterProps {
  readonly value: number;
  readonly label: string;
  readonly tone?: MeterTone | undefined;
  readonly className?: string;
}

const FULL = 1;
const PERCENT = 100;
const DIGITS = 1;

const BARS: Readonly<Record<MeterTone, string>> = {
  neutral: "bg-text-secondary",
  positive: "bg-success",
  negative: "bg-destructive",
  warning: "bg-warning",
};

export function Meter({ value, label, tone, className }: MeterProps): ReactElement {
  const format = useFormat();
  const share = Math.min(FULL, Math.max(0, value));
  const text = format.percent(value, DIGITS);
  return (
    <span data-slot="meter" className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={FULL}
        aria-valuenow={share}
        aria-valuetext={text}
        className="relative h-1 w-12 shrink-0 overflow-hidden rounded-[2px] bg-fill"
      >
        <span
          className={cn("absolute inset-y-0 start-0 rounded-[2px]", BARS[tone ?? "neutral"])}
          style={{ inlineSize: `${share * PERCENT}%` }}
        />
      </span>
      <span className="text-sm tabular-nums">{text}</span>
    </span>
  );
}

export interface ProgressProps {
  readonly value: number;
  readonly max: number;
  readonly label: string;
  readonly tone?: MeterTone | undefined;
  readonly showLabel?: boolean;
  readonly text?: string | undefined;
  readonly layout?: "inline" | "stacked";
  readonly className?: string;
}

export function Progress({
  value,
  max,
  label,
  tone,
  showLabel = true,
  text,
  layout = "inline",
  className,
}: ProgressProps): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const done = Math.max(0, value);
  const total = Math.max(0, max);
  const complete = total > 0 && done >= total;
  const share = total === 0 ? 0 : Math.min(FULL, done / total);
  const stacked = layout === "stacked";
  const caption = showLabel ? (
    <span className="text-sm tabular-nums">
      {text ?? `${format.number(done)}/${format.number(total)}`}
    </span>
  ) : null;
  return (
    <span
      data-slot="progress"
      data-layout={layout}
      data-complete={complete ? "" : undefined}
      className={cn(
        "min-w-0",
        stacked ? "flex flex-col gap-1" : "inline-flex items-center gap-1.5",
        className,
      )}
    >
      {stacked ? caption : null}
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.min(done, total)}
        aria-valuetext={text ?? t(($) => $.cells.progress, { value: done, max: total })}
        className={cn(
          "relative h-1 shrink-0 overflow-hidden rounded-[2px] bg-fill",
          showLabel && !stacked ? "w-12" : "min-w-12 grow",
        )}
      >
        <span
          className={cn(
            "absolute inset-y-0 start-0 rounded-[2px]",
            BARS[tone ?? (complete ? "positive" : "neutral")],
          )}
          style={{ inlineSize: `${share * PERCENT}%` }}
        />
      </span>
      {stacked ? null : caption}
    </span>
  );
}
