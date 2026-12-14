import { lazy, Suspense } from "react";
import type { ReactElement } from "react";
import type { CalendarProps } from "./date-calendar";

function loadCalendar() {
  return import("./calendar-view");
}

const CalendarView = lazy(async () => ({ default: (await loadCalendar()).CalendarView }));

export function preloadCalendar(): void {
  void loadCalendar();
}

export function Calendar(props: CalendarProps): ReactElement {
  return (
    <Suspense fallback={<div aria-busy data-slot="calendar-pending" className="h-66 w-60" />}>
      <CalendarView {...props} />
    </Suspense>
  );
}
