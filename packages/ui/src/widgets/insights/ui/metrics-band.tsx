import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { get } from "es-toolkit/compat";
import { format, parseISO, subDays } from "date-fns";
import { useCallback, useId, useMemo } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { usePolarity } from "../model/polarity";
import {
  defaultQuery,
  searchFor,
  SiteIcon,
  useSiteDomain,
  useTemplate,
  valueHue,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import type {
  BandMetric,
  ListMeta,
  MetaTone,
  MetricFilter as Filter,
  MetricLine,
  MetricZero,
  Settings,
} from "@/shared/config";

type EnumValue = NonNullable<FieldDef["enumValues"]>[number];
import { inlineLabel, useFormat, useLabel } from "@/shared/i18n";
import { pluralOf, useScrollEdges, useStoredJson, writeStoredJson } from "@/shared/lib";
import { Delta, Status } from "@/shared/ui/blocks";
import type { StatusTone } from "@/shared/ui/blocks";
import { CountText, FlowNumber, useFlowText } from "@/shared/ui/data";
import { SparklineCanvas } from "@/shared/ui/chart";
import { Button } from "@/shared/ui/shadcn";
import { bandTiles } from "../model/band";
import { TileFailed, TileLabel, TileMeta, TilePending, TileValue } from "@/shared/ui/data";
import type { NumberShape } from "@/shared/ui/data";
import type { PeriodWindows } from "@/shared/lib";
import type { BandContext, BandTile, MetaTile } from "../model/band";
import { useResourceMeta } from "../model/use-list-meta";
import { useWidgetPeriod } from "../model/period";
import { useBandTile, useZeroShown } from "../model/use-band";
import type { TileData, TileState } from "../model/use-band";

export interface MetricsBandProps {
  readonly resource: string;
  readonly filters?: readonly Filter[];
  readonly search?: string;
  readonly metrics?: readonly BandMetric[] | boolean;
  readonly onFilter?: (filters: readonly Filter[]) => void;
  readonly layout?: "tiles" | "line";
  readonly className?: string;
}

const STORE_KEY = "admigo:metrics:";
const ISO_DATE = "yyyy-MM-dd";
const LEGEND_ITEMS = 3;
const COMPACT_LEGEND: readonly string[] = [
  "",
  "@max-[15rem]/tile:hidden",
  "@max-[23rem]/tile:hidden",
];
const MORE_RANGE: readonly string[] = [
  "hidden @max-[15rem]/tile:inline",
  "hidden @min-[15rem]/tile:@max-[23rem]/tile:inline",
  "@max-[23rem]/tile:hidden",
];
const SPARK_HEIGHT = 24;
const LIVELY_DAYS = 2;
const TILE =
  "@container/tile relative flex min-w-44 shrink-0 snap-start flex-col justify-start gap-2 px-(--gutter) py-3 md:max-w-md md:flex-1";

function useCollapsed(
  resource: string,
  line: boolean,
): readonly [boolean, (next: boolean) => void] {
  const key = `${STORE_KEY}${resource}`;
  const parse = useCallback(
    (value: unknown): boolean => {
      const stored: unknown =
        typeof value === "object" && value !== null ? Reflect.get(value, "collapsed") : undefined;
      return typeof stored === "boolean" ? stored : line;
    },
    [line],
  );
  const collapsed = useStoredJson(key, parse);
  return [collapsed, (next) => writeStoredJson(key, { collapsed: next })];
}

function bandContext(
  resource: AdminResource,
  settings: Settings,
  today: string,
  enumLabel: BandContext["enumLabel"],
): BandContext {
  const { statuses, attention } = settings;
  const viewId = attention[resource.def.name];
  const view = resource.def.views?.find((candidate) => candidate.id === viewId);
  return {
    statuses: { has: (name, field) => statuses[`${name}.${field}`] !== undefined },
    today,
    ...(enumLabel === undefined ? {} : { enumLabel }),
    ...(view === undefined || view.query.filters.length === 0
      ? {}
      : { attention: { label: view.name, filters: view.query.filters } }),
  };
}

function merged(current: readonly Filter[], next: readonly Filter[]): readonly Filter[] {
  const fields = new Set(next.map((filter) => filter.field));
  return [...current.filter((filter) => !fields.has(filter.field)), ...next];
}

function useApply(
  resource: AdminResource,
  filters: readonly Filter[],
  onFilter: MetricsBandProps["onFilter"],
): (next: readonly Filter[]) => void {
  const navigate = useNavigate();
  return (next) => {
    const combined = merged(filters, next);
    if (onFilter !== undefined) {
      onFilter(combined);
      return;
    }
    void navigate({
      to: ROUTE_PATHS.list,
      params: { resource: resource.def.name },
      search: searchFor(resource, { ...defaultQuery(resource.def), filters: combined }),
    });
  };
}

function useInline(): (text: string) => string {
  const { i18n } = useTranslation();
  return (text) => inlineLabel(text, i18n.language);
}

function useTileLabel(resource: AdminResource, tile: BandTile): string {
  const { t } = useTranslation();
  const inline = useInline();
  const { days } = useWidgetPeriod(false).windows.current;
  const label = useLabel();
  const { def } = resource;
  if (tile.label !== undefined) return tile.label;
  switch (tile.kind) {
    case "count":
      return label.resource(def);
    case "breakdown":
      return t(($) => $.metrics.breakdown, {
        field: inline(label.field(def, tile.field)),
      });
    case "value": {
      const field = label.field(def, tile.field);
      if (tile.fn === "average") {
        return t(($) => $.metrics.average, { field: inline(field) });
      }
      return tile.time === undefined || days === null
        ? t(($) => $.metrics.sum, { field })
        : t(($) => $.metrics.sumWindow, { field, days });
    }
    case "filter": {
      const subject = tile.filters[0];
      const field = def.fields.find((candidate) => candidate.name === subject?.field);
      if (tile.reason === "overdue") return t(($) => $.metrics.overdue);
      if (tile.reason === "noImage" && field !== undefined) {
        return t(($) => $.metrics.noImage, { field: inline(label.field(def, field)) });
      }
      return label.resource(def);
    }
    default: {
      const never: never = tile;
      return never;
    }
  }
}

function numberShape(tile: BandTile): NumberShape {
  if (tile.kind !== "value") return { kind: "number" };
  if (tile.field.type !== "money") return { kind: tile.fn === "average" ? "decimal" : "number" };
  const { currency, fractionDigits } = tile.field.money ?? {};
  return {
    kind: "money",
    ...(currency === undefined ? {} : { currency }),
    ...(fractionDigits === undefined ? {} : { digits: fractionDigits }),
  };
}

interface TileProps {
  readonly resource: AdminResource;
  readonly tile: BandTile;
  readonly state: TileState;
  readonly apply: (filters: readonly Filter[]) => void;
  readonly label: string;
  readonly hintId: string;
}

function CountBody({
  resource,
  tile,
  data,
}: {
  readonly resource: AdminResource;
  readonly tile: Extract<BandTile, { kind: "count" }>;
  readonly data: Extract<TileData, { kind: "count" }>;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { windows } = useWidgetPeriod(false);
  const days = windows.current.days ?? 0;
  const recent = data.recent;
  const created = tile.time !== undefined && /created/i.test(tile.time.name);
  const lively = (recent?.days.filter((count) => count > 0).length ?? 0) >= LIVELY_DAYS;
  return (
    <span className="flex items-end gap-6">
      <span className="flex max-w-full shrink-0 flex-col gap-2">
        <TileValue value={data.total} kind="number" />
        {data.scope === "page" ? null : recent === undefined ? (
          <TileMeta>
            {t(($) => $.metrics.allMatching, { resource: label.resourceInline(resource.def) })}
          </TileMeta>
        ) : (
          <TileMeta>
            {created
              ? t(($) => $.metrics.added, { count: recent.added, days })
              : t(($) => $.metrics.addedEvent, { count: recent.added, days })}
          </TileMeta>
        )}
      </span>
      {recent === undefined || !lively ? null : (
        <span className="flex min-w-0 flex-1 justify-end @container">
          <span className="hidden @[6rem]:flex">
            <SparklineCanvas
              kind="bar"
              highlight="last"
              data={recent.days.map((value, index) => ({
                date: format(
                  subDays(parseISO(windows.current.to), recent.days.length - 1 - index),
                  ISO_DATE,
                ),
                value,
              }))}
              x="date"
              bucket="day"
              height={SPARK_HEIGHT}
              className="w-24"
              label={t(($) => $.metrics.trend, {
                resource: label.resource(resource.def),
                days,
              })}
            />
          </span>
        </span>
      )}
    </span>
  );
}

function useHue(resource: AdminResource, field: string): (value: EnumValue) => string {
  const { statuses } = useSettings();
  return (value) => valueHue(statuses, resource.def.name, field, value);
}

function LegendMark({
  site,
  dot,
}: {
  readonly site: string | undefined;
  readonly dot: ReactElement;
}): ReactElement | null {
  return site === undefined ? dot : <SiteIcon domain={site} fallback={dot} />;
}

function BreakdownBody({
  resource,
  tile,
  data,
  apply,
}: {
  readonly resource: AdminResource;
  readonly tile: Extract<BandTile, { kind: "breakdown" }>;
  readonly data: Extract<TileData, { kind: "breakdown" }>;
  readonly apply: TileProps["apply"];
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const hue = useHue(resource, tile.field.name);
  const site = useSiteDomain();
  const { def } = resource;
  const choose = (value: EnumValue) => apply([{ field: tile.field.name, op: "eq", value }]);
  const sorted = [...data.groups].sort((a, b) => b.count - a.count);
  const shown = sorted.slice(0, LEGEND_ITEMS);
  return (
    <span className="flex flex-col gap-1.5">
      <span
        aria-hidden
        data-slot="metrics-segments"
        data-chart="stacked-bar"
        className="flex h-2 w-full gap-0.5"
      >
        {data.groups.map(({ value, count }) => (
          <span
            key={String(value)}
            data-hue={hue(value)}
            className="h-full min-w-1 rounded-[2px] bg-hue-dot first:rounded-s-sm last:rounded-e-sm"
            style={{ flexGrow: count }}
          />
        ))}
      </span>
      <span className="-ms-1.5 flex min-w-0 items-center gap-0.5">
        {shown.map(({ value, count }, index) => (
          <button
            key={String(value)}
            type="button"
            onClick={() => choose(value)}
            className={cn(
              "flex h-(--control-h) shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-xs text-text-secondary outline-none transition-colors duration-fast hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-ring",
              COMPACT_LEGEND[index],
            )}
          >
            <LegendMark
              site={site(def, tile.field, value)}
              dot={<span data-hue={hue(value)} className="size-1.5 rounded-full bg-hue-dot" />}
            />
            <span>
              {tile.field.enumValues === undefined
                ? String(value)
                : label.enumValue(def, tile.field, value)}
            </span>
            <CountText
              value={count}
              slot="metrics-segment-count"
              className="font-medium text-text-strong tabular-nums"
            />
            <span className="sr-only">{t(($) => $.metrics.segment)}</span>
          </button>
        ))}
        {[1, 2, LEGEND_ITEMS].map((visible) => {
          const rest = sorted.length - Math.min(visible, shown.length);
          return rest > 0 ? (
            <span
              key={visible}
              className={cn("shrink-0 ps-1.5 text-xs text-text-tertiary", MORE_RANGE[visible - 1])}
            >
              {t(($) => $.metrics.more, { count: rest })}
            </span>
          ) : null;
        })}
      </span>
    </span>
  );
}

function ValueBody({
  resource,
  tile,
  data,
}: {
  readonly resource: AdminResource;
  readonly tile: Extract<BandTile, { kind: "value" }>;
  readonly data: Extract<TileData, { kind: "value" }>;
}): ReactElement {
  const { t } = useTranslation();
  const { windows } = useWidgetPeriod(false);
  const label = useLabel();
  const shape = numberShape(tile);
  const polarity = usePolarity();
  const flowText = useFlowText();
  const text = (value: number) =>
    flowText(value, shape.kind === "money" ? shape : { kind: "number" });
  return (
    <span className="flex flex-col gap-2">
      <TileValue value={data.value} {...shape} />
      {data.windowed && data.previous !== undefined ? (
        <TileMeta className="flex flex-wrap items-baseline gap-x-1.5">
          <Delta
            value={data.value}
            previous={data.previous}
            polarity={polarity(tile.name, tile.own, tile.polarity)}
          />
          <span>
            {t(($) => $.metrics.versus, {
              value: text(data.previous),
              days: windows.current.days ?? 0,
            })}
          </span>
        </TileMeta>
      ) : data.scope === "page" ? (
        <TileMeta>{t(($) => $.metrics.shown, { count: data.count ?? 0 })}</TileMeta>
      ) : (
        <TileMeta>
          {t(($) => $.metrics.allMatching, { resource: label.resourceInline(resource.def) })}
        </TileMeta>
      )}
    </span>
  );
}

function FilterMeta({
  resource,
  tile,
}: {
  readonly resource: AdminResource;
  readonly tile: Extract<BandTile, { kind: "filter" }>;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const inline = useInline();
  const { def } = resource;
  const subject = def.fields.find((field) => field.name === tile.filters[0]?.field);
  const name = subject === undefined ? "" : inline(label.field(def, subject));
  switch (tile.reason) {
    case "overdue":
      return <TileMeta>{t(($) => $.metrics.overdueMeta, { field: name })}</TileMeta>;
    case "noImage":
      return <TileMeta>{t(($) => $.metrics.noImageMeta, { field: name })}</TileMeta>;
    case "attention":
    case "custom":
      return (
        <TileMeta>
          {t(($) => $.metrics.filterMeta, { resource: label.resourceInline(def) })}
        </TileMeta>
      );
    default: {
      const never: never = tile.reason;
      return never;
    }
  }
}

function FilterHint({
  hint,
  data,
  named,
}: {
  readonly hint: string;
  readonly data: Extract<TileData, { kind: "filter" }>;
  readonly named: boolean;
}): ReactElement | null {
  const fill = useTemplate();
  const format = useFormat();
  if (named && data.counts === undefined) return null;
  const counts = Object.fromEntries(
    Object.entries({ ...data.counts, count: data.count }).map(([name, value]) => [
      name,
      format.number(value),
    ]),
  );
  return <TileMeta>{fill(hint, counts)}</TileMeta>;
}

function TileBody({ resource, tile, state, apply, label, hintId }: TileProps): ReactNode {
  const format = useFormat();
  if (state.status === "loading") return <TilePending />;
  if (state.status === "failed") return <TileFailed retry={state.retry} />;
  if (state.status === "hidden") return null;
  const { data } = state;
  if (tile.kind === "count" && data.kind === "count") {
    return <CountBody resource={resource} tile={tile} data={data} />;
  }
  if (tile.kind === "breakdown" && data.kind === "breakdown") {
    return <BreakdownBody resource={resource} tile={tile} data={data} apply={apply} />;
  }
  if (tile.kind === "value" && data.kind === "value")
    return <ValueBody resource={resource} tile={tile} data={data} />;
  if (tile.kind === "filter" && data.kind === "filter") {
    return (
      <span className="flex flex-col gap-2">
        <button
          type="button"
          aria-label={`${label} ${format.number(data.count)}`}
          aria-describedby={hintId}
          onClick={() => apply(tile.filters)}
          className="-mx-1.5 -my-[7px] flex h-7 w-fit cursor-pointer items-center rounded-md px-1.5 outline-none transition-colors duration-fast hover:bg-fill-subtle focus-visible:focus-ring"
        >
          {data.count === 0 && tile.zero !== undefined ? (
            <ZeroCopy zero={tile.zero} className="text-sm" />
          ) : (
            <TileValue
              value={data.count}
              kind="number"
              {...(tile.tone === undefined || data.count === 0
                ? {}
                : { className: TONE_TEXT[tile.tone] })}
            />
          )}
        </button>
        <span id={hintId} className="contents">
          {tile.hint === undefined ? (
            <FilterMeta resource={resource} tile={tile} />
          ) : (
            <FilterHint hint={tile.hint} data={data} named={tile.counts !== undefined} />
          )}
        </span>
      </span>
    );
  }
  return null;
}

function BandTileView({
  resource,
  tile,
  query,
  windows,
  apply,
  collapsed,
}: {
  readonly resource: AdminResource;
  readonly tile: BandTile;
  readonly query: Query;
  readonly windows: PeriodWindows;
  readonly apply: TileProps["apply"];
  readonly collapsed: boolean;
}): ReactElement | null {
  const state = useBandTile(tile, { resource, query, windows });
  const zeroShown = useZeroShown(resource, query, tile.kind === "filter" ? tile.zero : undefined);
  const text = useTileLabel(resource, tile);
  const hintId = useId();
  if (state.status === "hidden") return null;
  if (state.status === "ready" && state.data.kind === "breakdown" && state.data.total === 0)
    return null;
  const scope = state.status === "ready" ? state.data.scope : undefined;
  if (collapsed) {
    if (tile.kind === "filter" && state.status === "ready" && collapsedValue(state.data) === 0)
      return tile.zero === undefined || !zeroShown ? null : (
        <span data-slot="metrics-chip" className="flex shrink-0 items-center">
          <ZeroCopy zero={tile.zero} className="text-xs" />
        </span>
      );
    return (
      <LineItem
        label={text}
        value={state.status === "ready" ? collapsedValue(state.data) : undefined}
        shape={numberShape(tile)}
        {...(tile.line === undefined ? {} : { line: tile.line })}
        {...(tile.kind === "filter" && tile.tone !== undefined ? { tone: tile.tone } : {})}
      />
    );
  }
  const body = (
    <TileBody
      resource={resource}
      tile={zeroShown ? tile : withoutZero(tile)}
      state={state}
      apply={apply}
      label={text}
      hintId={hintId}
    />
  );
  return (
    <div
      data-slot="metrics-tile"
      data-kind={tile.kind}
      data-fn={tile.kind === "value" ? tile.fn : undefined}
      className={cn(TILE, tile.kind === "breakdown" && "md:max-w-xl md:flex-[1.6]")}
    >
      <span className="flex flex-col gap-2">
        <TileLabel text={text} {...(scope === undefined ? {} : { scope })} />
        {body}
      </span>
    </div>
  );
}

const TONE_STATUS: Readonly<Record<MetaTone, StatusTone>> = {
  info: "info",
  success: "positive",
  warning: "warning",
  error: "danger",
};

function withoutZero(tile: BandTile): BandTile {
  if (tile.kind !== "filter" || tile.zero === undefined) return tile;
  const { zero, ...rest } = tile;
  return zero === undefined ? tile : rest;
}

function ZeroCopy({
  zero,
  className,
}: {
  readonly zero: MetricZero;
  readonly className: string;
}): ReactElement {
  if (typeof zero !== "string" && zero.tone !== undefined)
    return (
      <span data-slot="metrics-zero" className="flex">
        <Status label={zero.text} tone={TONE_STATUS[zero.tone]} />
      </span>
    );
  return (
    <span data-slot="metrics-zero" className={cn("font-medium text-text-strong", className)}>
      {typeof zero === "string" ? zero : zero.text}
    </span>
  );
}

function lineTemplate(line: MetricLine, value: number, locale: string): string {
  if (typeof line === "string") return line;
  return line[pluralOf(locale, value)] ?? line.other;
}

function LineItem({
  label,
  value,
  shape,
  line,
  tone,
}: {
  readonly label: string;
  readonly value: number | undefined;
  readonly shape: NumberShape;
  readonly line?: MetricLine;
  readonly tone?: MetaTone;
}): ReactElement {
  const fill = useTemplate();
  const flowText = useFlowText();
  const { locale } = useFormat();
  const shown = value === undefined ? undefined : flowText(value, shape);
  const words =
    line === undefined || value === undefined || shown === undefined
      ? undefined
      : fill(lineTemplate(line, value, locale), { count: shown, value: shown });
  if (tone !== undefined && shown !== undefined)
    return (
      <span data-slot="metrics-chip" className="flex shrink-0 items-center">
        <Status label={words ?? `${label} ${shown}`} tone={TONE_STATUS[tone]} />
      </span>
    );
  if (words !== undefined)
    return (
      <span
        data-slot="metrics-chip"
        className="flex shrink-0 items-center text-xs font-medium text-text-strong"
      >
        {words}
      </span>
    );
  return (
    <span
      data-slot="metrics-chip"
      className="flex shrink-0 items-center gap-1.5 text-xs text-text-secondary"
    >
      <span>{label}</span>
      {value === undefined ? null : (
        <FlowNumber value={value} {...shape} className="font-medium text-text-strong" />
      )}
    </span>
  );
}

const TONE_TEXT: Readonly<Record<MetaTone, string>> = {
  info: "text-info-foreground",
  success: "text-success-foreground",
  warning: "text-warning-foreground",
  error: "text-destructive-foreground",
};

function metaValue(tile: MetaTile, meta: ListMeta): number | undefined {
  const raw: unknown = typeof tile.value === "function" ? tile.value(meta) : get(meta, tile.value);
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function metaTone(tile: MetaTile, value: number, meta: ListMeta): MetaTone | undefined {
  return typeof tile.tone === "function" ? tile.tone(value, meta) : tile.tone;
}

function MetaTileView({
  resource,
  tile,
  query,
  collapsed,
}: {
  readonly resource: AdminResource;
  readonly tile: MetaTile;
  readonly query: Query;
  readonly collapsed: boolean;
}): ReactElement | null {
  const { meta, status, refetch } = useResourceMeta(resource, query);
  const value = metaValue(tile, meta);
  if (status === "ready" && value === undefined) return null;
  const tone = value === undefined ? undefined : metaTone(tile, value, meta);
  const toned = tone === undefined ? undefined : TONE_TEXT[tone];
  if (collapsed) {
    return value === undefined ? null : (
      <LineItem
        label={tile.label}
        value={value}
        shape={{ kind: "number" }}
        {...(tile.line === undefined ? {} : { line: tile.line })}
        {...(tone === undefined ? {} : { tone })}
      />
    );
  }
  const hint = value === undefined ? undefined : tile.hint?.(meta);
  return (
    <div data-slot="metrics-tile" data-kind="meta" className={TILE}>
      <span className="flex flex-col gap-2">
        <TileLabel text={tile.label} />
        {status === "error" ? (
          <TileFailed retry={refetch} />
        ) : value === undefined ? (
          <TilePending />
        ) : (
          <span className="flex flex-col gap-2">
            <span data-tone={tone}>
              <TileValue value={value} kind="number" className={toned} />
            </span>
            {hint === undefined ? null : <TileMeta>{hint}</TileMeta>}
          </span>
        )}
      </span>
    </div>
  );
}

function collapsedValue(data: TileData): number {
  switch (data.kind) {
    case "count":
    case "breakdown":
      return data.total;
    case "value":
      return data.value;
    case "filter":
      return data.count;
    default: {
      const never: never = data;
      return never;
    }
  }
}

export function MetricsBand({
  resource: name,
  filters = [],
  search,
  metrics,
  onFilter,
  layout,
  className,
}: MetricsBandProps): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const settings = useSettings();
  const label = useLabel();
  const { windows } = useWidgetPeriod();
  const { today } = windows;
  const resource = admin.findResource(name);
  if (resource === undefined) throw new Error(`MetricsBand: there is no resource "${name}".`);
  const configured = metrics ?? settings.metrics?.[name];
  const tiles = useMemo(
    () =>
      bandTiles(
        resource.def,
        configured,
        bandContext(resource, settings, today, (field, value) =>
          label.enumValue(resource.def, field, value),
        ),
      ),
    [resource, configured, settings, today, label],
  );
  const line = (layout ?? settings.lists?.[name]?.metricsLayout) === "line";
  const [collapsed, setCollapsed] = useCollapsed(name, line);
  const apply = useApply(resource, filters, onFilter);
  const [strip, edges] = useScrollEdges();
  const keyed = (edges.start || edges.end) && !edges.focusable;
  if (tiles.length === 0 || !resource.def.operations.list) return null;
  const title = t(($) => $.metrics.label, { resource: label.resource(resource.def) });
  const query: Query = {
    ...defaultQuery(resource.def),
    filters,
    ...(search === undefined || search === "" ? {} : { search }),
  };
  return (
    <div
      role="region"
      data-slot="metrics-band"
      data-collapsed={collapsed || undefined}
      aria-label={title}
      className={cn("relative flex shrink-0 items-stretch border-b border-border", className)}
    >
      <div
        ref={strip}
        data-scroll="sideways"
        data-overflow-start={edges.start ? "" : undefined}
        data-overflow-end={edges.end ? "" : undefined}
        tabIndex={keyed ? 0 : undefined}
        role={keyed ? "group" : undefined}
        aria-label={keyed ? title : undefined}
        className={cn(
          "flex min-w-0 flex-1 snap-x overflow-x-auto outline-none max-md:me-9 md:pe-8 [scrollbar-width:none] focus-visible:focus-inset [--fade-start:0px] [--fade-end:0px] data-overflow-start:[--fade-start:2rem] data-overflow-end:[--fade-end:2rem] [mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)] rtl:[mask-image:linear-gradient(to_left,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
          collapsed
            ? "h-9 items-center gap-4 px-(--gutter)"
            : "divide-x divide-border rtl:divide-x-reverse",
        )}
      >
        {tiles.map((tile) =>
          tile.kind === "meta" ? (
            <MetaTileView
              key={tile.id}
              resource={resource}
              tile={tile}
              query={query}
              collapsed={collapsed}
            />
          ) : tile.kind === "custom" ? (
            collapsed ? null : (
              <div key={tile.id} data-slot="metrics-tile" data-kind="custom" className={TILE}>
                <TileLabel text={tile.label} />
                {tile.render({ filters, ...(search === undefined ? {} : { search }) })}
              </div>
            )
          ) : (
            <BandTileView
              key={tile.id}
              resource={resource}
              tile={tile}
              query={query}
              windows={windows}
              apply={apply}
              collapsed={collapsed}
            />
          ),
        )}
      </div>
      <div
        className={cn("absolute end-1 z-10 flex", collapsed ? "inset-y-0 items-center" : "top-1")}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-expanded={!collapsed}
          aria-label={collapsed ? t(($) => $.metrics.expand) : t(($) => $.metrics.collapse)}
          onClick={() => setCollapsed(!collapsed)}
        >
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            strokeWidth={1.5}
            className={cn("transition-transform duration-fast", !collapsed && "rotate-180")}
          />
        </Button>
      </div>
    </div>
  );
}
