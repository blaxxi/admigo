import { useQuery } from "@tanstack/react-query";
import { addDays, addMonths, constructFrom, endOfDay, endOfMonth, startOfMonth } from "date-fns";
import { useState } from "react";
import { aggregateQuery, listQuery } from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import {
  dayCounts,
  dayCountsRequest,
  inWindow,
  monthDays,
  sampleQuery,
  typicalHours,
  windowQuery,
  zoned,
} from "./schedule";
import type { ScheduleFields, Span } from "./schedule";
import {
  HALF,
  everyZoom,
  fittingZoom,
  guessSeen,
  quantum,
  sameSpan,
  timelineWindow,
  within,
  zoomsOf,
} from "./timeline";
import type { Zoom } from "./timeline";
import { useViewRows } from "./use-view";
import type { ViewContext, ViewRows } from "./use-view";

export type ScheduleMode = "calendar" | "timeline";

const TIMELINE_LIMIT = 500;

export function useDayCounts(
  view: ViewContext,
  fields: ScheduleFields,
  window: Span,
  enabled: boolean,
): ReadonlyMap<string, number> | undefined {
  const native = view.resource.capabilities().aggregate === "native";
  const result = useQuery({
    ...aggregateQuery(view.resource, dayCountsRequest(view.query, fields, window), fields.timeZone),
    enabled: enabled && native,
    retry: false,
  });
  return result.data === undefined ? undefined : dayCounts(result.data);
}

export function useTypicalHours(
  view: ViewContext,
  fields: ScheduleFields,
  enabled: boolean,
): number | undefined {
  const sample = useQuery({
    ...listQuery(view.resource, sampleQuery(view.query, fields)),
    enabled,
    retry: false,
  });
  if (sample.data !== undefined) return typicalHours(sample.data.items, fields);
  return sample.isError ? 0 : undefined;
}

function missing(part: ViewRows, held: number): boolean {
  return part.total === undefined ? part.more : held < part.total;
}

export function useRowsAround(
  view: ViewContext,
  fields: ScheduleFields,
  span: Span,
  target: Date | undefined,
  enabled: boolean,
): ViewRows {
  const wanted = target ?? constructFrom(span.from, new Date());
  const focus =
    wanted >= span.from && wanted <= endOfDay(span.to)
      ? wanted
      : constructFrom(span.from, (span.from.getTime() + span.to.getTime()) * HALF);
  const half = TIMELINE_LIMIT * HALF;
  const ahead = { from: focus, to: span.to };
  const behind = { from: span.from, to: focus };
  const later = useViewRows(view.resource, windowQuery(view.query, fields, ahead), half, enabled);
  const earlier = useViewRows(
    view.resource,
    windowQuery(view.query, fields, behind, "desc"),
    half,
    enabled,
  );
  const seen = new Set<string>();
  const rows = [...later.rows, ...earlier.rows].filter((row) => {
    const id = view.idOf(row);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return {
    rows,
    total: undefined,
    loading: later.loading || earlier.loading,
    stale: later.stale || earlier.stale,
    error: later.error ?? earlier.error,
    more:
      missing(later, rows.filter((row) => inWindow(row, fields, ahead)).length) ||
      missing(earlier, rows.filter((row) => inWindow(row, fields, behind)).length),
    fetchingMore: later.fetchingMore || earlier.fetchingMore,
    loadMore: () => undefined,
    retry: () => {
      later.retry();
      earlier.retry();
    },
  };
}

export interface SchedulePeriod {
  readonly anchor: Date;
  readonly zoom: Zoom;
  readonly zooms: readonly Zoom[];
  readonly ready: boolean;
  readonly window: Span;
  readonly fetched: Span;
  readonly target: Date | undefined;
  readonly choose: (zoom: Zoom) => void;
  readonly move: (step: number) => void;
  readonly today: () => void;
  readonly jump: (date: Date) => void;
  readonly onSeen: (span: Span) => void;
}

export function useSchedulePeriod(
  view: ViewContext,
  fields: ScheduleFields,
  mode: ScheduleMode,
  date: Date | undefined,
  onDateChange: ((date: Date) => void) | undefined,
): SchedulePeriod {
  const format = useFormat();
  const { timeZone } = fields;
  const [own, setOwn] = useState(() => zoned(new Date(), timeZone));
  const anchor = zoned(date ?? own, timeZone);
  const setAnchor = (value: Date) => {
    if (date === undefined) setOwn(value);
    onDateChange?.(value);
  };
  const [chosen, setChosen] = useState<Zoom | undefined>(undefined);
  const [target, setTarget] = useState<Date | undefined>(undefined);
  const typical = useTypicalHours(view, fields, mode === "timeline");
  const zooms = typical === undefined ? everyZoom(fields) : zoomsOf(fields, typical);
  const picked =
    chosen ??
    (mode === "calendar" || typical === undefined
      ? undefined
      : fittingZoom(zooms, typical, fields));
  const zoom = picked ?? "weeks";
  const first = format.entry.weekStartsOn;
  const days = monthDays(anchor, first);
  const window: Span =
    mode === "calendar"
      ? { from: days[0] ?? startOfMonth(anchor), to: days.at(-1) ?? endOfMonth(anchor) }
      : timelineWindow(anchor, first, zoom);
  const [seen, setSeen] = useState<Span | undefined>(undefined);
  const seenKey = `${zoom}:${window.from.getTime()}`;
  const [seenFor, setSeenFor] = useState(seenKey);
  if (seenFor !== seenKey) {
    setSeenFor(seenKey);
    setSeen(undefined);
  }
  const fetched =
    mode === "calendar" || zoom === "days"
      ? { from: window.from, to: addDays(window.to, zoom === "days" ? -1 : 0) }
      : within(
          quantum(zoom, first)(seen ?? guessSeen(window, zoom, globalThis.innerWidth)),
          window,
        );
  const windowFrom = window.from.getTime();
  const windowTo = window.to.getTime();
  return {
    anchor,
    zoom,
    zooms,
    ready: mode === "calendar" || picked !== undefined,
    window,
    fetched,
    target,
    choose: setChosen,
    move: (step) =>
      setAnchor(
        mode === "timeline" && zoom === "days"
          ? addDays(anchor, step)
          : addMonths(anchor, zoom === "months" ? step * 3 : step),
      ),
    today: () => {
      setTarget(undefined);
      setAnchor(zoned(new Date(), timeZone));
    },
    jump: (next) => {
      setTarget(next);
      setAnchor(next);
    },
    onSeen: (span) => {
      if (zoom === "days") return;
      const bounds = { from: zoned(windowFrom, timeZone), to: zoned(windowTo, timeZone) };
      const next = within(quantum(zoom, first)(span), bounds);
      setSeen((previous) => (sameSpan(previous, next) ? previous : next));
    },
  };
}
