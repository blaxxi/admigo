import { cn } from "cn";
import { chunk } from "es-toolkit";
import { addDays, isSameDay, isSameMonth, startOfWeek } from "date-fns";
import { useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { QuickCreate } from "@/features/edit-record";
import { useRecordNames } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { Popover, PopoverContent, PopoverTrigger, Skeleton } from "@/shared/ui/shadcn";
import { dayChips, dayKey, monthDays, weekdays, windowQuery, zoned } from "../model/schedule";
import type { ScheduleFields } from "../model/schedule";
import { eventsByDay, useCalendarDrag } from "../model/use-calendar";
import type { DayDrag } from "../model/use-calendar";
import type { QuickEdit } from "../model/use-quick-edit";
import { useViewRows } from "../model/use-view";
import type { Row, ViewContext } from "../model/use-view";
import { DAYS_IN_WEEK, hueOf } from "../model/timeline";

const VISIBLE_EVENTS = 3;

const DAY_LIMIT = 100;

function DayEvents({
  view,
  fields,
  day,
  loaded,
  chip,
}: {
  readonly view: ViewContext;
  readonly fields: ScheduleFields;
  readonly day: Date;
  readonly loaded: readonly Row[];
  readonly chip: (row: Row) => ReactElement;
}): ReactElement {
  const rows = useViewRows(
    view.resource,
    windowQuery(view.query, fields, { from: day, to: day }),
    DAY_LIMIT,
  );
  return (
    <>
      {(rows.loading ? loaded : rows.rows).map(chip)}
      {rows.loading ? <Skeleton className="h-5 w-full" /> : null}
    </>
  );
}

interface EventChipProps {
  readonly view: ViewContext;
  readonly row: Row;
  readonly title: string;
  readonly hue: string;
  readonly active: boolean;
  readonly onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

function EventChip({
  view,
  row,
  title,
  hue,
  active,
  onPointerDown,
  onKeyDown,
}: EventChipProps): ReactElement {
  return (
    <button
      type="button"
      data-slot="calendar-event"
      data-hue={hue}
      data-active={active ? "" : undefined}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        event.stopPropagation();
        if (event.detail !== 0) return;
        view.open(view.idOf(row));
      }}
      className="group/chip flex h-7 w-full min-w-0 shrink-0 cursor-grab touch-none items-center rounded-sm text-start outline-none focus-visible:focus-ring active:cursor-grabbing max-sm:in-data-day:hidden"
    >
      <span
        data-slot="calendar-event-face"
        className="flex h-6 w-full min-w-0 items-center gap-1.5 rounded-sm bg-fill-subtle ps-1 pe-1.5 text-xs text-text transition-colors duration-fast before:h-3 before:w-0.5 before:shrink-0 before:rounded-full before:bg-(--hue-dot) group-hover/chip:bg-fill group-data-active/chip:bg-fill"
      >
        <span className="truncate">{title}</span>
      </span>
    </button>
  );
}

interface CalendarMonth {
  readonly view: ViewContext;
  readonly fields: ScheduleFields;
  readonly anchor: Date;
  readonly today: Date;
  readonly dayLabel: Intl.DateTimeFormat;
  readonly nouns: { readonly one: string; readonly other: string };
  readonly complete: boolean;
  readonly counts: ReadonlyMap<string, number> | undefined;
  readonly drag: DayDrag | undefined;
  readonly placed: (row: Row) => ReactElement;
  readonly listed: (row: Row) => ReactElement;
  readonly hue: (row: Row) => string;
  readonly onCreate: (day: Date) => void;
}

