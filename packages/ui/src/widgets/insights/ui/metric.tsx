import { useMemo } from "react";
import type { ReactElement } from "react";
import { Chrome, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { useAdmin } from "@/shared/api";
import { useWidgetPeriod } from "../model/period";
import { metricSpec, resourceNamed } from "../model/spec";
import type { MetricOptions } from "../model/spec";
import { useChoiceLabel } from "./period-control";
import { MetricTile } from "./tiles";
import { TodayMetric } from "./today";
import { ValueMetric } from "./value-metric";
import type { MetricValueOptions } from "./value-metric";

export interface MetricResourceProps extends MetricOptions, WidgetChrome {
  readonly resource: string;
  readonly variant?: "trend" | "number" | "today";
  readonly value?: never;
}

export interface MetricValueProps extends MetricValueOptions, WidgetChrome {
  readonly resource?: never;
}

export type MetricProps = MetricResourceProps | MetricValueProps;

function MetricBody({
  resource: name,
  variant = "trend",
  ...options
}: Omit<MetricResourceProps, keyof WidgetChrome>): ReactElement | null {
  const admin = useAdmin();
  const period = useWidgetPeriod(variant !== "today");
  const choiceLabel = useChoiceLabel();
  const resource = resourceNamed(admin, name, "Metric");
  const { metric, time, filters, label, polarity, source, format } = options;
  const spec = useMemo(
    () =>
      metricSpec(
        resource,
        {
          ...(metric === undefined ? {} : { metric }),
          ...(time === undefined ? {} : { time }),
          ...(filters === undefined ? {} : { filters }),
          ...(label === undefined ? {} : { label }),
          ...(polarity === undefined ? {} : { polarity }),
          ...(source === undefined ? {} : { source }),
          ...(format === undefined ? {} : { format }),
        },
        "Metric",
      ),
    [resource, metric, time, filters, label, polarity, source, format],
  );
  if (variant === "today") return <TodayMetric spec={spec} today={period.windows.today} />;
  return (
    <MetricTile
      spec={spec}
      windows={period.windows}
      bucket={period.bucket}
      period={choiceLabel(period.choice, period.windows)}
      chart={variant === "trend"}
    />
  );
}

export function Metric(props: MetricProps): ReactElement {
  if (props.resource === undefined) {
    const [chrome, rest] = splitChrome(props);
    return (
      <Chrome chrome={chrome}>
        <ValueMetric {...rest} />
      </Chrome>
    );
  }
  const [chrome, rest] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <MetricBody {...rest} />
    </Chrome>
  );
}
