import { addDays, differenceInCalendarDays } from "date-fns";
import { useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { dayKey, moved, spanOf } from "./schedule";
import type { ScheduleFields } from "./schedule";
import { DAYS_IN_WEEK, DRAG_THRESHOLD } from "./timeline";
import type { QuickEdit } from "./use-quick-edit";
import type { Row, ViewContext } from "./use-view";

export interface DayDrag {
  readonly id: string;
  readonly over: string;
}

export interface CalendarDrag {
  readonly drag: DayDrag | undefined;
  readonly begin: (row: Row) => (event: PointerEvent<HTMLButtonElement>) => void;
  readonly keys: (row: Row) => (event: KeyboardEvent<HTMLButtonElement>) => void;
}

const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -DAYS_IN_WEEK,
  ArrowDown: DAYS_IN_WEEK,
};

export function eventsByDay(
  rows: readonly Row[],
  fields: ScheduleFields,
): ReadonlyMap<string, readonly Row[]> {
  const byDay = new Map<string, Row[]>();
  for (const row of rows) {
    const span = spanOf(row, fields);
    if (span === undefined) continue;
    for (let day = span.from; day <= span.to; day = addDays(day, 1)) {
      const key = dayKey(day);
      byDay.set(key, [...(byDay.get(key) ?? []), row]);
    }
  }
  return byDay;
}

export function useCalendarDrag(
  view: ViewContext,
  fields: ScheduleFields,
  edit: QuickEdit,
): CalendarDrag {
  const [drag, setDrag] = useState<DayDrag | undefined>(undefined);
  const move = (row: Row, days: number) => {
    if (days !== 0) void edit.patch(row, moved(row, fields, days));
  };
  const begin = (row: Row) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !edit.editable(fields.start)) return;
    const id = view.idOf(row);
    const origin = event.currentTarget.closest<HTMLElement>("[data-day]")?.dataset["day"];
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    const over = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-day]")?.dataset["day"];
    const onMove = (next: globalThis.PointerEvent) => {
      if (!dragging && Math.hypot(next.clientX - startX, next.clientY - startY) < DRAG_THRESHOLD)
        return;
      dragging = true;
      const key = over(next.clientX, next.clientY);
      if (key !== undefined) setDrag({ id, over: key });
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      setDrag(undefined);
    };
    const onUp = (next: globalThis.PointerEvent) => {
      stop();
      if (!dragging) {
        view.open(id);
        return;
      }
      const key = over(next.clientX, next.clientY);
      if (key === undefined || origin === undefined) return;
      move(row, differenceInCalendarDays(new Date(`${key}T00:00`), new Date(`${origin}T00:00`)));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
  };
  const keys = (row: Row) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = STEPS[event.key];
    if (event.key === "Enter") {
      event.preventDefault();
      view.open(view.idOf(row));
    } else if (step !== undefined && event.altKey && edit.editable(fields.start)) {
      event.preventDefault();
      move(row, step);
    }
  };
  return { drag, begin, keys };
}
