import type { ReactElement, ReactNode } from "react";
import { ChartCanvas, SparklineCanvas } from "@/shared/ui/chart";
import type { ChartData, ChartOptions, SparklineData, SparklineOptions } from "@/shared/ui/chart";
import type { SeriesPoint, TimeBucket } from "@/shared/lib";
import { useMetric } from "../model/headless";
import { Chrome, Unsupported, WidgetFrame } from "./frame";
import type { MetricFormat } from "../model/use-metric-format";
import { useWidgetPeriod } from "../model/period";
import type { MetricOptions } from "../model/spec";

const DATE = "date";
const CURRENT = "current";
const PREVIOUS = "previous";

interface ChartHeading {
  readonly title?: string;
  readonly actions?: ReactNode;
}

export type ChartDataProps = ChartOptions &
  ChartData &
  ChartHeading & {
    readonly resource?: never;
  };

export type ChartResourceProps = ChartOptions &
  MetricOptions &
  ChartHeading & {
    readonly resource: string;
    readonly data?: never;
    readonly x?: never;
    readonly series?: never;
  };

export type ChartProps = ChartDataProps | ChartResourceProps;

function seriesLabel(series: ChartData["series"]): string {
  return series
    .map((item) => (typeof item === "string" ? item : (item.label ?? item.key)))
    .join(", ");
}

export function MetricChart({
  points,
  metric,
  compare,
  bucket,
  onRetry,
  axis,
  ...options
}: ChartOptions & {
  readonly points: readonly SeriesPoint[] | undefined;
  readonly metric: MetricFormat;
  readonly compare: boolean;
  readonly bucket: TimeBucket;
  readonly onRetry?: () => void;
}): ReactElement {
  const rows = points?.map((point) => ({
    [DATE]: point.key,
    [CURRENT]: point.current,
    [PREVIOUS]: point.previous,
  }));
  return (
    <ChartCanvas
      kind="area"
      bucket={bucket}
      {...options}
      label={metric.label}
      format={metric.value}
      axis={{ y: metric.tick, ...axis }}
      data={rows}
      status={onRetry === undefined ? "ready" : "error"}
      {...(onRetry === undefined ? {} : { onRetry })}
      x={DATE}
      series={[{ key: CURRENT, label: metric.label, ...(compare ? { compare: PREVIOUS } : {}) }]}
    />
  );
}

function ResourceChart({
  resource,
  metric,
  time,
  filters,
  source,
  polarity,
  label,
  format,
  axis,
  ...options
}: ChartResourceProps): ReactElement | null {
  const period = useWidgetPeriod();
  const state = useMetric({
    resource,
    ...(metric === undefined ? {} : { metric }),
    ...(time === undefined ? {} : { time }),
    ...(filters === undefined ? {} : { filters }),
    ...(source === undefined ? {} : { source }),
    ...(polarity === undefined ? {} : { polarity }),
    ...(label === undefined ? {} : { label }),
    ...(format === undefined ? {} : { format }),
  });
  if (state.status === "unsupported") return <Unsupported title={state.format.label} />;
  return (
    <MetricChart
      {...options}
      points={state.series?.points}
      metric={state.format}
      compare={period.windows.previous !== undefined}
      bucket={period.bucket}
      {...(axis === undefined ? {} : { axis })}
      {...(state.status === "failed" ? { onRetry: state.retry } : {})}
    />
  );
}

function Plain(props: ChartProps): ReactElement | null {
  if (props.resource !== undefined) return <ResourceChart {...props} />;
  return <ChartCanvas {...props} label={props.label ?? seriesLabel(props.series)} />;
}

export function Chart(props: ChartProps): ReactElement | null {
  const { title, actions } = props;
  if (title === undefined && actions === undefined) return <Plain {...props} />;
  const heading =
    title ??
    props.label ??
    (props.resource === undefined ? seriesLabel(props.series) : props.resource);
  return (
    <Chrome chrome={actions === undefined ? {} : { actions }}>
      <WidgetFrame title={heading} slot="chart-card">
        <Plain {...props} />
      </WidgetFrame>
    </Chrome>
  );
}

export type SparklineDataProps = SparklineOptions &
  SparklineData & {
    readonly resource?: never;
  };

export type SparklineResourceProps = SparklineOptions &
  MetricOptions & {
    readonly resource: string;
    readonly data?: never;
    readonly x?: never;
    readonly y?: never;
  };

export type SparklineProps = SparklineDataProps | SparklineResourceProps;

function ResourceSparkline({
  resource,
  metric,
  time,
  filters,
  source,
  polarity,
  label,
  format,
  ...options
}: SparklineResourceProps): ReactElement | null {
  const period = useWidgetPeriod();
  const state = useMetric({
    resource,
    ...(metric === undefined ? {} : { metric }),
    ...(time === undefined ? {} : { time }),
    ...(filters === undefined ? {} : { filters }),
    ...(source === undefined ? {} : { source }),
    ...(polarity === undefined ? {} : { polarity }),
    ...(label === undefined ? {} : { label }),
    ...(format === undefined ? {} : { format }),
  });
  if (state.status === "unsupported") return <Unsupported title={state.format.label} />;
  if (state.status === "failed") return null;
  return (
    <SparklineCanvas
      bucket={period.bucket}
      {...options}
      label={state.format.label}
      format={state.format.value}
      data={state.series?.points.map((point) => ({ [DATE]: point.key, [CURRENT]: point.current }))}
      x={DATE}
      y={CURRENT}
    />
  );
}

export function Sparkline(props: SparklineProps): ReactElement | null {
  if (props.resource !== undefined) return <ResourceSparkline {...props} />;
  return <SparklineCanvas {...props} />;
}
