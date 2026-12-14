import { isRecord } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import {
  addDays,
  addMonths,
  constructFrom,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Day } from "date-fns";
import { statusStyle, useSettings } from "@/shared/config";
import { entityHue } from "@/shared/lib";
import type { ScheduleFields, Span, TimelineUnit } from "../model/schedule";
import { subjectKey } from "../model/subject";
import type { Row, ViewContext } from "../model/use-view";

export type Zoom = "days" | "weeks" | "months";

const DAY_WIDTH: Readonly<Record<Exclude<Zoom, "days">, number>> = { weeks: 36, months: 6 };

const MONTHS_SHOWN = 12;

const HOUR_MS = 3_600_000;

const HOUR_WIDTH = 48;

const MIN_HOURS = 0.25;

const SHORT_SPAN_HOURS = 24;

const MIN_SPAN_PX = 12;

export const HALF = 0.5;

export const NOW_AT = 0.3;

const MONTHS_BEFORE = 2;

const LONG_SPAN_DAYS = 21;

const TIMELINE_WEEKS = 13;

export const DAYS_IN_WEEK = 7;

const WEEKS_BEFORE = 2;

export const DRAG_THRESHOLD = 4;

const MIN_ZOOMS = 2;

export function hueOf(
  view: ViewContext,
  row: Row,
  statuses: ReturnType<typeof useSettings>["statuses"],
) {
  const status = view.shape.status;
  const styled =
    status === undefined
      ? undefined
      : statusStyle(statuses, view.def.name, status.name, row[status.name]);
  return styled?.hue ?? entityHue(`${view.def.name}:${view.idOf(row)}`);
}

export function focusUnits(origin: Date, zoom: Zoom, focus: number | undefined): number {
  return nowUnits(origin, zoom, focus ?? Date.now());
}

function nowUnits(origin: Date, zoom: Zoom, now: number): number {
  return zoom === "days"
    ? (now - origin.getTime()) / HOUR_MS
    : differenceInCalendarDays(constructFrom(origin, now), origin) + HALF;
}

export interface Scale {
  readonly unit: TimelineUnit;
  readonly width: number;
  readonly count: number;
  readonly edges: (span: Span) => readonly [number, number];
  readonly now: number;
}

export function timelineScale(window: Span, zoom: Zoom, now: number): Scale {
  if (zoom === "days") {
    const count = Math.round((window.to.getTime() - window.from.getTime()) / HOUR_MS);
    const at = (date: Date) => (date.getTime() - window.from.getTime()) / HOUR_MS;
    return {
      unit: "hour",
      width: HOUR_WIDTH,
      count,
      edges: (span) => [at(span.from), Math.max(at(span.to), at(span.from) + MIN_HOURS)],
      now: nowUnits(window.from, zoom, now),
    };
  }
  const count = differenceInCalendarDays(window.to, window.from) + 1;
  return {
    unit: "day",
    width: DAY_WIDTH[zoom],
    count,
    edges: (span) => [
      differenceInCalendarDays(span.from, window.from),
      differenceInCalendarDays(span.to, window.from) + 1,
    ],
    now: nowUnits(window.from, zoom, now),
  };
}

export function laneValue(value: unknown, key: string): Row | string {
  return isRecord(value) ? value : key;
}

export interface Placed {
  readonly row: Row;
  readonly span: Span;
}

interface Lane {
  readonly key: string;
  readonly row: Row;
  readonly items: readonly Placed[];
}

export function tracksOf(
  items: readonly Placed[],
  edges: (span: Span) => readonly [number, number],
  gap: number,
): readonly number[] {
  const ends: number[] = [];
  return items.map((item) => {
    const [from, to] = edges(item.span);
    const free = ends.findIndex((end) => end + gap <= from);
    const track = free === -1 ? ends.length : free;
    ends[track] = to;
    return track;
  });
}

