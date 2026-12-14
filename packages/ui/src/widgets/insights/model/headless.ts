import type { AggregateBucket, AggregateRequest } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { aggregateQuery } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useFormat } from "@/shared/i18n";
import { useWidgetPeriod } from "./period";
import { isUnsupported, useMetricSeries } from "./series";
import type { MetricSeries } from "./series";
import { metricSpec, resourceNamed } from "./spec";
import type { MetricOptions } from "./spec";
import { useMetricFormat } from "./use-metric-format";
import type { MetricFormat } from "./use-metric-format";

export type HeadlessStatus = "loading" | "ready" | "unsupported" | "failed";

export interface AggregateState {
  readonly status: HeadlessStatus;
  readonly buckets: readonly AggregateBucket[];
  readonly retry: () => void;
}

export interface MetricState {
  readonly status: HeadlessStatus;
  readonly series: MetricSeries | undefined;
  readonly format: MetricFormat;
  readonly retry: () => void;
}

const NO_BUCKETS: readonly AggregateBucket[] = [];
const NOTHING = (): void => undefined;

export function useAggregate(resource: string, request: AggregateRequest): AggregateState {
  const admin = useAdmin();
  const { timeZone } = useFormat();
  const target = resourceNamed(admin, resource, "useAggregate");
  const query = useQuery({ ...aggregateQuery(target, request, timeZone), retry: false });
  const retry = () => void query.refetch();
  if (query.error !== null) {
    return {
      status: isUnsupported(query.error) ? "unsupported" : "failed",
      buckets: NO_BUCKETS,
      retry,
    };
  }
  if (query.data === undefined) return { status: "loading", buckets: NO_BUCKETS, retry };
  return { status: "ready", buckets: query.data, retry };
}

export function useMetric(options: MetricOptions & { readonly resource: string }): MetricState {
  const admin = useAdmin();
  const period = useWidgetPeriod();
  const target = resourceNamed(admin, options.resource, "useMetric");
  const { metric, time, filters, label, polarity, source, format: formatter } = options;
  const spec = useMemo(
    () =>
      metricSpec(
        target,
        {
          ...(metric === undefined ? {} : { metric }),
          ...(time === undefined ? {} : { time }),
          ...(filters === undefined ? {} : { filters }),
          ...(label === undefined ? {} : { label }),
          ...(polarity === undefined ? {} : { polarity }),
          ...(source === undefined ? {} : { source }),
          ...(formatter === undefined ? {} : { format: formatter }),
        },
        "useMetric",
      ),
    [target, metric, time, filters, label, polarity, source, formatter],
  );
  const format = useMetricFormat(spec);
  const series = useMetricSeries(spec, period.windows, period.bucket);
  switch (series.status) {
    case "ready":
      return { status: "ready", series: series.data, format, retry: NOTHING };
    case "failed":
      return { status: "failed", series: undefined, format, retry: series.retry };
    case "missing":
      return { status: "unsupported", series: undefined, format, retry: NOTHING };
    case "loading":
      return { status: "loading", series: undefined, format, retry: NOTHING };
    default: {
      const never: never = series;
      return never;
    }
  }
}
