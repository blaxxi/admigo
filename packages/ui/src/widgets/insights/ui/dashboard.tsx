import { useNavigate, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import { Children, useCallback, useId, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PERIOD_COMPARES, PERIOD_PRESETS } from "@/shared/lib";
import type { PeriodChoice, PeriodCompare, PeriodPreset } from "@/shared/lib";
import { PeriodProvider, usePeriodControls, usePlaced, useResolved } from "../model/period";
import type { CompleteControls, Granularity, PeriodRangeCaption, Placement } from "../model/period";
import { usePeriodSearch } from "../model/use-period-search";
import { PeriodBar } from "./period-control";
import { PolarityProvider, useOwnPolarities } from "../model/polarity";
import { useSettings } from "@/shared/config";
import { COLUMN_GRID, PANEL_TONES, childKey, columnLayout } from "@/shared/ui/blocks";
import type { Columns, PanelTone } from "@/shared/ui/blocks";
import { Contained, ErrorState } from "@/shared/ui/states";
import type { MetricPolarity } from "@/shared/config";

export type DashboardPeriod = PeriodChoice;

export interface DashboardProps {
  readonly title?: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly period?: PeriodPreset;
  readonly presets?: readonly PeriodPreset[];
  readonly compare?: PeriodCompare | readonly PeriodCompare[];
  readonly intervals?: boolean;
  readonly periodControl?: "menu" | "segmented";
  readonly rangeCaption?: PeriodRangeCaption;
  readonly value?: DashboardPeriod;
  readonly onPeriodChange?: (period: DashboardPeriod) => void;
  readonly remember?: boolean;
  readonly polarity?: Readonly<Record<string, MetricPolarity>>;
  readonly error?: unknown;
  readonly onRetry?: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}

export interface DashboardRowProps {
  readonly id?: string;
  readonly title?: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly columns?: Columns;
  readonly period?: boolean;
  readonly tone?: PanelTone;
  readonly children: ReactNode;
}

const EVERY = "every";
const GRANULARITIES: readonly Granularity[] = ["auto", "day", "week", "month"];
const FALLBACK_PERIOD: PeriodPreset = "30d";
const NO_COMPARES: readonly PeriodCompare[] = [];
const TILE_COLUMNS = 3;
function useGranularity(): readonly [Granularity, (next: Granularity) => void] {
  const search: Readonly<Record<string, unknown>> = useSearch({ strict: false });
  const navigate = useNavigate();
  const current = GRANULARITIES.find((value) => value === search[EVERY]) ?? "auto";
  const set = useCallback(
    (next: Granularity) =>
      void navigate({
        to: ".",
        replace: true,
        search: (previous: Readonly<Record<string, unknown>>) => {
          const rest = Object.fromEntries(
            Object.entries(previous).filter(([key]) => key !== EVERY),
          );
          return next === "auto" ? rest : { ...rest, [EVERY]: next };
        },
      }),
    [navigate],
  );
  return [current, set];
}

function usePlacements() {
  const [placed, setPlaced] = useState<Readonly<Record<Placement, number>>>({ widget: 0, row: 0 });
  const place = useCallback((placement: Placement) => {
    setPlaced((counts) => ({ ...counts, [placement]: counts[placement] + 1 }));
    return () => setPlaced((counts) => ({ ...counts, [placement]: counts[placement] - 1 }));
  }, []);
  return [placed, place] as const;
}

function offered(presets: readonly PeriodPreset[] | undefined): readonly PeriodPreset[] {
  const known = presets?.filter((preset) => PERIOD_PRESETS.includes(preset)) ?? [];
  return known.length === 0 ? PERIOD_PRESETS : known;
}

export function Dashboard({
  title,
  description,
  actions,
  period,
  presets,
  compare = "previous",
  intervals = true,
  periodControl = "menu",
  rangeCaption,
  value,
  onPeriodChange,
  remember,
  polarity,
  error,
  onRetry,
  className,
  children,
}: DashboardProps): ReactElement {
  const settings = useSettings();
  const polarities = useOwnPolarities(polarity);
  const { t } = useTranslation();
  const allowed = useMemo(() => offered(presets), [presets]);
  const wanted = period ?? FALLBACK_PERIOD;
  const fallback =
    wanted !== "custom" && allowed.includes(wanted)
      ? wanted
      : (allowed.find((preset) => preset !== "custom") ?? FALLBACK_PERIOD);
  const listed = typeof compare === "string" ? undefined : compare.join(" ");
  const comparisons = useMemo(
    (): readonly PeriodCompare[] =>
      listed === undefined
        ? PERIOD_COMPARES
        : listed
            .split(" ")
            .flatMap((word) => PERIOD_COMPARES.filter((candidate) => candidate === word)),
    [listed],
  );
  const offeredCompares = compare === "none" ? NO_COMPARES : comparisons;
  const firstCompare = typeof compare === "string" ? compare : (comparisons[0] ?? "none");
  const [searched, setSearched] = usePeriodSearch(
    { preset: fallback, compare: firstCompare, presets: allowed },
    value === undefined && (remember ?? settings.remember === true),
  );
  const asked = value ?? searched;
  const fixed = typeof compare !== "string" && !comparisons.includes(asked.compare);
  const choice = useMemo(
    () => (fixed ? { ...asked, compare: firstCompare } : asked),
    [asked, fixed, firstCompare],
  );
  const windows = useResolved(choice);
  const [granularity, setGranularity] = useGranularity();
  const [placed, place] = usePlacements();
  const controls = useMemo(
    (): CompleteControls => ({
      choice,
      windows,
      presets: allowed,
      granularity,
      intervals,
      compares: offeredCompares,
      variant: periodControl,
      ...(rangeCaption === undefined ? {} : { caption: rangeCaption }),
      setGranularity,
      place,
      setChoice: (next) => {
        if (value === undefined) setSearched(next);
        onPeriodChange?.(next);
      },
    }),
    [
      choice,
      windows,
      allowed,
      granularity,
      intervals,
      offeredCompares,
      periodControl,
      rangeCaption,
      setGranularity,
      place,
      value,
      setSearched,
      onPeriodChange,
    ],
  );
  const inHeader = placed.row === 0 && placed.widget > 0;
  return (
    <PolarityProvider value={polarities}>
      <PeriodProvider value={controls}>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div
            data-panel
            data-slot="dashboard"
            className={cn("flex w-full flex-col p-(--gutter) pb-8", className)}
          >
            <header
              data-slot="dashboard-header"
              className={cn(
                "flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2",
                (title !== undefined || inHeader || actions !== undefined) && "min-h-7",
                description === undefined &&
                  (title !== undefined || inHeader || actions !== undefined) &&
                  "mb-5",
              )}
            >
              <h1
                className={
                  title === undefined ? "sr-only" : "min-w-0 text-lg font-semibold text-text-strong"
                }
              >
                {title ?? t(($) => $.dashboard.title)}
              </h1>
              {inHeader || actions !== undefined ? (
                <div
                  data-slot="dashboard-actions"
                  className="ms-auto flex min-w-0 flex-wrap items-center gap-2"
                >
                  {actions}
                  {inHeader ? <PeriodBar controls={controls} /> : null}
                </div>
              ) : null}
            </header>
            {description === undefined ? null : (
              <p
                data-slot="dashboard-description"
                className="mt-1 mb-5 text-sm text-pretty text-text-secondary"
              >
                {description}
              </p>
            )}
            {error === undefined || error === null ? (
              children
            ) : (
              <ErrorState error={error} level={2} {...(onRetry === undefined ? {} : { onRetry })} />
            )}
          </div>
        </div>
      </PeriodProvider>
    </PolarityProvider>
  );
}

function RowHeader({
  title,
  description,
  descriptionId,
  actions,
  period,
}: {
  readonly title?: string;
  readonly description?: ReactNode;
  readonly descriptionId: string;
  readonly actions?: ReactNode;
  readonly period: boolean;
}) {
  const controls = usePeriodControls();
  usePlaced("row", period && controls !== undefined);
  const periodBar = period && controls !== undefined;
  if (title === undefined && description === undefined && actions === undefined && !period)
    return null;
  return (
    <header
      data-slot="dashboard-row-header"
      className="flex min-h-7 min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2"
    >
      <div className="flex min-w-0 flex-col gap-1">
        {title === undefined ? null : (
          <h2 className="min-w-0 text-base font-semibold text-text-strong">{title}</h2>
        )}
        {description === undefined ? null : (
          <p
            id={descriptionId}
            data-slot="dashboard-row-description"
            className="text-xs text-text-secondary"
          >
            {description}
          </p>
        )}
      </div>
      {actions === undefined && !periodBar ? null : (
        <div
          data-slot="dashboard-row-actions"
          className="ms-auto flex min-w-0 flex-wrap items-center gap-2"
        >
          {actions}
          {periodBar ? <PeriodBar controls={controls} /> : null}
        </div>
      )}
    </header>
  );
}

export function DashboardRow({
  id,
  title,
  description,
  actions,
  columns,
  period = false,
  tone,
  children,
}: DashboardRowProps): ReactElement {
  const descriptionId = useId();
  const items = Children.toArray(children);
  const wraps = typeof columns === "number" && items.length > columns;
  const { across, style } = columnLayout(columns, items.length);
  const cells = items.map((child, index) => (
    <div
      key={childKey(child, index)}
      data-slot="dashboard-cell"
      data-lead={index % across === 0 ? "" : undefined}
      data-tail={index % across === across - 1 || index === items.length - 1 ? "" : undefined}
      data-later={index >= across ? "" : undefined}
      className="flex min-w-0 flex-col [--gutter:0px] *:min-w-0 *:flex-1"
    >
      <Contained>{child}</Contained>
    </div>
  ));
  return (
    <section
      id={id}
      data-slot="dashboard-row"
      aria-label={title}
      aria-describedby={description === undefined ? undefined : descriptionId}
      className="flex min-w-0 scroll-mt-4 flex-col gap-3 [[data-slot=dashboard-row]~&]:mt-6"
    >
      <hr className="-mx-(--gutter) mb-3 hidden border-border [[data-slot=dashboard-row]~[data-slot=dashboard-row]>&]:block" />
      <div
        data-slot="dashboard-row-panel"
        data-tone={tone}
        className={
          tone === undefined
            ? "contents"
            : cn("flex min-w-0 flex-col gap-3", PANEL_TONES[tone].frame)
        }
      >
        <RowHeader
          {...(title === undefined ? {} : { title })}
          {...(description === undefined ? {} : { description })}
          {...(actions === undefined ? {} : { actions })}
          descriptionId={descriptionId}
          period={period}
        />
        {wraps && columns === TILE_COLUMNS ? (
          <div data-slot="dashboard-cells" className="divided-grid">
            {cells}
          </div>
        ) : (
          <div
            data-slot="dashboard-cells"
            style={style}
            className={cn(
              COLUMN_GRID,
              "max-[1099px]:divide-y max-[1099px]:divide-border",
              "max-[1099px]:[&>*]:py-5 max-[1099px]:[&>*:first-child]:pt-0 max-[1099px]:[&>*:last-child]:pb-0",
              "min-[1100px]:[&>*]:px-5 min-[1100px]:[&>[data-lead]]:ps-0 min-[1100px]:[&>[data-tail]]:pe-0 min-[1100px]:[&>:not([data-lead])]:border-s min-[1100px]:[&>*]:border-border min-[1100px]:[&>[data-later]]:pt-5",
            )}
          >
            {cells}
          </div>
        )}
      </div>
    </section>
  );
}
