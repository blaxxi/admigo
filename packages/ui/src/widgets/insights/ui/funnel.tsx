import type { FieldDef, Query } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { breakdownField, isNegativeValue, searchFor } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import type { MetricPolarity } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { BlockLink, Delta, useValueFormat } from "@/shared/ui/blocks";
import type { MoneyScale, ValueFormat } from "@/shared/ui/blocks";
import { usePeriodScope } from "../model/period";
import { usePolarity } from "../model/polarity";
import { useGroups } from "../model/series";
import { COUNT, fieldNamed, resourceNamed } from "../model/spec";
import { Chrome, Quiet, RowsPending, Unsupported, WidgetFrame, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { Failed } from "./tiles";

type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

export interface FunnelResourceProps extends WidgetChrome {
  readonly resource: string;
  readonly field?: string;
  readonly steps?: readonly EnumValue[];
  readonly filters?: Query["filters"];
  readonly label?: string;
  readonly time?: string | false;
}

export interface FunnelValueStep {
  readonly label: string;
  readonly name?: string;
  readonly value: number;
  readonly previous?: number;
  readonly href?: string;
}

export interface FunnelValueProps extends WidgetChrome {
  readonly label: string;
  readonly steps: readonly FunnelValueStep[] | undefined;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly resource?: never;
}

export type FunnelProps = FunnelResourceProps | FunnelValueProps;

export interface FunnelStep {
  readonly value: EnumValue;
  readonly count: number;
  readonly reached: number;
}

export interface FunnelPlan {
  readonly steps: readonly FunnelStep[];
  readonly dropped: number;
}

const MIN_WIDTH = 0.06;

export function funnelPlan(
  values: readonly EnumValue[],
  steps: readonly EnumValue[],
  counts: ReadonlyMap<string, number>,
): FunnelPlan {
  const countOf = (value: EnumValue) => counts.get(String(value)) ?? 0;
  const planned = steps.map((value, index) => ({
    value,
    count: countOf(value),
    reached: steps.slice(index).reduce<number>((sum, step) => sum + countOf(step), 0),
  }));
  const dropped = values
    .filter((value) => !steps.includes(value))
    .reduce<number>((sum, value) => sum + countOf(value), 0);
  return { steps: planned, dropped };
}

export function defaultSteps(field: FieldDef): readonly EnumValue[] {
  return (field.enumValues ?? []).filter((value) => !isNegativeValue(value));
}

interface PlannedStep {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly previous?: number;
  readonly polarity?: MetricPolarity;
  readonly caption: string;
  readonly link?: (className: string, children: ReactNode) => ReactElement;
}

const STEP =
  "group/step col-span-3 grid grid-cols-subgrid items-center rounded-md outline-none focus-visible:focus-ring";
const ROW = "col-span-3 grid grid-cols-subgrid";

function FunnelSteps({
  steps,
  format,
  footer,
}: {
  readonly steps: readonly PlannedStep[];
  readonly format: (value: number) => string;
  readonly footer?: ReactNode;
}): ReactElement {
  const first = steps[0]?.value ?? 0;
  return (
    <ol
      data-chart="funnel"
      className="grid grid-cols-[minmax(0,7rem)_minmax(3rem,1fr)_auto] gap-x-3 gap-y-1.5"
    >
      {steps.map((step) => {
        const share = first === 0 ? 0 : step.value / first;
        const content = (
          <>
            <span className="truncate text-sm text-text">{step.label}</span>
            <span className="flex h-7 items-center justify-center rounded-sm bg-fill-subtle">
              <span
                data-slot="funnel-bar"
                className="h-full rounded-sm bg-chart-1 transition-opacity duration-fast group-hover/step:opacity-85"
                style={{ width: `${String(Math.max(MIN_WIDTH, share) * 100)}%` }}
              />
            </span>
            <span className="flex min-w-24 flex-col items-end">
              <span className="flex items-baseline gap-1.5 text-sm font-medium text-text-strong tabular-nums">
                {step.previous === undefined ? null : (
                  <Delta
                    value={step.value}
                    previous={step.previous}
                    polarity={step.polarity ?? "up-good"}
                    className="text-xs"
                  />
                )}
                {format(step.value)}
              </span>
              <span className="max-w-36 text-end text-xs text-pretty text-text-secondary tabular-nums">
                {step.caption}
              </span>
            </span>
          </>
        );
        return (
          <li key={step.key} data-slot="funnel-step" className={ROW}>
            {step.link === undefined ? (
              <div className={STEP}>{content}</div>
            ) : (
              step.link(STEP, content)
            )}
          </li>
        );
      })}
      {footer}
    </ol>
  );
}

function ValueFunnelBody({
  label: title,
  steps,
  format,
  currency,
  scale,
  exponent,
  status = "ready",
  onRetry,
}: Omit<FunnelValueProps, keyof WidgetChrome>): ReactElement {
  const { t } = useTranslation();
  const formats = useFormat();
  const polarity = usePolarity();
  const text = useValueFormat(format, currency, scale, exponent);
  const percent = formats.numberFormat({
    style: "percent",
    maximumFractionDigits: 0,
  });
  if (status === "error" || status === "loading" || steps === undefined) {
    return (
      <WidgetFrame title={title} slot="funnel">
        {status === "error" ? (
          <Failed {...(onRetry === undefined ? {} : { retry: onRetry })} />
        ) : (
          <RowsPending rows={4} />
        )}
      </WidgetFrame>
    );
  }
  const first = steps[0];
  const last = steps.at(-1);
  const planned = steps.map((step, index): PlannedStep => {
    const before = steps[index - 1];
    const href = step.href;
    return {
      key: `${String(index)}:${step.label}`,
      label: step.label,
      value: step.value,
      ...(step.previous === undefined ? {} : { previous: step.previous }),
      polarity: polarity(step.name),
      caption:
        before === undefined
          ? ""
          : t(($) => $.widgets.ofStep, {
              percent: percent.format(before.value === 0 ? 0 : step.value / before.value),
              step: before.label,
            }),
      ...(href === undefined
        ? {}
        : {
            link: (className: string, children: ReactNode) => (
              <BlockLink href={href} className={className}>
                {children}
              </BlockLink>
            ),
          }),
    };
  });
  const rate = (top: number | undefined, bottom: number | undefined) =>
    top === undefined || bottom === undefined || bottom === 0 ? undefined : top / bottom;
  const overall = rate(last?.value, first?.value);
  const before = rate(last?.previous, first?.previous);
  return (
    <WidgetFrame title={title} slot="funnel">
      {first === undefined || first.value === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <FunnelSteps
          steps={planned}
          format={text}
          footer={
            overall === undefined || steps.length < 2 ? null : (
              <li
                data-slot="funnel-overall"
                className="col-span-3 flex items-baseline justify-end gap-2 pt-1 text-xs text-text-secondary"
              >
                <span>
                  {t(($) => $.widgets.overall, { last: last?.label ?? "", first: first.label })}
                </span>
                <span className="font-medium text-text-strong tabular-nums">
                  {formats.percent(overall)}
                </span>
                {before === undefined ? null : (
                  <Delta value={overall} previous={before} mode="points" />
                )}
              </li>
            )
          }
        />
      )}
    </WidgetFrame>
  );
}

