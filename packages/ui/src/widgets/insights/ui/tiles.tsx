import type { AdminResource, AggregateBucket, FieldDef, Query } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { searchFor, SiteIcon, useSiteDomain } from "@/entities/resource";
import { ROUTE_PATHS, statusStyle, useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import type { PeriodWindows, TimeBucket } from "@/shared/lib";
import { Delta } from "@/shared/ui/blocks";
import { Amount, StatusText } from "@/shared/ui/data";
import { Button, Skeleton } from "@/shared/ui/shadcn";
import type { MetricSpec } from "../model/spec";
import { useGroups, useMetricSeries } from "../model/series";
import type { Loaded } from "../model/series";
import { useMetricFormat } from "../model/use-metric-format";
import { Unsupported, useChrome } from "./frame";
import { MetricChart } from "./chart";

const SHARE_ROWS = 8;
const EQUALS = "eq";
const SEGMENT_GAP = 2;

export function BigValue({
  value,
  money,
  size,
  text,
}: {
  readonly value: number;
  readonly money: boolean;
  readonly size: "headline" | "tile";
  readonly text: string;
}): ReactElement {
  const className = cn(
    "block font-semibold text-text-strong tabular-nums trim-cap",
    size === "headline" ? "text-2xl" : "text-xl",
  );
  return (
    <span data-slot="big-number" className={className}>
      {money ? <Amount value={value} dimCents /> : text}
    </span>
  );
}

export function TileFrame({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  const { className, actions } = useChrome();
  return (
    <div data-slot="tile" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 text-xs font-medium text-text-secondary trim-cap">{label}</span>
        {actions === undefined ? null : <span className="ms-auto flex shrink-0">{actions}</span>}
      </span>
      {children}
    </div>
  );
}

export function Failed({ retry }: { readonly retry?: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-start gap-1 pt-1">
      <span className="text-sm text-text-secondary">{t(($) => $.dashboard.failed)}</span>
      {retry === undefined ? null : (
        <Button variant="ghost" size="sm" className="-ms-2" onClick={retry}>
          {t(($) => $.dashboard.retry)}
        </Button>
      )}
    </div>
  );
}

export function Pending(): ReactElement {
  return (
    <div aria-busy className="flex flex-col gap-3 pt-1">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-3 w-40" />
      <Skeleton className="h-20 w-full" />
    </div>
  );
}

function MetaLine({
  current,
  previous,
  polarity,
  period,
  compare,
  format,
}: {
  readonly current: number;
  readonly previous: number;
  readonly polarity: MetricSpec["polarity"];
  readonly period: string;
  readonly compare: boolean;
  readonly format: ReturnType<typeof useMetricFormat>;
}): ReactElement {
  const { t } = useTranslation();
  if (!compare) {
    return <span className="text-xs text-text-secondary trim-cap">{period}</span>;
  }
  return (
    <span data-slot="meta-line" className="flex items-baseline gap-2 text-xs trim-cap">
      <Delta value={current} previous={previous} polarity={polarity} />
      <span className="truncate text-text-secondary tabular-nums">
        {t(($) => $.dashboard.previous, { value: format.value(previous) })}
      </span>
    </span>
  );
}

export function MetricTile({
  spec,
  windows,
  bucket,
  period,
  chart = true,
}: {
  readonly spec: MetricSpec;
  readonly windows: PeriodWindows;
  readonly bucket: TimeBucket;
  readonly period: string;
  readonly chart?: boolean;
}): ReactElement | null {
  const compare = windows.previous !== undefined;
  const format = useMetricFormat(spec);
  const series = useMetricSeries(spec, windows, bucket);
  if (series.status === "missing") return <Unsupported title={format.label} />;
  return (
    <TileFrame label={format.label}>
      {series.status === "failed" ? (
        <Failed retry={series.retry} />
      ) : series.status !== "ready" ? (
        <Pending />
      ) : (
        <>
          <BigValue
            value={series.data.current}
            money={format.money}
            size="tile"
            text={format.value(series.data.current)}
          />
          <MetaLine
            current={series.data.current}
            polarity={spec.polarity}
            previous={series.data.previous}
            period={period}
            compare={compare}
            format={format}
          />
          {chart ? (
            <MetricChart
              points={series.data.points}
              metric={format}
              compare={compare}
              bucket={bucket}
              legend={false}
              className="h-auto min-h-28 flex-1 pt-1"
            />
          ) : null}
        </>
      )}
    </TileFrame>
  );
}

function shareOf(value: number, total: number): number {
  return total === 0 ? 0 : value / total;
}

export interface ShareItem {
  readonly key: string;
  readonly label: ReactNode;
  readonly value: number;
  readonly hue?: string;
  readonly color?: string;
  readonly link?: (className: string, children: ReactNode) => ReactElement;
}

const SHARE_ROW =
  "-mx-2 grid h-6 grid-cols-[minmax(0,1fr)_auto_48px] items-center gap-2 rounded-md px-2 outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset";

export function ShareTile({
  title,
  meta,
  items,
  format,
}: {
  readonly title: string;
  readonly meta?: ReactNode;
  readonly items: readonly ShareItem[];
  readonly format: (value: number) => string;
}): ReactElement {
  const numbers = useFormat();
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const percent = numbers.numberFormat({
    style: "percent",
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  });
  return (
    <TileFrame label={title}>
      <BigValue value={total} money={false} size="tile" text={format(total)} />
      {meta === undefined ? null : (
        <span className="text-xs text-text-secondary trim-cap">{meta}</span>
      )}
      <div
        data-slot="stacked-bar"
        data-chart="stacked-bar"
        className="mt-1 flex h-2 w-full overflow-hidden rounded-xs"
        style={{ gap: SEGMENT_GAP }}
      >
        {items.map((item) => (
          <span
            key={item.key}
            data-hue={item.color === undefined ? (item.hue ?? "neutral") : undefined}
            className={cn("h-full min-w-1", item.color === undefined && "bg-hue-dot")}
            style={{
              flexGrow: item.value,
              ...(item.color === undefined ? {} : { background: item.color }),
            }}
          />
        ))}
      </div>
      <ul className="flex flex-col">
        {items.slice(0, SHARE_ROWS).map((item) => {
          const content = (
            <>
              {item.label}
              <span className="text-end text-sm font-medium text-text-strong tabular-nums">
                {format(item.value)}
              </span>
              <span className="text-end text-xs text-text-secondary tabular-nums">
                {percent.format(shareOf(item.value, total))}
              </span>
            </>
          );
          return (
            <li key={item.key} data-slot="share-row">
              {item.link === undefined ? (
                <span className={SHARE_ROW}>{content}</span>
              ) : (
                item.link(SHARE_ROW, content)
              )}
            </li>
          );
        })}
      </ul>
    </TileFrame>
  );
}

export function StatusTile({
  resource,
  field,
  title: configured,
  filters = [],
  scope = [],
  period,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly title?: string;
  readonly filters?: Query["filters"];
  readonly scope?: Query["filters"];
  readonly period: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const { statuses } = useSettings();
  const site = useSiteDomain();
  const groups: Loaded<readonly AggregateBucket[]> = useGroups(resource, field, { fn: "count" }, [
    ...filters,
    ...scope,
  ]);
  const title =
    configured ??
    t(($) => $.dashboard.tiles.status, {
      resource: label.resource(resource.def),
      field: label.field(resource.def, field).toLocaleLowerCase(),
    });
  if (groups.status === "missing") return <Unsupported title={title} />;
  if (groups.status !== "ready") {
    return (
      <TileFrame label={title}>
        {groups.status === "failed" ? <Failed retry={groups.retry} /> : <Pending />}
      </TileFrame>
    );
  }
  const ordered = (field.enumValues ?? []).flatMap((value) => {
    const bucket = groups.data.find((item) => item.key === String(value));
    return bucket === undefined ? [] : [{ value, count: bucket.value }];
  });
  const items = ordered.map(({ value, count }): ShareItem => {
    const style = statusStyle(statuses, resource.def.name, field.name, value);
    const only: Query["filters"] = [{ field: field.name, op: EQUALS, value }];
    const name = label.enumValue(resource.def, field, value);
    const domain = site(resource.def, field, value);
    return {
      key: String(value),
      value: count,
      ...(style === undefined ? {} : { hue: style.hue }),
      label:
        style === undefined ? (
          <span className="flex min-w-0 items-center gap-1.5">
            {domain === undefined ? null : <SiteIcon domain={domain} fallback={null} />}
            <span className="truncate text-sm">{name}</span>
          </span>
        ) : (
          <StatusText kind={style.glyph} hue={style.hue} label={name} />
        ),
      link: (className, children) => (
        <Link
          to={ROUTE_PATHS.list}
          params={{ resource: resource.def.name }}
          search={searchFor(resource, {
            filters: [...filters.filter((item) => item.field !== field.name), ...only],
            sort: [],
            page: { kind: "offset", page: 1, perPage: 50 },
          })}
          className={className}
        >
          {children}
        </Link>
      ),
    };
  });
  return (
    <ShareTile
      title={title}
      meta={t(($) => $.dashboard.statusMeta, {
        resource: label.resourceInline(resource.def),
        period,
      })}
      items={items}
      format={(value) => format.number(value)}
    />
  );
}