function DayMore({
  month,
  day,
  events,
  shown,
  total,
}: {
  readonly month: CalendarMonth;
  readonly day: Date;
  readonly events: readonly Row[];
  readonly shown: readonly Row[];
  readonly total: number;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const { nouns } = month;
  const hidden = total - shown.length;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(
              "h-7 shrink-0 cursor-pointer truncate rounded-sm px-1.5 text-start text-xs text-text-secondary tabular-nums outline-none transition-colors duration-fast hover:bg-fill-subtle focus-visible:focus-ring",
              hidden === 0 && "sm:hidden",
            )}
          />
        }
      >
        <span className="sm:hidden">
          <span aria-hidden>{format.number(total)}</span>
          <span className="sr-only">{t(($) => $.list.count, { count: total, ...nouns })}</span>
        </span>
        <span className="max-sm:hidden">
          {shown.length === 0
            ? t(($) => $.list.count, { count: hidden, ...nouns })
            : t(($) => $.views.calendar.more, { count: hidden })}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex max-h-80 w-64 flex-col overflow-y-auto p-1.5">
        {total === events.length ? (
          events.map(month.listed)
        ) : (
          <DayEvents
            view={month.view}
            fields={month.fields}
            day={day}
            loaded={events}
            chip={month.listed}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function CalendarDay({
  month,
  day,
  events,
  last,
}: {
  readonly month: CalendarMonth;
  readonly day: Date;
  readonly events: readonly Row[];
  readonly last: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { view, anchor } = month;
  const { def } = view;
  const key = dayKey(day);
  const shown = month.complete ? dayChips(events, VISIBLE_EVENTS) : [];
  const total = Math.max(events.length, month.counts?.get(key) ?? 0);
  const outside = !isSameMonth(day, anchor);
  const isToday = isSameDay(day, month.today);
  const date = cn(
    "flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums",
    outside ? "text-text-tertiary" : "text-text-secondary",
    isToday && "bg-primary font-medium text-primary-foreground",
  );
  return (
    <div
      role="group"
      data-day={key}
      data-over={month.drag?.over === key ? "" : undefined}
      aria-label={month.dayLabel.format(day)}
      onClick={(event) => {
        if (event.target !== event.currentTarget || !def.operations.create) return;
        month.onCreate(day);
      }}
      className={cn(
        "group/day flex min-h-26 min-w-0 flex-col border-e border-b border-border-subtle p-1 transition-colors duration-fast last:border-e-0 data-over:bg-fill-subtle",
        last && "border-b-0",
        outside && "bg-canvas",
        def.operations.create && "cursor-cell",
      )}
    >
      {def.operations.create ? (
        <button
          type="button"
          aria-label={t(($) => $.views.calendar.add, {
            resource: month.nouns.one,
            date: month.dayLabel.format(day),
          })}
          onClick={() => month.onCreate(day)}
          className={cn(
            date,
            "cursor-cell outline-none transition-colors duration-fast hover:bg-fill-subtle focus-visible:focus-ring",
            isToday && "hover:bg-primary",
          )}
        >
          {day.getDate()}
        </button>
      ) : (
        <span className={cn(date, "pointer-events-none")}>{day.getDate()}</span>
      )}
      {shown.map(month.placed)}
      {total === 0 ? null : (
        <span aria-hidden className="hidden gap-0.5 px-1 max-sm:flex">
          {shown.map((row) => (
            <span
              key={view.idOf(row)}
              data-hue={month.hue(row)}
              className="size-1.5 rounded-full bg-(--hue-dot)"
            />
          ))}
        </span>
      )}
      {total === 0 ? null : (
        <DayMore month={month} day={day} events={events} shown={shown} total={total} />
      )}
    </div>
  );
}

export function CalendarGrid({
  view,
  fields,
  rows,
  edit,
  anchor,
  activeId,
  counts,
  complete,
}: {
  readonly view: ViewContext;
  readonly fields: ScheduleFields;
  readonly rows: readonly Row[];
  readonly edit: QuickEdit;
  readonly anchor: Date;
  readonly activeId: string | undefined;
  readonly counts: ReadonlyMap<string, number> | undefined;
  readonly complete: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const label = useLabel();
  const name = useRecordNames(view.def, rows);
  const { statuses } = useSettings();
  const [creating, setCreating] = useState<Date | undefined>(undefined);
  const { drag, begin, keys } = useCalendarDrag(view, fields, edit);
  const first = format.entry.weekStartsOn;
  const days = monthDays(anchor, first);
  const { timeZone } = fields;
  const weekday = format.dateFormat({ weekday: "short", timeZone });
  const monthTitle = format.dateFormat({ month: "long", year: "numeric", timeZone });
  const today = zoned(new Date(), timeZone);
  const reference = startOfWeek(today, { weekStartsOn: 0 });
  const { def } = view;
  const byDay = eventsByDay(rows, fields);
  const hue = (row: Row) => hueOf(view, row, statuses);
  const chip = (row: Row, active: boolean, onPointerDown: EventChipProps["onPointerDown"]) => (
    <EventChip
      key={view.idOf(row)}
      view={view}
      row={row}
      title={name(row)}
      hue={hue(row)}
      active={active}
      onPointerDown={onPointerDown}
      onKeyDown={keys(row)}
    />
  );
  const weeks = days.length / DAYS_IN_WEEK;
  const month: CalendarMonth = {
    view,
    fields,
    anchor,
    today,
    dayLabel: format.dateFormat({ dateStyle: "full", timeZone }),
    nouns: label.nouns(def),
    complete,
    counts,
    drag,
    placed: (row) => {
      const id = view.idOf(row);
      return chip(row, activeId === id || drag?.id === id, begin(row));
    },
    listed: (row) => {
      const id = view.idOf(row);
      return chip(row, activeId === id, () => view.open(id));
    },
    hue,
    onCreate: setCreating,
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col p-(--gutter)">
      <p id={`${def.name}-calendar-help`} className="sr-only">
        {t(($) => $.views.calendar.instructions)}
      </p>
      <div
        data-slot="calendar-month"
        className="flex min-h-0 flex-1 flex-col overflow-hidden border border-border"
      >
        <div className="grid shrink-0 grid-cols-7 border-b border-border">
          {weekdays(first).map((day) => (
            <span
              key={day}
              className="px-2 py-1.5 text-start text-xs font-medium text-text-secondary"
            >
              {weekday.format(addDays(reference, day))}
            </span>
          ))}
        </div>
        <div
          role="group"
          aria-label={monthTitle.format(anchor)}
          aria-describedby={`${def.name}-calendar-help`}
          className="grid min-h-0 flex-1 grid-cols-7 overflow-y-auto [scrollbar-width:thin]"
          style={{ gridTemplateRows: `repeat(${weeks}, minmax(min-content, 1fr))` }}
        >
          {chunk(days, DAYS_IN_WEEK).map((week, row) => (
            <div key={dayKey(week[0] ?? anchor)} className="contents">
              {week.map((day) => (
                <CalendarDay
                  key={dayKey(day)}
                  month={month}
                  day={day}
                  events={byDay.get(dayKey(day)) ?? []}
                  last={row === weeks - 1}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      {creating === undefined ? null : (
        <QuickCreate
          resource={view.resource}
          open
          initial={{ [fields.start.name]: dayKey(creating) }}
          onOpenChange={(open) => {
            if (!open) setCreating(undefined);
          }}
        />
      )}
    </div>
  );
}
