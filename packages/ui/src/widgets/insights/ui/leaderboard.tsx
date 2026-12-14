import type { AdminResource, AggregateBucket, FieldDef, Query } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  listQuery,
  RecordLine,
  recordFace,
  relationResource,
  useMoneyText,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { BlockLink, Delta, Status, useValueFormat } from "@/shared/ui/blocks";
import type { MoneyScale, StatusTone, ValueFormat } from "@/shared/ui/blocks";
import { usePeriodScope } from "../model/period";
import { useGroups } from "../model/series";
import { COUNT, fieldNamed, metricNamed, resourceNamed } from "../model/spec";
import type { Metric, MetricName } from "../model/spec";
import { Chrome, Quiet, RowsPending, Unsupported, WidgetFrame, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { Failed } from "./tiles";
import { FallbackImage } from "@/shared/ui/media";
import { ReadTable } from "@/shared/ui/data";
import type { ReadColumn } from "@/shared/ui/data";

export interface LeaderboardItem {
  readonly label: string;
  readonly value: number | string;
  readonly previous?: number | string;
  readonly detail?: number | string;
  readonly href?: string;
  readonly image?: string;
  readonly status?: { readonly label: string; readonly tone?: StatusTone };
}

export interface LeaderboardValueProps extends WidgetChrome {
  readonly label: string;
  readonly description?: string;
  readonly items: readonly LeaderboardItem[] | undefined;
  readonly itemLabel?: string;
  readonly valueLabel?: string;
  readonly detailLabel?: string;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly detailFormat?: ValueFormat;
  readonly limit?: number;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly resource?: never;
}

export type LeaderboardProps = LeaderboardResourceProps | LeaderboardValueProps;

export interface LeaderboardResourceProps extends WidgetChrome {
  readonly resource: string;
  readonly by?: string;
  readonly sort?: string;
  readonly metric?: MetricName;
  readonly detail?: string;
  readonly limit?: number;
  readonly label?: string;
  readonly description?: string;
  readonly filters?: Query["filters"];
  readonly time?: string | false;
}

const DEFAULT_LIMIT = 5;
const THUMB = 32;
type Row = Readonly<Record<string, unknown>>;

function useAmount(field: FieldDef | undefined): (value: number) => string {
  const format = useFormat();
  const money = useMoneyText();
  return (value) => (field?.type === "money" ? money(field, value) : format.number(value));
}

const RANK = "text-xs text-text-tertiary tabular-nums";
const AMOUNT = "text-end whitespace-nowrap tabular-nums";
const TOTAL = "text-end font-medium whitespace-nowrap text-text-strong tabular-nums";

function useRanked<T>(columns: readonly ReadColumn<T>[]): readonly ReadColumn<T>[] {
  const { t } = useTranslation();
  const format = useFormat();
  return [
    {
      key: "rank",
      head: <span className="sr-only">{t(($) => $.dashboard.rank)}</span>,
      headClassName: "w-8 text-start",
      cellClassName: RANK,
      cell: (_, index) => format.number(index + 1),
    },
    ...columns.map((column, index) => ({
      ...column,
      headClassName:
        index === 0 ? "w-full max-w-0 truncate text-start" : "w-px text-end whitespace-nowrap",
    })),
  ];
}

function RecordLink({
  resource,
  row,
}: {
  readonly resource: AdminResource;
  readonly row: Row;
}): ReactElement {
  const id = recordFace(resource.def, row).id;
  const line = (
    <span className="flex min-w-0 items-center gap-2.5">
      <RecordLine resource={resource} value={row} size={THUMB} />
    </span>
  );
  if (id === undefined || !resource.def.operations.get) return line;
  return (
    <Link
      to={ROUTE_PATHS.record}
      params={{ resource: resource.def.name, id: String(id) }}
      className="-mx-1 block min-w-0 rounded-sm px-1 outline-none focus-visible:focus-ring"
    >
      {line}
    </Link>
  );
}

function BySort({
  resource,
  sort,
  detail,
  limit,
  filters,
  title,
  description,
}: {
  readonly resource: AdminResource;
  readonly sort: FieldDef;
  readonly detail: FieldDef | undefined;
  readonly limit: number;
  readonly filters: Query["filters"];
  readonly title: string;
  readonly description: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const amount = useAmount(sort);
  const detailAmount = useAmount(detail);
  const query: Query = {
    filters,
    sort: [{ field: sort.name, dir: "desc" }],
    page: { kind: "offset", page: 1, perPage: limit },
  };
  const rows = useQuery(listQuery(resource, query));
  const ranked = useRanked<Row>([
    {
      key: "record",
      head: label.resource(resource.def),
      cellClassName: "max-w-0",
      cell: (item) => <RecordLink resource={resource} row={item} />,
    },
    ...(detail === undefined
      ? []
      : [
          {
            key: "detail",
            head: label.field(resource.def, detail),
            cellClassName: AMOUNT,
            cell: (item: Row) => detailAmount(Number(item[detail.name] ?? 0)),
          },
        ]),
    {
      key: "sort",
      head: label.field(resource.def, sort),
      cellClassName: TOTAL,
      cell: (item) => amount(Number(item[sort.name] ?? 0)),
    },
  ]);
  return (
    <WidgetFrame
      title={title}
      {...(description === undefined ? {} : { description })}
      slot="leaderboard"
    >
      {rows.error !== null ? (
        <Failed retry={() => void rows.refetch()} />
      ) : rows.data === undefined ? (
        <RowsPending rows={limit} />
      ) : rows.data.items.length === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <ReadTable
          tall
          columns={ranked}
          rows={rows.data.items}
          rowKey={(item: Row, index) => String(recordFace(resource.def, item).id ?? index)}
        />
      )}
    </WidgetFrame>
  );
}

function ByGroup({
  resource,
  field,
  target,
  metric,
  limit,
  filters,
  title,
  description,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly target: AdminResource;
  readonly metric: Metric;
  readonly limit: number;
  readonly filters: Query["filters"];
  readonly title: string;
  readonly description: string | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const values = useGroups(resource, field, metric, filters);
  const counts = useGroups(resource, field, COUNT, filters);
  const amount = useAmount(metric.fn === "count" ? undefined : metric.field);
  const countOf = (key: string | null) =>
    counts.status === "ready" ? counts.data.find((bucket) => bucket.key === key)?.value : undefined;
  const ranked = useRanked<AggregateBucket>([
    {
      key: "record",
      head: label.resource(target.def),
      cellClassName: "max-w-0",
      cell: (bucket) => <RecordLine resource={target} value={bucket.key ?? ""} />,
    },
    {
      key: "count",
      head: label.resource(resource.def),
      cellClassName: AMOUNT,
      cell: (bucket) => {
        const count = countOf(bucket.key);
        return count === undefined ? null : format.number(count);
      },
    },
    ...(metric.fn === "count"
      ? []
      : [
          {
            key: "metric",
            head: label.field(resource.def, metric.field),
            cellClassName: TOTAL,
            cell: (bucket: AggregateBucket) => amount(bucket.value),
          },
        ]),
  ]);
  if (values.status === "missing") return <Unsupported title={title} slot="leaderboard" />;
  const rows =
    values.status === "ready"
      ? [...values.data]
          .filter((bucket) => bucket.key !== null)
          .sort((left, right) => right.value - left.value)
          .slice(0, limit)
      : [];
  return (
    <WidgetFrame
      title={title}
      {...(description === undefined ? {} : { description })}
      slot="leaderboard"
    >
      {values.status === "failed" ? (
        <Failed retry={values.retry} />
      ) : values.status !== "ready" ? (
        <RowsPending rows={limit} />
      ) : rows.length === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <ReadTable
          tall
          columns={ranked}
          rows={rows}
          rowKey={(bucket, index) => String(bucket.key ?? index)}
        />
      )}
    </WidgetFrame>
  );
}

function LeaderboardBody({
  resource: name,
  by,
  sort,
  metric,
  detail,
  limit = DEFAULT_LIMIT,
  label: title,
  description,
  filters = [],
  time,
}: Omit<LeaderboardResourceProps, keyof WidgetChrome>): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const resource = resourceNamed(admin, name, "Leaderboard");
  const scope = usePeriodScope(resource, time, by !== undefined);
  const scoped = [...filters, ...scope.filters];
  if (by !== undefined) {
    const field = fieldNamed(resource, by, "Leaderboard");
    const target = resourceNamed(admin, relationResource(field) ?? "", "Leaderboard");
    return (
      <ByGroup
        resource={resource}
        field={field}
        target={target}
        metric={metricNamed(resource, metric ?? "count", "Leaderboard")}
        limit={limit}
        filters={scoped}
        title={title ?? t(($) => $.dashboard.top, { resource: label.resourceInline(target.def) })}
        description={description}
      />
    );
  }
  if (sort === undefined) throw new Error("Leaderboard: pass by (a relation field) or sort.");
  const field = fieldNamed(resource, sort, "Leaderboard");
  return (
    <BySort
      resource={resource}
      sort={field}
      detail={detail === undefined ? undefined : fieldNamed(resource, detail, "Leaderboard")}
      limit={limit}
      filters={scoped}
      description={description}
      title={
        title ??
        t(($) => $.widgets.topBy, {
          resource: label.resourceInline(resource.def),
          field: label.field(resource.def, field).toLocaleLowerCase(),
        })
      }
    />
  );
}

