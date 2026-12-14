import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import { useId, useMemo, useState } from "react";
import type { KeyboardEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { useValueFormat, useValueTick } from "@/shared/ui/blocks/value-format";
import { currencyDigits, toNumber } from "@/shared/lib";
import type { MoneyScale, ValueFormat } from "@/shared/ui/blocks/value-format";
import { Area, AreaChart, Bar, BarChart, ChartTooltip, XAxis } from "@/shared/ui/bklit";
import { Button, Skeleton } from "@/shared/ui/shadcn";
import type { ChartBucket } from "./axis";
import { niceYDomain } from "@/shared/ui/bklit/charts/y-domain-utils";
import { COMPARE_COLOR, X_KEY, chartRows, numberOf, plotOf, plotSeries } from "./plot";
import type { ChartKind, ChartRow, ChartSeries, Plot } from "./plot";
import { ChartBarAxis, ChartGrid, ChartYAxis, useLabelWidth, widestTick } from "./chart-axes";
import { FocusPoint } from "./focus-point";
import { CompareLine } from "./compare-line";
import { ReferenceLines } from "./reference-line";
import type { ChartReference } from "./reference-line";

export interface ChartValue {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly value: number;
  readonly text: string;
  readonly previous?: number;
  readonly previousText?: string;
}

export interface ChartPoint {
  readonly index: number;
  readonly label: string;
  readonly date: Date | undefined;
  readonly row: ChartRow;
  readonly values: readonly ChartValue[];
}

export interface ChartLegendItem {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly compare: boolean;
  readonly dash: boolean;
  readonly shown: boolean;
  readonly total?: string;
}

export interface ChartAxis {
  readonly x?: false | ((value: Date | string) => string);
  readonly y?: false | ((value: number) => string);
}

export interface ChartOptions {
  readonly kind?: ChartKind;
  readonly label?: string;
  readonly bucket?: ChartBucket;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly compareLabel?: string;
  readonly tooltip?: (point: ChartPoint) => ReactNode;
  readonly tooltipTitle?: (point: ChartPoint) => string;
  readonly legend?:
    boolean | "toggle" | "totals" | ((items: readonly ChartLegendItem[]) => ReactNode);
  readonly description?: string;
  readonly summary?: ReactNode | ((points: readonly ChartPoint[]) => ReactNode);
  readonly axis?: ChartAxis;
  readonly empty?: ReactNode;
  readonly references?: readonly ChartReference[];
  readonly domain?: readonly [number, number];
  readonly className?: string;
}

export interface ChartData {
  readonly data: readonly object[] | undefined;
  readonly x: string;
  readonly series: readonly (string | ChartSeries)[];
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
}

export type ChartCanvasProps = ChartOptions & ChartData;

const GUTTER_PAD = 10;
const MIN_GUTTER = 24;
const MAX_GUTTER = 80;
const AXIS_PX = 28;
const TOP_PX = 8;
const TOP_WITH_TICKS_PX = 16;
const DASH = "4 3";
const NO_AXIS = 4;
const DOTS_BELOW = 12;
const HEADROOM = 1.1;
const DOT_RADIUS = 2.5;
const NO_REFERENCES: readonly ChartReference[] = [];
const FLAT_DOMAIN: readonly [number, number] = [0, 1];
const NO_KEYS: ReadonlySet<string> = new Set();

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function extentOf(
  references: readonly ChartReference[],
  domain: readonly [number, number] | undefined,
): readonly [number, number] | undefined {
  const values = [...references.map((line) => line.value), ...(domain ?? [])];
  if (values.length === 0) return undefined;
  return [Math.min(...values), Math.max(...values)];
}

function legendItems(
  plot: Plot,
  hidden: ReadonlySet<string>,
  compareLabel: string,
  drawsCompare: boolean,
): readonly ChartLegendItem[] {
  const items: ChartLegendItem[] = plot.series.map((item) => ({
    key: item.key,
    label: item.label,
    color: item.color,
    compare: false,
    dash: item.dash,
    shown: !hidden.has(item.key),
  }));
  const compared = plot.series.find((item) => item.compare !== undefined);
  if (drawsCompare && compared?.compare !== undefined) {
    items.push({
      key: compared.compare,
      label: compareLabel,
      color: COMPARE_COLOR,
      compare: true,
      dash: true,
      shown: !hidden.has(compared.key),
    });
  }
  return items;
}

function Swatch({ item }: { readonly item: ChartLegendItem }): ReactElement {
  return (
    <span
      aria-hidden
      data-slot="chart-swatch"
      data-compare={item.compare || item.dash ? "" : undefined}
      className="inline-block size-2 rounded-full bg-(--swatch) data-compare:h-0 data-compare:w-3 data-compare:rounded-none data-compare:border-t data-compare:border-dashed data-compare:border-(--swatch) data-compare:bg-transparent"
      style={{ "--swatch": item.color } as React.CSSProperties}
    />
  );
}

function Legend({
  items,
  onToggle,
}: {
  readonly items: readonly ChartLegendItem[];
  readonly onToggle?: (key: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ul
      data-slot="chart-legend"
      aria-label={t(($) => $.chart.legend)}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary"
    >
      {items.map((item) => (
        <li key={item.key} className="flex items-center">
          {onToggle === undefined || item.compare ? (
            <span className="flex items-center gap-1.5">
              <Swatch item={item} />
              {item.label}
              {item.total === undefined ? null : (
                <span
                  data-slot="chart-legend-total"
                  className="font-medium text-text-strong tabular-nums"
                >
                  {item.total}
                </span>
              )}
            </span>
          ) : (
            <button
              type="button"
              aria-pressed={item.shown}
              onClick={() => onToggle(item.key)}
              className="-mx-1 flex cursor-pointer items-center gap-1.5 rounded-sm px-1 transition-[color,opacity] outline-none hover:text-text-strong focus-visible:focus-ring aria-[pressed=false]:opacity-50"
            >
              <Swatch item={item} />
              {item.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function chartTop(plot: Plot, extent: readonly [number, number] | undefined, unit: number): number {
  const raised = plot.top > 0 ? plot.top * HEADROOM : FLAT_DOMAIN[1] * unit;
  return Math.max(niceYDomain([0, raised])[1], extent?.[1] ?? 0);
}

function chartFloor(
  plot: Plot,
  extent: readonly [number, number] | undefined,
  top: number,
): number {
  const lowered = plot.floor < 0 ? niceYDomain([plot.floor * HEADROOM, top])[0] : 0;
  return Math.min(lowered, extent?.[0] ?? 0);
}

function TooltipCard({ point }: { readonly point: ChartPoint }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex max-w-full min-w-0 flex-col gap-1.5 px-3 py-2 text-xs sm:min-w-36">
      <span className="truncate font-medium text-text-strong">{point.label}</span>
      {point.values.map((item) => (
        <span key={item.key} className="flex items-baseline gap-2">
          <span
            aria-hidden
            className="size-2 shrink-0 self-center rounded-full"
            style={{ background: item.color }}
          />
          <span className="min-w-0 flex-1 truncate text-text-secondary">{item.label}</span>
          <span className="font-medium text-text-strong tabular-nums">{item.text}</span>
          {item.previousText === undefined ? null : (
            <span className="text-text-tertiary tabular-nums">
              {t(($) => $.chart.versus, { value: item.previousText })}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

function Message({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <div className="flex h-full items-center justify-center p-4 text-center text-sm text-text-secondary">
      {children}
    </div>
  );
}

function nextIndex(key: string, current: number | null, count: number): number | null | undefined {
  const last = count - 1;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return current === null ? 0 : Math.min(last, current + 1);
    case "ArrowLeft":
    case "ArrowUp":
      return current === null ? last : Math.max(0, current - 1);
    case "Home":
      return 0;
    case "End":
      return last;
    case "Escape":
      return null;
    default:
      return undefined;
  }
}

type ChartState = "loading" | "error" | "empty" | "ready";
type Domain = [number, number];
type TooltipContent = (props: { index: number }) => ReactNode;

interface ChartFrame {
  readonly covers: ((domain: Domain) => Domain) | undefined;
  readonly whole: boolean | number;
  readonly tick: (value: number) => string;
  readonly margin: {
    readonly top: number;
    readonly bottom: number;
    readonly left: number;
    readonly right: number;
  };
}

interface FrameOptions {
  readonly format: ValueFormat | undefined;
  readonly currency: string | undefined;
  readonly scale: MoneyScale | undefined;
  readonly exponent: number | undefined;
  readonly domain: readonly [number, number] | undefined;
  readonly references: readonly ChartReference[];
  readonly axis: ChartAxis;
  readonly timeline: boolean;
}

interface PlotProps {
  readonly kind: ChartKind;
  readonly plot: Plot;
  readonly frame: ChartFrame;
  readonly axis: ChartAxis;
  readonly references: readonly ChartReference[];
  readonly active: number | null;
  readonly content: TooltipContent;
}

function chartState(
  status: ChartData["status"],
  data: readonly ChartRow[] | undefined,
  count: number,
): ChartState {
  if (status === "error") return "error";
  if (status === "loading" || data === undefined) return "loading";
  return count === 0 ? "empty" : "ready";
}

function useChartFrame(
  plot: Plot,
  { format, currency, scale, exponent, domain, references, axis, timeline }: FrameOptions,
): ChartFrame {
  const formats = useFormat();
  const labelWidth = useLabelWidth();
  const low = domain?.[0];
  const high = domain?.[1];
  const extent = useMemo(
    () => extentOf(references, low === undefined || high === undefined ? undefined : [low, high]),
    [references, low, high],
  );
  const flat = plot.top === 0 && plot.floor === 0;
  const unit =
    format === "money" && scale === "minor"
      ? 10 ** (exponent ?? currencyDigits(currency ?? formats.currency))
      : 1;
  const whole = plot.whole && format !== "percent" && unit;
  const covers = useMemo(() => {
    if (extent === undefined && !flat) return undefined;
    const span: Domain = [FLAT_DOMAIN[0], FLAT_DOMAIN[1] * unit];
    const [least, most] = extent ?? span;
    return ([from, to]: Domain): Domain =>
      flat
        ? [Math.min(span[0], least), Math.max(span[1], most)]
        : [Math.min(from, least), Math.max(to, most)];
  }, [extent, flat, unit]);
  const compact = useValueTick(
    typeof format === "function" ? "number" : format,
    currency,
    scale,
    exponent,
  );
  const tick = typeof axis.y === "function" ? axis.y : compact;
  const roof = chartTop(plot, extent, unit);
  const valueSpan: readonly [number, number] = [chartFloor(plot, extent, roof), roof];
  const gutter =
    axis.y === false
      ? NO_AXIS
      : clamp(widestTick(tick, valueSpan, whole, labelWidth) + GUTTER_PAD, MIN_GUTTER, MAX_GUTTER);
  const firstLabel = axis.x === false ? 0 : labelWidth(plot.labels[0] ?? "") / 2;
  const lastLabel = axis.x === false ? 0 : labelWidth(plot.labels.at(-1) ?? "") / 2;
  return {
    covers,
    whole,
    tick,
    margin: {
      top: axis.y === false ? TOP_PX : TOP_WITH_TICKS_PX,
      bottom: axis.x === false ? NO_AXIS : AXIS_PX,
      left: timeline ? Math.max(NO_AXIS, firstLabel) : 0,
      right: timeline ? Math.max(gutter, lastLabel) : gutter,
    },
  };
}

function useChartPoints(
  plot: Plot,
  data: readonly ChartRow[] | undefined,
  x: string,
  value: (amount: number) => string,
  comparison: string,
) {
  const { t } = useTranslation();
  const titleOf = (index: number): string => {
    const date = plot.at[index];
    if (plot.dates === undefined || date === undefined) {
      return String(data?.[index]?.[x] ?? "");
    }
    const full = plot.dates.full(date);
    return plot.dates.week ? t(($) => $.chart.week, { date: full }) : full;
  };
  const pointOf = (index: number): ChartPoint => {
    const row = plot.rows[index] ?? {};
    return {
      index,
      label: titleOf(index),
      date: plot.at[index],
      row: data?.[index] ?? {},
      values: plot.series.map((item) => {
        const known = toNumber(row[item.key]);
        const amount = known ?? 0;
        const previous = item.compare === undefined ? undefined : toNumber(row[item.compare]);
        return {
          key: item.key,
          label: item.label,
          color: item.color,
          value: amount,
          text: known === undefined ? t(($) => $.chart.noValue) : value(amount),
          ...(previous === undefined ? {} : { previous, previousText: value(previous) }),
        };
      }),
    };
  };
  const spoken = (index: number): string => {
    const point = pointOf(index);
    const values = point.values
      .map((item) =>
        item.previousText === undefined
          ? t(($) => $.chart.value, { series: item.label, value: item.text })
          : t(($) => $.chart.compared, {
              series: item.label,
              value: item.text,
              comparison,
              previous: item.previousText,
            }),
      )
      .join(", ");
    return t(($) => $.chart.point, { date: point.label, values });
  };
  const summarize = (references: readonly ChartReference[]): string => {
    const count = plot.rows.length;
    if (count === 0) return "";
    const first = plot.series[0]?.key ?? "";
    const peak = plot.rows.reduce<number>(
      (best, row, index) =>
        numberOf(row[first]) > numberOf((plot.rows[best] ?? {})[first]) ? index : best,
      0,
    );
    const marks = references.map((line) =>
      line.label === undefined
        ? t(($) => $.chart.referenceAt, { value: value(line.value) })
        : t(($) => $.chart.reference, { label: line.label, value: value(line.value) }),
    );
    return [
      t(($) => $.chart.summary, {
        count,
        first: titleOf(0),
        last: titleOf(count - 1),
        max: value(numberOf(plot.rows[peak]?.[first])),
        at: titleOf(peak),
      }),
      ...marks,
    ].join(" ");
  };
  return { pointOf, spoken, summarize };
}

function withTotals(
  items: readonly ChartLegendItem[],
  data: readonly ChartRow[] | undefined,
  value: (amount: number) => string,
): readonly ChartLegendItem[] {
  return items.map((item) =>
    item.compare
      ? item
      : {
          ...item,
          total: value((data ?? []).reduce((sum, row) => sum + (toNumber(row[item.key]) ?? 0), 0)),
        },
  );
}

function markersOf(
  plot: Plot,
  key: string,
): { readonly showMarkers?: true; readonly markerAt?: (index: number) => boolean } {
  if (plot.rows.length < DOTS_BELOW) return { showMarkers: true };
  const known = (index: number) => toNumber(plot.rows[index]?.[key]) !== undefined;
  const alone = (index: number) => known(index) && !known(index - 1) && !known(index + 1);
  return plot.rows.some((_, index) => alone(index)) ? { showMarkers: true, markerAt: alone } : {};
}

function useHiddenSeries(): readonly [ReadonlySet<string>, (key: string) => void] {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(NO_KEYS);
  const toggle = (key: string) =>
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  return [hidden, toggle];
}

function idList(ids: readonly (string | undefined)[]): string | undefined {
  return ids.filter((part) => part !== undefined).join(" ") || undefined;
}

function useReveal(kind: ChartKind, plot: Plot) {
  const reduced = useReducedMotion() ?? false;
  const signature = `${kind}:${String(plot.rows.length)}:${plot.series.map((item) => item.key).join(",")}`;
  return { revealSignature: signature, ...(reduced ? { animationDuration: 0 } : {}) };
}

function TimelinePlot({
  kind,
  plot,
  frame,
  axis,
  references,
  active,
  content,
}: PlotProps): ReactElement {
  const reveal = useReveal(kind, plot);
  const xAxis = axis.x;
  const niceTick = (date: Date): string =>
    typeof xAxis === "function" ? xAxis(date) : (plot.dates?.tick(date) ?? "");
  return (
    <AreaChart
      data={plot.rows}
      xDataKey={X_KEY}
      aspectRatio="auto"
      className="h-full"
      margin={frame.margin}
      {...(frame.covers === undefined ? {} : { yDomain: frame.covers })}
      {...reveal}
    >
      <ChartGrid integer={frame.whole} />
      {references.length === 0 ? null : <ReferenceLines lines={references} />}
      {plot.series.flatMap((item) => [
        ...(item.compare === undefined
          ? []
          : [
              <Area
                key={`${item.key}:compare`}
                dataKey={item.compare}
                stroke={COMPARE_COLOR}
                fill={COMPARE_COLOR}
                fillOpacity={0}
                strokeWidth={1}
                dashArray={DASH}
                dashFromIndex={0}
                showHighlight={false}
              />,
            ]),
        <Area
          key={item.key}
          dataKey={item.key}
          stroke={item.color}
          fill={item.color}
          strokeWidth={1.5}
          {...markersOf(plot, item.key)}
          markers={{ radius: DOT_RADIUS, strokeWidth: 0 }}
          {...(item.dash ? { dashArray: DASH, dashFromIndex: 0 } : {})}
          {...(kind === "line" ? { fillOpacity: 0 } : {})}
        />,
      ])}
      {xAxis === false ? null : plot.dates?.bucket === "hour" ? (
        <XAxis tickMode="nice" formatTick={niceTick} />
      ) : (
        <XAxis tickMode="data" labels={plot.labels} />
      )}
      {axis.y === false ? null : <ChartYAxis format={frame.tick} integer={frame.whole} />}
      <ChartTooltip content={content} showDatePill={false} className="max-w-full" />
      <FocusPoint index={active} />
    </AreaChart>
  );
}

function BarPlot({
  kind,
  plot,
  frame,
  axis,
  references,
  active,
  content,
}: PlotProps): ReactElement {
  const reveal = useReveal(kind, plot);
  return (
    <BarChart
      data={plot.rows}
      xDataKey={X_KEY}
      stacked={kind === "stacked-bar"}
      aspectRatio="auto"
      className="h-full"
      margin={frame.margin}
      {...(frame.covers === undefined ? {} : { valueDomain: frame.covers })}
      {...reveal}
    >
      <ChartGrid integer={frame.whole} />
      {plot.series.map((item) => (
        <Bar key={item.key} dataKey={item.key} fill={item.color} lineCap="butt" />
      ))}
      {references.length === 0 ? null : <ReferenceLines lines={references} />}
      {kind === "stacked-bar"
        ? null
        : plot.series.flatMap((item) =>
            item.compare === undefined
              ? []
              : [
                  <CompareLine
                    key={`${item.key}:compare`}
                    dataKey={item.compare}
                    color={COMPARE_COLOR}
                  />,
                ],
          )}
      {axis.x === false ? null : <ChartBarAxis labels={plot.labels} />}
      {axis.y === false ? null : <ChartYAxis format={frame.tick} integer={frame.whole} />}
      <ChartTooltip content={content} showDatePill={false} className="max-w-full" />
      <FocusPoint index={active} />
    </BarChart>
  );
}

function PlotState({
  state,
  empty,
  onRetry,
}: {
  readonly state: Exclude<ChartState, "ready">;
  readonly empty: ReactNode;
  readonly onRetry: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (state === "loading") {
    return (
      <>
        <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
        <Skeleton className="size-full" />
      </>
    );
  }
  if (state === "error") {
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-1">
        <span className="text-sm text-text-secondary">{t(($) => $.chart.failed)}</span>
        {onRetry === undefined ? null : (
          <Button variant="ghost" size="sm" onClick={onRetry}>
            {t(($) => $.chart.retry)}
          </Button>
        )}
      </div>
    );
  }
  return empty === undefined ? <Message>{t(($) => $.chart.empty)}</Message> : <>{empty}</>;
}

export function ChartCanvas({
  kind = "bar",
  label,
  bucket,
  format,
  currency,
  scale,
  exponent,
  compareLabel,
  tooltip,
  tooltipTitle,
  legend,
  description,
  summary: summaryLine,
  axis = {},
  empty,
  references = NO_REFERENCES,
  domain,
  className,
  data: given,
  x,
  series,
  status = "ready",
  onRetry,
}: ChartCanvasProps): ReactElement {
  const { t } = useTranslation();
  const formats = useFormat();
  const data = useMemo(() => (given === undefined ? undefined : chartRows(given)), [given]);
  const summaryId = useId();
  const descriptionId = useId();
  const lineId = useId();
  const [active, setActive] = useState<number | null>(null);
  const [hidden, toggle] = useHiddenSeries();
  const timeline = kind === "line" || kind === "area";
  const xAxis = axis.x;
  const all = plotSeries(series);
  const shownSeries = hidden.size === 0 ? all : all.filter((item) => !hidden.has(item.key));
  const plot = plotOf(data ?? [], x, shownSeries, {
    dateFormat: formats.dateFormat,
    timeZone: formats.timeZone,
    timeline,
    ...(bucket === undefined ? {} : { bucket }),
    ...(typeof xAxis === "function" ? { tick: xAxis } : {}),
  });
  const value = useValueFormat(format, currency, scale, exponent);
  const frame = useChartFrame(plot, {
    format,
    currency,
    scale,
    exponent,
    domain,
    references,
    axis,
    timeline,
  });
  const comparison = compareLabel ?? t(($) => $.chart.previous);
  const { pointOf, spoken, summarize } = useChartPoints(plot, data, x, value, comparison);
  const listed = legendItems({ ...plot, series: all }, hidden, comparison, kind !== "stacked-bar");
  const items = legend === "totals" ? withTotals(listed, data, value) : listed;
  const count = plot.rows.length;
  const state = chartState(status, data, count);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (state !== "ready") return;
    const next = nextIndex(event.key, active, count);
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };
  const shownLegend =
    state === "ready" && legend !== false && (legend !== undefined || items.length > 1);
  const line =
    state !== "ready" || summaryLine === undefined
      ? undefined
      : typeof summaryLine === "function"
        ? summaryLine(Array.from({ length: count }, (_, index) => pointOf(index)))
        : summaryLine;
  const describedBy = idList([
    description === undefined ? undefined : descriptionId,
    line === undefined || line === null ? undefined : lineId,
    state === "ready" ? summaryId : undefined,
  ]);
  const content: TooltipContent = ({ index }) => {
    const own = pointOf(index);
    const point = tooltipTitle === undefined ? own : { ...own, label: tooltipTitle(own) };
    return (
      <div data-slot="chart-tooltip">
        {tooltip === undefined ? <TooltipCard point={point} /> : tooltip(point)}
      </div>
    );
  };
  const plotProps: PlotProps = { kind, plot, frame, axis, references, active, content };
  return (
    <div data-slot="chart" className={cn("flex h-56 min-w-0 flex-col gap-2", className)}>
      {description === undefined ? null : (
        <p id={descriptionId} data-slot="chart-description" className="text-xs text-text-secondary">
          {description}
        </p>
      )}
      {line === undefined || line === null ? null : (
        <p
          id={lineId}
          data-slot="chart-summary"
          className="text-sm font-medium text-text-strong tabular-nums"
        >
          {line}
        </p>
      )}
      {shownLegend ? (
        typeof legend === "function" ? (
          legend(items)
        ) : (
          <Legend items={items} {...(legend === "toggle" ? { onToggle: toggle } : {})} />
        )
      ) : null}
      <div
        data-slot="chart-plot"
        role="group"
        tabIndex={state === "ready" ? 0 : undefined}
        aria-label={label}
        aria-roledescription={t(($) => $.chart.role)}
        aria-describedby={describedBy}
        aria-busy={state === "loading" ? true : undefined}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        className="relative min-h-24 min-w-0 flex-1 rounded-sm outline-none focus-visible:focus-ring"
      >
        {state !== "ready" ? (
          <PlotState state={state} empty={empty} onRetry={onRetry} />
        ) : timeline ? (
          <TimelinePlot {...plotProps} />
        ) : (
          <BarPlot {...plotProps} />
        )}
      </div>
      {state === "ready" ? (
        <>
          <span id={summaryId} className="sr-only">
            {summarize(references)}
          </span>
          <span data-slot="chart-announcer" role="status" className="sr-only">
            {active === null ? "" : spoken(active)}
          </span>
        </>
      ) : null}
    </div>
  );
}
