import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format as formatDate, parseISO, subDays } from "date-fns";
import { useMemo } from "react";
import type { ReactElement } from "react";
import type { Admin, AdminResource, SavedView } from "@admigo/core";
import { useAdmin } from "@/shared/api";
import { useTranslation } from "react-i18next";
import { countQuery, isBrowsable, ResourceIcon, searchFor } from "@/entities/resource";
import { ROUTE_PATHS, statusStyle, useSettings } from "@/shared/config";
import type { PeriodChoice } from "@/shared/lib";
import { CountBadge } from "@/shared/ui/data";
import { StatusGlyph } from "@/shared/ui/identity";
import { SparklineCanvas } from "@/shared/ui/chart";
import { Skeleton } from "@/shared/ui/shadcn";
import type { MetricSpec } from "../model/spec";
import { resourceNamed } from "../model/spec";

interface AttentionItem {
  readonly resource: AdminResource;
  readonly view: SavedView;
}
import { useResolved } from "../model/period";
import { useMetricSeries } from "../model/series";
import { useMetricFormat } from "../model/use-metric-format";
import { AlertQueues } from "./alert-queues";
import type { AlertQueuesProps } from "./alert-queues";
import { Unsupported } from "./frame";
import { BigValue, Failed } from "./tiles";

const ISO_DATE = "yyyy-MM-dd";
const BAR_DAYS = 7;
const BAR_HEIGHT = 32;
const WEEK: PeriodChoice = { preset: "7d", compare: "none" };

export function TodayMetric({
  spec,
  today,
}: {
  readonly spec: MetricSpec;
  readonly today: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useMetricFormat(spec);
  const day = parseISO(today);
  const days = Array.from({ length: BAR_DAYS }, (_, index) =>
    formatDate(subDays(day, BAR_DAYS - 1 - index), ISO_DATE),
  );
  const windows = useResolved(WEEK);
  const series = useMetricSeries(spec, windows, "day");
  if (series.status === "missing") return <Unsupported title={format.label} />;
  const valueOf = (key: string) =>
    series.status === "ready"
      ? (series.data.daily.find((bucket) => bucket.key === key)?.value ?? 0)
      : 0;
  const current = valueOf(today);
  const yesterday = valueOf(days.at(-2) ?? today);
  return (
    <div data-slot="today-metric" className="flex min-w-0 flex-col gap-2">
      <span className="text-xs font-medium text-text-secondary trim-cap">{format.label}</span>
      {series.status === "failed" ? (
        <Failed retry={series.retry} />
      ) : series.status !== "ready" ? (
        <div aria-busy className="flex flex-col gap-3">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-20" />
        </div>
      ) : (
        <>
          <BigValue
            value={current}
            money={format.money}
            size="headline"
            text={format.value(current)}
          />
          <span className="mt-0.5 text-xs text-text-secondary trim-cap">
            {t(($) => $.dashboard.yesterday)}{" "}
            <span className="font-medium text-text tabular-nums">{format.value(yesterday)}</span>
          </span>
          <SparklineCanvas
            kind="bar"
            highlight="last"
            label={format.label}
            format={format.value}
            data={days.map((key) => ({ date: key, value: valueOf(key) }))}
            x="date"
            height={BAR_HEIGHT}
            className="mt-1 max-w-52"
          />
        </>
      )}
    </div>
  );
}

function AttentionRow({ item }: { readonly item: AttentionItem }): ReactElement {
  const { statuses } = useSettings();
  const count = useQuery(countQuery(item.resource, item.view.query));
  const filter = item.view.query.filters[0];
  const name = item.resource.def.name;
  const named = (value: string) =>
    item.resource.def.fields
      .map((field) => statusStyle(statuses, name, field.name, value))
      .find((style) => style !== undefined);
  const style =
    filter === undefined
      ? undefined
      : (statusStyle(statuses, name, filter.field, filter.value) ?? named(filter.field));
  return (
    <li>
      <Link
        to={ROUTE_PATHS.list}
        params={{ resource: item.resource.def.name }}
        search={searchFor(item.resource, item.view.query)}
        className="group/row -mx-2 flex h-7 items-center gap-2 rounded-md px-2 text-sm text-text outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset"
      >
        {style === undefined ? (
          <ResourceIcon def={item.resource.def} className="size-3.5 shrink-0 text-icon" />
        ) : (
          <StatusGlyph kind={style.glyph} hue={style.hue} />
        )}
        <span className="truncate">{item.view.name}</span>
        <span className="ms-auto flex items-center gap-1.5">
          {count.data === undefined ? null : <CountBadge value={count.data} />}
          <HugeiconsIcon
            data-slot="chevron"
            icon={ArrowRight01Icon}
            strokeWidth={1.5}
            className="size-3 text-icon rtl:-scale-x-100"
          />
        </span>
      </Link>
    </li>
  );
}

export interface QueuesProps extends Partial<Omit<AlertQueuesProps, "label">> {
  readonly label?: string;
  readonly views?: readonly { readonly resource: string; readonly view: string }[];
}

const MAX_QUEUES = 4;

function defaultQueues(admin: Admin): readonly AttentionItem[] {
  return admin.resources
    .filter(({ def }) => isBrowsable(def))
    .flatMap((resource) =>
      (resource.def.views ?? [])
        .filter((view) => view.isDefault !== true && view.query.filters.length > 0)
        .map((view) => ({ resource, view })),
    )
    .slice(0, MAX_QUEUES);
}

function namedQueues(
  admin: Admin,
  views: NonNullable<QueuesProps["views"]>,
): readonly AttentionItem[] {
  return views.map(({ resource: name, view: id }) => {
    const resource = resourceNamed(admin, name, "Queues");
    const view = resource.def.views?.find((candidate) => candidate.id === id);
    if (view === undefined) throw new Error(`Queues: "${name}" has no view "${id}".`);
    return { resource, view };
  });
}

export function Queues({ label, views, kinds, items, ...alerts }: QueuesProps): ReactElement {
  const { t } = useTranslation();
  if (kinds !== undefined) {
    return (
      <AlertQueues
        label={label ?? t(($) => $.dashboard.attention)}
        kinds={kinds}
        items={items}
        {...alerts}
      />
    );
  }
  return <ViewQueues {...(label === undefined ? {} : { label })} views={views} />;
}

function ViewQueues({ label, views }: Pick<QueuesProps, "label" | "views">): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const items = useMemo(
    () => (views === undefined ? defaultQueues(admin) : namedQueues(admin, views)),
    [admin, views],
  );
  return (
    <div data-slot="attention" className="flex min-w-0 flex-col gap-2">
      <span className="text-xs font-medium text-text-secondary trim-cap">
        {label ?? t(($) => $.dashboard.attention)}
      </span>
      {items.length === 0 ? (
        <span className="text-sm text-text-secondary">{t(($) => $.dashboard.calm)}</span>
      ) : (
        <ul className="flex flex-col">
          {items.map((item) => (
            <AttentionRow key={`${item.resource.def.name}:${item.view.id}`} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}
