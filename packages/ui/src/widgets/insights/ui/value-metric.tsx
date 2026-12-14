import { compareExact } from "@admigo/core/primitives";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { fillTemplate } from "@admigo/core";
import { usePolarity } from "../model/polarity";
import type { MetricPolarity } from "@/shared/config";
import { BlockLink, Delta, useMajorUnits, useValueFormat } from "@/shared/ui/blocks";
import type { DeltaFromZero, DeltaMode, MoneyScale, ValueFormat } from "@/shared/ui/blocks";
import { SparklineCanvas } from "@/shared/ui/chart";
import { Amount } from "@/shared/ui/data";
import { useFormat } from "@/shared/i18n";
import { amountPlaces, currencyDigits, exactAmount, summaryDigits } from "@/shared/lib";
import type { Amount as ExactAmount } from "@/shared/lib";
import { Skeleton } from "@/shared/ui/shadcn";
import { useChrome } from "./frame";
import { Failed } from "./tiles";

export type MetricTone = "neutral" | "success" | "warning" | "danger";

export interface MetricThresholds {
  readonly warning?: number;
  readonly danger?: number;
  readonly below?: boolean;
}

export interface MetricDelta {
  readonly mode?: DeltaMode;
  readonly digits?: number;
  readonly fromZero?: DeltaFromZero;
  readonly arrow?: boolean | "diagonal";
  readonly sign?: "auto" | "always";
  readonly withoutPrevious?: string;
}

export interface MetricValueOptions {
  readonly label: string;
  readonly value: number | string | null | undefined;
  readonly previous?: number | string | null;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly digits?: number;
  readonly delta?: DeltaMode | MetricDelta | false;
  readonly versusLabel?: string;
  readonly icon?: ReactNode;
  readonly linkLabel?: string;
  readonly polarity?: MetricPolarity;
  readonly name?: string;
  readonly hint?: ReactNode;
  readonly missing?: string;
  readonly href?: string;
  readonly secondary?: ReactNode;
  readonly trend?: readonly number[];
  readonly tone?: MetricTone;
  readonly thresholds?: MetricThresholds;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
}

const TREND_HEIGHT = 32;
const TONE_TEXT: Record<MetricTone, string> = {
  neutral: "text-text-strong",
  success: "text-success-foreground",
  warning: "text-warning-foreground",
  danger: "text-destructive-foreground",
};

function past(value: ExactAmount, limit: number | undefined, below: boolean): boolean {
  const bound = limit === undefined ? undefined : exactAmount(limit);
  if (bound === undefined) return false;
  const order = compareExact(value, bound);
  return below ? order <= 0 : order >= 0;
}

export function toneOf(
  value: number | string | null | undefined,
  tone: MetricTone | undefined,
  thresholds: MetricThresholds | undefined,
): MetricTone {
  if (tone !== undefined) return tone;
  const amount = exactAmount(value);
  if (amount === undefined || thresholds === undefined) return "neutral";
  const below = thresholds.below === true;
  if (past(amount, thresholds.danger, below)) return "danger";
  if (past(amount, thresholds.warning, below)) return "warning";
  return "neutral";
}

function Pending(): ReactElement {
  const { t } = useTranslation();
  return (
    <span className="flex flex-col gap-2 pt-0.5">
      <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-3 w-32" />
    </span>
  );
}

const DASH = "—";

function absent(value: number | string | null): boolean {
  const amount = exactAmount(value);
  return amount === undefined || amount.units === 0n;
}

function measured(value: number | string | null): value is number | string {
  return exactAmount(value) !== undefined;
}