type ValueItem = NonNullable<LeaderboardValueProps["items"]>[number];

function ValueItemName({
  item,
  top,
}: {
  readonly item: ValueItem;
  readonly top: number;
}): ReactElement {
  const name = (
    <span className="flex min-w-0 items-center gap-2.5">
      {item.image === undefined ? null : (
        <FallbackImage
          src={item.image}
          alt=""
          width={THUMB}
          height={THUMB}
          loading="lazy"
          className="size-8 shrink-0 rounded-sm bg-fill-subtle object-contain"
        />
      )}
      <span className="truncate">{item.label}</span>
    </span>
  );
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex min-w-0 items-center gap-2">
        {item.href === undefined ? (
          name
        ) : (
          <BlockLink
            href={item.href}
            className="-mx-1 block min-w-0 rounded-sm px-1 outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
          >
            {name}
          </BlockLink>
        )}
        {item.status === undefined ? null : (
          <Status
            label={item.status.label}
            {...(item.status.tone === undefined ? {} : { tone: item.status.tone })}
            className="shrink-0"
          />
        )}
      </span>
      <span
        aria-hidden
        data-slot="rank-bar"
        className="block h-1 rounded-full bg-chart-1"
        style={{
          inlineSize: `${String(top === 0 ? 0 : Math.round((Number(item.value) / top) * 100))}%`,
        }}
      />
    </span>
  );
}

