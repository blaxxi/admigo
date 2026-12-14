import { addDays, addHours } from "date-fns";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { moved, resized, shiftedHours, zoned } from "./schedule";
import type { ScheduleFields, Span } from "./schedule";
import { DRAG_THRESHOLD, focusUnits, NOW_AT } from "./timeline";
import type { Scale, Zoom } from "./timeline";
import type { QuickEdit } from "./use-quick-edit";
import type { Row, ViewContext } from "./use-view";

const MINUTE_MS = 60_000;
const EDGE_ROOM = 1;
const CORNER = "[data-slot=timeline-corner]";

export interface Visible {
  readonly start: number;
  readonly end: number;
}

export interface Drag {
  readonly id: string;
  readonly kind: "move" | "start" | "end";
  readonly x: number;
  readonly days: number;
}

export function useVisibleTrack(scroller: RefObject<HTMLDivElement | null>): Visible | undefined {
  const [visible, setVisible] = useState<Visible | undefined>(undefined);
  useEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const corner = element.querySelector<HTMLElement>(CORNER);
      const start = Math.abs(element.scrollLeft);
      const end = start + element.clientWidth - (corner?.offsetWidth ?? 0);
      setVisible((previous) =>
        previous?.start === start && previous.end === end ? previous : { start, end },
      );
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    element.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener("scroll", schedule);
    };
  }, [scroller]);
  return visible;
}

export function useTrackWidth(scroller: RefObject<HTMLDivElement | null>): number {
  const [track, setTrack] = useState(0);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    const measure = () => {
      const corner = element.querySelector<HTMLElement>(CORNER);
      setTrack(element.clientWidth - (corner?.offsetWidth ?? 0) - EDGE_ROOM);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scroller]);
  return track;
}

export function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export interface TimelineScroll {
  readonly scroller: RefObject<HTMLDivElement | null>;
  readonly visible: Visible | undefined;
  readonly origin: number;
  readonly timeZone: string | undefined;
  readonly zoom: Zoom;
  readonly total: number;
  readonly unitWidth: number;
  readonly focus: number | undefined;
  readonly onSeen: (span: Span) => void;
}

export function useTimelineScroll({
  scroller,
  visible,
  origin,
  timeZone,
  zoom,
  total,
  unitWidth,
  focus,
  onSeen,
}: TimelineScroll): void {
  useLayoutEffect(() => {
    const element = scroller.current;
    const now = focusUnits(zoned(origin, timeZone), zoom, focus);
    if (element === null || now < 0 || now > total) return;
    const corner = element.querySelector<HTMLElement>(CORNER);
    const track = element.clientWidth - (corner?.offsetWidth ?? 0);
    const left = Math.max(0, Math.floor(now - (track * NOW_AT) / unitWidth) * unitWidth);
    const rtl = getComputedStyle(element).direction === "rtl";
    element.scrollTo({ left: rtl ? -left : left });
  }, [scroller, origin, timeZone, zoom, total, unitWidth, focus]);
  useEffect(() => {
    if (visible === undefined || unitWidth <= 0) return;
    const start = zoned(origin, timeZone);
    const at = (px: number) =>
      zoom === "days"
        ? addHours(start, px / unitWidth)
        : addDays(start, Math.floor(px / unitWidth));
    onSeen({ from: at(visible.start), to: at(visible.end + unitWidth) });
  }, [visible, unitWidth, zoom, origin, timeZone, onSeen]);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null || visible === undefined) return;
    const corner = element.querySelector<HTMLElement>(CORNER);
    if (corner === null) return;
    const rtl = getComputedStyle(element).direction === "rtl";
    const box = corner.getBoundingClientRect();
    for (const period of element.querySelectorAll<HTMLElement>("[data-slot=timeline-period]")) {
      const own = period.getBoundingClientRect();
      const cut = rtl ? own.right > box.left + 1 : own.left < box.right - 1;
      period.toggleAttribute("data-cut", cut);
    }
  }, [scroller, visible, total, unitWidth]);
}

export interface BarDrag {
  readonly drag: Drag | undefined;
  readonly dragged: RefObject<boolean>;
  readonly begin: (row: Row, kind: Drag["kind"]) => (event: PointerEvent<HTMLElement>) => void;
  readonly keys: (row: Row) => (event: KeyboardEvent<HTMLButtonElement>) => void;
}

export function useBarDrag(
  view: ViewContext,
  fields: ScheduleFields,
  edit: QuickEdit,
  scale: Scale,
  unitWidth: number,
  editable: boolean,
): BarDrag {
  const [drag, setDrag] = useState<Drag | undefined>(undefined);
  const dragged = useRef(false);
  const commit = (row: Row, kind: Drag["kind"], steps: number) => {
    if (steps === 0) return;
    const values =
      scale.unit === "hour"
        ? shiftedHours(row, fields, kind, steps)
        : kind === "move"
          ? moved(row, fields, steps)
          : resized(row, fields, kind, steps);
    void edit.patch(row, values);
  };
  const begin = (row: Row, kind: Drag["kind"]) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !editable) return;
    event.stopPropagation();
    const id = view.idOf(row);
    const x = event.clientX;
    dragged.current = false;
    const onMove = (next: globalThis.PointerEvent) => {
      if (Math.abs(next.clientX - x) < DRAG_THRESHOLD && !dragged.current) return;
      dragged.current = true;
      setDrag({ id, kind, x, days: Math.round((next.clientX - x) / unitWidth) });
    };
    const stop = () => {
      globalThis.removeEventListener("pointermove", onMove);
      globalThis.removeEventListener("pointerup", onUp);
      globalThis.removeEventListener("pointercancel", stop);
      setDrag(undefined);
    };
    const onUp = (next: globalThis.PointerEvent) => {
      stop();
      if (dragged.current) commit(row, kind, Math.round((next.clientX - x) / unitWidth));
    };
    globalThis.addEventListener("pointermove", onMove);
    globalThis.addEventListener("pointerup", onUp);
    globalThis.addEventListener("pointercancel", stop);
  };
  const keys = (row: Row) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (step !== 0 && editable && (event.altKey || event.shiftKey)) {
      event.preventDefault();
      commit(row, event.shiftKey ? "end" : "move", step);
    }
  };
  return { drag, dragged, begin, keys };
}
