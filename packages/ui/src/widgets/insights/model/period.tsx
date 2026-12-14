import type { AdminResource, Query } from "@admigo/core";
import { createContext, use, useLayoutEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { boundable, eventField } from "@/entities/resource";
import {
  displayBucket,
  periodLabel,
  PERIOD_COMPARES,
  PERIOD_PRESETS,
  rangeFilters,
  resolvePeriod,
  useMinute,
} from "@/shared/lib";
import type {
  DateWindow,
  PeriodChoice,
  PeriodCompare,
  PeriodPreset,
  PeriodWindows,
  TimeBucket,
} from "@/shared/lib";

export type Granularity = "auto" | TimeBucket;

export type Placement = "widget" | "row";

export interface PeriodRangeCopy {
  readonly current: string;
  readonly previous?: string;
  readonly timeZone: string;
}

export type PeriodRangeCaption = (range: PeriodRangeCopy) => ReactNode;

export interface PeriodControls {
  readonly choice: PeriodChoice;
  readonly windows: PeriodWindows;
  readonly presets: readonly PeriodPreset[];
  readonly granularity: Granularity;
  readonly intervals?: boolean;
  readonly compares?: readonly PeriodCompare[];
  readonly variant?: "menu" | "segmented";
  readonly caption?: PeriodRangeCaption;
  readonly setChoice?: (choice: PeriodChoice) => void;
  readonly setGranularity?: (granularity: Granularity) => void;
  readonly place?: (placement: Placement) => () => void;
}

export type CompleteControls = Required<Omit<PeriodControls, "caption">> &
  Pick<PeriodControls, "caption">;

export interface WidgetPeriod extends PeriodControls {
  readonly bucket: TimeBucket;
  readonly timeZone: string;
}

export interface PeriodRange {
  readonly from: string | null;
  readonly to: string;
  readonly start: string | null;
  readonly end: string;
  readonly days: number | null;
  readonly label: string;
}

export interface PeriodState extends PeriodRange {
  readonly preset: PeriodPreset;
  readonly compare: PeriodCompare;
  readonly open: boolean;
  readonly today: string;
  readonly timeZone: string;
  readonly previous?: PeriodRange;
  readonly compareLabel?: string;
}

const FALLBACK: PeriodChoice = { preset: "30d", compare: "previous" };

const PeriodContext = createContext<PeriodControls | undefined>(undefined);

export const PeriodProvider = PeriodContext;

export function usePlaced(placement: Placement, active = true): void {
  const place = use(PeriodContext)?.place;
  useLayoutEffect(() => (active ? place?.(placement) : undefined), [place, placement, active]);
}

export function useResolved(choice: PeriodChoice): PeriodWindows {
  const { timeZone } = useFormat();
  const minute = useMinute();
  return useMemo(
    () => resolvePeriod(choice, new Date(minute), timeZone),
    [choice, minute, timeZone],
  );
}

export function useWidgetPeriod(placed = true): WidgetPeriod {
  const shared = use(PeriodContext);
  const { timeZone } = useFormat();
  const windows = useResolved(shared?.choice ?? FALLBACK);
  usePlaced("widget", placed);
  const controls: PeriodControls = shared ?? {
    choice: FALLBACK,
    windows,
    presets: PERIOD_PRESETS,
    granularity: "auto",
  };
  const bucket =
    controls.granularity === "auto"
      ? displayBucket(controls.windows.current)
      : controls.granularity;
  return { ...controls, bucket, timeZone };
}

function complete(controls: PeriodControls | undefined): CompleteControls | undefined {
  if (controls === undefined) return undefined;
  const { setChoice, setGranularity, place } = controls;
  if (setChoice === undefined || setGranularity === undefined || place === undefined) {
    return undefined;
  }
  return {
    ...controls,
    intervals: controls.intervals ?? true,
    compares: controls.compares ?? PERIOD_COMPARES,
    variant: controls.variant ?? "menu",
    ...(controls.caption === undefined ? {} : { caption: controls.caption }),
    setChoice,
    setGranularity,
    place,
  };
}

export function usePeriodControls(): CompleteControls | undefined {
  return complete(use(PeriodContext));
}

export function useWindowLabel(): (window: DateWindow) => string {
  const { t } = useTranslation();
  const { locale, timeZone } = useFormat();
  const { date, fixedDate } = useFormat();
  return (window) => {
    if (window.start === null) return t(($) => $.dashboard.allTime);
    if (!fixedDate) return periodLabel(window, locale, timeZone) ?? t(($) => $.dashboard.allTime);
    const first = new Date(window.start);
    const last = new Date(Math.max(first.getTime(), new Date(window.end).getTime() - 1));
    const [from, to] = [date(first), date(last)];
    return from === to ? from : `${from} – ${to}`;
  };
}

export function usePeriod(): PeriodState {
  const { t } = useTranslation();
  const label = useWindowLabel();
  const { choice, windows, timeZone } = useWidgetPeriod();
  const range = (window: DateWindow): PeriodRange => ({ ...window, label: label(window) });
  const previous = windows.previous === undefined ? undefined : range(windows.previous);
  return {
    ...range(windows.current),
    preset: choice.preset,
    compare: windows.compare,
    open: windows.open,
    today: windows.today,
    timeZone,
    ...(previous === undefined
      ? {}
      : {
          previous,
          compareLabel: t(($) => $.dashboard.period.versus, { range: previous.label }),
        }),
  };
}

export interface PeriodScope {
  readonly filters: Query["filters"];
  readonly label?: string;
}

const UNSCOPED: PeriodScope = { filters: [] };

export function usePeriodScope(
  resource: AdminResource,
  time: string | false | undefined,
  fallback: boolean,
): PeriodScope {
  const controls = use(PeriodContext);
  const label = useWindowLabel();
  const field =
    time === false
      ? undefined
      : time === undefined
        ? fallback
          ? eventField(resource.def)
          : undefined
        : resource.def.fields.find((candidate) => candidate.name === time);
  if (time !== undefined && time !== false && field === undefined) {
    throw new Error(`"${resource.def.name}" has no field "${time}".`);
  }
  const scoped = controls !== undefined && field !== undefined && boundable(resource, field);
  usePlaced("widget", scoped);
  if (!scoped) return UNSCOPED;
  const { current, open } = controls.windows;
  return {
    filters: rangeFilters(field, current, open),
    ...(current.start === null ? {} : { label: label(current) }),
  };
}