function Shown({
  value,
  format,
  currency,
  scale,
  exponent,
  digits,
  missing,
  text,
}: {
  readonly value: number | string | null;
  readonly missing: string | undefined;
  readonly format: ValueFormat | undefined;
  readonly currency: string | undefined;
  readonly scale: MoneyScale | undefined;
  readonly exponent: number | undefined;
  readonly digits: number | undefined;
  readonly text: (value: number | string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const formats = useFormat();
  const major = useMajorUnits(format, currency, scale, exponent);
  if (value === null && missing !== undefined) {
    return (
      <>
        <span className="text-text-secondary" title={missing}>
          {DASH}
        </span>
        <span className="sr-only">{missing}</span>
      </>
    );
  }
  if (value === null) {
    return <span className="text-text-secondary">{t(($) => $.blocks.unknown)}</span>;
  }
  const amount = exactAmount(value);
  if (amount === undefined) return <>{value}</>;
  if (format === "money") {
    const shown = major(value);
    const exact = exactAmount(shown);
    const iso = currency ?? formats.currency;
    const places =
      exact === undefined
        ? undefined
        : summaryDigits(exact, digits ?? currencyDigits(iso), digits !== undefined);
    const rounded = exact !== undefined && places !== undefined && places < amountPlaces(exact);
    return (
      <Amount
        value={shown}
        dimCents
        {...(places === undefined ? {} : { digits: places })}
        {...(rounded ? { title: formats.moneyIn(shown, iso, amountPlaces(exact)) } : {})}
        {...(currency === undefined ? {} : { code: currency })}
      />
    );
  }
  return <>{typeof value === "string" ? value : text(value)}</>;
}

function MetricChange({
  change,
  value,
  previous,
  name,
  polarity: own,
  text,
  versusLabel,
}: {
  readonly change: MetricDelta | undefined;
  readonly value: number | string;
  readonly previous: number | string | null;
  readonly name: string | undefined;
  readonly polarity: MetricPolarity | undefined;
  readonly text: (value: number | string) => string;
  readonly versusLabel: string | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const polarity = usePolarity()(name, own);
  if (change?.withoutPrevious !== undefined && absent(previous)) {
    return (
      <span data-slot="meta-line" className="text-xs text-pretty text-text-secondary trim-cap">
        {change.withoutPrevious}
      </span>
    );
  }
  if (change === undefined) return null;
  return (
    <span data-slot="meta-line" className="flex items-baseline gap-2 text-xs trim-cap">
      <Delta
        value={value}
        previous={previous}
        mode={change.mode ?? "percent"}
        polarity={polarity}
        format={text}
        {...(change.digits === undefined ? {} : { digits: change.digits })}
        {...(change.fromZero === undefined ? {} : { fromZero: change.fromZero })}
        {...(change.arrow === undefined ? {} : { arrow: change.arrow })}
        {...(change.sign === undefined ? {} : { sign: change.sign })}
      />
      {previous === null ? null : (
        <span className="truncate text-text-secondary tabular-nums">
          {versusLabel === undefined
            ? t(($) => $.blocks.versus, { value: text(previous) })
            : (fillTemplate(versusLabel, { value: text(previous) }) ?? versusLabel)}
        </span>
      )}
    </span>
  );
}

export function ValueMetric({
  label,
  value,
  previous,
  format,
  currency,
  scale,
  exponent,
  digits,
  delta = "percent",
  polarity: own,
  name,
  hint,
  missing,
  href,
  secondary,
  trend,
  tone: fixed,
  thresholds,
  status = "ready",
  onRetry,
  versusLabel,
  icon,
  linkLabel,
}: MetricValueOptions): ReactElement {
  const { t } = useTranslation();
  const { className, actions } = useChrome();
  const text = useValueFormat(format, currency, scale, exponent, digits);
  const loading = status === "loading" || (status === "ready" && value === undefined);
  const tone = toneOf(value, fixed, thresholds);
  const shown = value ?? null;
  const known = !loading && status !== "error";
  const change = typeof delta === "object" ? delta : delta === false ? undefined : { mode: delta };
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        {icon === undefined ? null : (
          <span
            aria-hidden
            data-slot="metric-icon"
            className="flex size-6 shrink-0 items-center justify-center rounded-md bg-fill text-icon [&_svg]:size-3.5"
          >
            {icon}
          </span>
        )}
        <span className="min-w-0 text-xs font-medium text-text-secondary trim-cap">{label}</span>
        {actions === undefined ? null : <span className="ms-auto flex shrink-0">{actions}</span>}
      </span>
      {status === "error" ? (
        <Failed {...(onRetry === undefined ? {} : { retry: onRetry })} />
      ) : loading ? (
        <Pending />
      ) : (
        <>
          <span
            data-slot="big-number"
            className={cn("block text-xl font-semibold tabular-nums trim-cap", TONE_TEXT[tone])}
          >
            <Shown
              value={shown}
              format={format}
              currency={currency}
              scale={scale}
              exponent={exponent}
              digits={digits}
              missing={missing}
              text={text}
            />
            {tone === "warning" || tone === "danger" ? (
              <span className="sr-only">
                {" "}
                {tone === "danger"
                  ? t(($) => $.blocks.tone.danger)
                  : t(($) => $.blocks.tone.warning)}
              </span>
            ) : null}
          </span>
          {secondary === undefined ? null : (
            <span
              data-slot="metric-secondary"
              className="text-xs text-text-secondary tabular-nums trim-cap"
            >
              {secondary}
            </span>
          )}
          {previous === undefined || !measured(shown) ? null : (
            <MetricChange
              change={change}
              value={shown}
              previous={previous}
              name={name}
              polarity={own}
              text={text}
              versusLabel={versusLabel}
            />
          )}
        </>
      )}
      {hint === undefined ? null : (
        <span data-slot="metric-hint" className="text-xs text-pretty text-text-tertiary">
          {hint}
        </span>
      )}
      {known && trend !== undefined && trend.length > 0 ? (
        <SparklineCanvas
          kind="area"
          label={label}
          format={text}
          data={trend}
          height={TREND_HEIGHT}
          highlight="last"
          className="mt-1"
        />
      ) : null}
    </>
  );
  return (
    <div
      data-slot="value-metric"
      data-tone={tone}
      aria-busy={loading ? true : undefined}
      className={cn("flex min-w-0 flex-col", className)}
    >
      {href === undefined ? (
        <div className="flex min-w-0 flex-col gap-2">{body}</div>
      ) : (
        <BlockLink
          href={href}
          className="group/metric -m-2 flex min-w-0 flex-col gap-2 rounded-md p-2 outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-ring"
        >
          {body}
          {linkLabel === undefined ? null : (
            <span
              data-slot="metric-link"
              className="text-xs font-medium text-accent-foreground group-hover/metric:underline"
            >
              {linkLabel}
            </span>
          )}
        </BlockLink>
      )}
    </div>
  );
}