function ValueLeaderboardBody({
  label: title,
  description,
  items,
  itemLabel,
  valueLabel,
  detailLabel,
  format,
  detailFormat,
  currency,
  scale,
  exponent,
  limit = DEFAULT_LIMIT,
  status = "ready",
  onRetry,
}: Omit<LeaderboardValueProps, keyof WidgetChrome>): ReactElement {
  const { t } = useTranslation();
  const value = useValueFormat(format, currency, scale, exponent);
  const detail = useValueFormat(detailFormat, currency, scale, exponent);
  const rows = (items ?? []).slice(0, limit);
  const detailed = rows.some((item) => item.detail !== undefined);
  const top = Math.max(0, ...rows.map((item) => Number(item.value)));
  const ranked = useRanked<ValueItem>([
    {
      key: "item",
      head: itemLabel ?? t(($) => $.widgets.name),
      cellClassName: "max-w-0",
      cell: (item) => <ValueItemName item={item} top={top} />,
    },
    ...(detailed
      ? [
          {
            key: "detail",
            head: detailLabel ?? t(($) => $.widgets.detail),
            cellClassName: AMOUNT,
            cell: (item: ValueItem) => (item.detail === undefined ? null : detail(item.detail)),
          },
        ]
      : []),
    {
      key: "value",
      head: valueLabel ?? t(($) => $.widgets.value),
      cellClassName: TOTAL,
      cell: (item) => (
        <span className="inline-flex items-baseline gap-1.5">
          {item.previous === undefined ? null : (
            <Delta value={item.value} previous={item.previous} className="text-xs" />
          )}
          {value(item.value)}
        </span>
      ),
    },
  ]);
  return (
    <WidgetFrame
      title={title}
      {...(description === undefined ? {} : { description })}
      slot="leaderboard"
    >
      {status === "error" ? (
        <Failed {...(onRetry === undefined ? {} : { retry: onRetry })} />
      ) : status === "loading" || items === undefined ? (
        <RowsPending rows={limit} />
      ) : rows.length === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <ReadTable
          tall
          columns={ranked}
          rows={rows}
          rowKey={(item, index) => `${String(index)}:${item.label}`}
        />
      )}
    </WidgetFrame>
  );
}

export function Leaderboard(props: LeaderboardProps): ReactElement {
  if (props.resource === undefined) {
    const [chrome, rest] = splitChrome(props);
    return (
      <Chrome chrome={chrome}>
        <ValueLeaderboardBody {...rest} />
      </Chrome>
    );
  }
  const [chrome, rest] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <LeaderboardBody {...rest} />
    </Chrome>
  );
}