export function lanesOf(
  placed: readonly Placed[],
  field: FieldDef | undefined,
  idOf: (row: Row) => string,
) {
  if (field === undefined) {
    return placed.map((item): Lane => ({ key: idOf(item.row), row: item.row, items: [item] }));
  }
  const lanes = new Map<string, { row: Row; items: Placed[] }>();
  for (const item of placed) {
    const key = subjectKey(item.row[field.name]);
    const lane = lanes.get(key);
    if (lane === undefined) lanes.set(key, { row: item.row, items: [item] });
    else lane.items.push(item);
  }
  return [...lanes].map(([key, lane]): Lane => ({ key, ...lane }));
}

export function timelineWindow(anchor: Date, first: Day, zoom: Zoom): Span {
  if (zoom === "days") {
    const from = startOfDay(anchor);
    return { from, to: addDays(from, 1) };
  }
  if (zoom === "months") {
    const from = startOfMonth(addMonths(anchor, -MONTHS_BEFORE));
    return { from, to: addDays(addMonths(from, MONTHS_SHOWN), -1) };
  }
  const from = addDays(startOfWeek(anchor, { weekStartsOn: first }), -WEEKS_BEFORE * DAYS_IN_WEEK);
  return { from, to: addDays(from, TIMELINE_WEEKS * DAYS_IN_WEEK - 1) };
}

function timed(fields: ScheduleFields): boolean {
  return fields.start.type === "datetime" && (fields.end?.type ?? "datetime") === "datetime";
}

function hourWidth(zoom: Zoom): number {
  return zoom === "days" ? HOUR_WIDTH : DAY_WIDTH[zoom] / SHORT_SPAN_HOURS;
}

export function everyZoom(fields: ScheduleFields): readonly Zoom[] {
  return timed(fields) ? ["days", "weeks", "months"] : ["weeks", "months"];
}

function wantedZoom(hours: number, fields: ScheduleFields): Zoom {
  if (timed(fields) && hours < SHORT_SPAN_HOURS) return "days";
  return hours > LONG_SPAN_DAYS * SHORT_SPAN_HOURS ? "months" : "weeks";
}

export function zoomsOf(fields: ScheduleFields, hours: number): readonly Zoom[] {
  const all = everyZoom(fields);
  const visible = all.filter((zoom) => hours * hourWidth(zoom) >= MIN_SPAN_PX);
  if (visible.length >= MIN_ZOOMS) return visible;
  const from = Math.max(0, all.indexOf(visible[0] ?? "days"));
  return all.slice(from, from + MIN_ZOOMS);
}

export function fittingZoom(offered: readonly Zoom[], hours: number, fields: ScheduleFields): Zoom {
  const wanted = wantedZoom(hours, fields);
  return offered.includes(wanted) ? wanted : (offered.at(-1) ?? wanted);
}

export function quantum(zoom: Zoom, first: Day): (span: Span) => Span {
  if (zoom === "months") {
    return (span) => ({ from: startOfMonth(span.from), to: endOfMonth(span.to) });
  }
  return (span) => ({
    from: startOfWeek(span.from, { weekStartsOn: first }),
    to: endOfWeek(span.to, { weekStartsOn: first }),
  });
}

export function guessSeen(window: Span, zoom: Exclude<Zoom, "days">, width: number): Span {
  const days = Math.ceil(width / DAY_WIDTH[zoom]);
  const now = constructFrom(window.from, new Date());
  const inside = now >= window.from && now <= window.to;
  const from = inside ? addDays(now, -Math.ceil(days * NOW_AT)) : window.from;
  return { from, to: addDays(from, days) };
}

export function within(span: Span, window: Span): Span {
  return {
    from: span.from < window.from ? window.from : span.from,
    to: span.to > window.to ? window.to : span.to,
  };
}

export function sameSpan(left: Span | undefined, right: Span): boolean {
  return left?.from.getTime() === right.from.getTime() && left.to.getTime() === right.to.getTime();
}