function FunnelBody({
  resource: name,
  field,
  steps,
  filters = [],
  label: title,
  time,
}: Omit<FunnelResourceProps, keyof WidgetChrome>): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const format = useFormat();
  const { statuses } = useSettings();
  const resource = resourceNamed(admin, name, "Funnel");
  const target =
    field === undefined
      ? breakdownField(resource.def, {
          has: (owner, candidate) => statuses[`${owner}.${candidate}`] !== undefined,
        })
      : fieldNamed(resource, field, "Funnel");
  if (target === undefined) throw new Error(`Funnel: "${name}" has no status field; pass field.`);
  const scope = usePeriodScope(resource, time, true);
  const groups = useGroups(resource, target, COUNT, [...filters, ...scope.filters]);
  const heading =
    title ??
    t(($) => $.widgets.funnel, {
      resource: label.resource(resource.def),
      field: label.field(resource.def, target).toLocaleLowerCase(),
    });
  if (groups.status === "missing") return <Unsupported title={heading} slot="funnel" />;
  const percent = format.numberFormat({
    style: "percent",
    maximumFractionDigits: 0,
  });
  if (groups.status !== "ready") {
    return (
      <WidgetFrame title={heading} slot="funnel">
        {groups.status === "failed" ? <Failed retry={groups.retry} /> : <RowsPending rows={4} />}
      </WidgetFrame>
    );
  }
  const counts = new Map(groups.data.map((bucket) => [String(bucket.key), bucket.value]));
  const plan = funnelPlan(target.enumValues ?? [], steps ?? defaultSteps(target), counts);
  const first = plan.steps[0]?.reached ?? 0;
  const firstLabel = label.enumValue(resource.def, target, plan.steps[0]?.value ?? "");
  const planned = plan.steps.map((step, index): PlannedStep => ({
    key: String(step.value),
    label: label.enumValue(resource.def, target, step.value),
    value: step.reached,
    caption:
      index === 0
        ? t(($) => $.widgets.reached, {
            percent: percent.format(first / (first + plan.dropped)),
            resource: label.resourceInline(resource.def),
          })
        : t(($) => $.widgets.fromFirst, {
            percent: percent.format(first === 0 ? 0 : step.reached / first),
            first: firstLabel,
          }),
    link: (className, children) => (
      <Link
        to={ROUTE_PATHS.list}
        params={{ resource: resource.def.name }}
        search={searchFor(resource, {
          filters: [
            ...filters.filter((item) => item.field !== target.name),
            { field: target.name, op: "eq", value: step.value },
          ],
          sort: [],
          page: { kind: "offset", page: 1, perPage: 50 },
        })}
        className={className}
      >
        {children}
      </Link>
    ),
  }));
  return (
    <WidgetFrame title={heading} slot="funnel">
      {first === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <FunnelSteps
          steps={planned}
          format={(value) => format.number(value)}
          footer={
            plan.dropped === 0 ? null : (
              <li className="col-span-3 grid grid-cols-subgrid items-center pt-1 text-sm text-text-secondary">
                <span className="truncate">{t(($) => $.widgets.dropped)}</span>
                <span />
                <span className="min-w-24 text-end tabular-nums">
                  {format.number(plan.dropped)}
                </span>
              </li>
            )
          }
        />
      )}
    </WidgetFrame>
  );
}

export function Funnel(props: FunnelProps): ReactElement {
  if (props.resource === undefined) {
    const [chrome, rest] = splitChrome(props);
    return (
      <Chrome chrome={chrome}>
        <ValueFunnelBody {...rest} />
      </Chrome>
    );
  }
  const [chrome, rest] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <FunnelBody {...rest} />
    </Chrome>
  );
}
