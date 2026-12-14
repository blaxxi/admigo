import type { FieldDef } from "@admigo/core";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat, useLabel } from "@/shared/i18n";
import { Skeleton } from "@/shared/ui/shadcn";
import { windowQuery, MONTH_LIMIT } from "../model/schedule";
import type { ScheduleFields } from "../model/schedule";
import { useDayCounts, useRowsAround, useSchedulePeriod } from "../model/use-schedule";
import type { ScheduleMode } from "../model/use-schedule";
import { useQuickEdit } from "../model/use-quick-edit";
import { useViewContext, useViewRows } from "../model/use-view";
import type { ResourceViewProps, ViewContext, ViewRows } from "../model/use-view";
import { ViewFrame } from "./view-frame";
import { CalendarGrid } from "./calendar-grid";
import { Navigator, NavigatorNote, ZoomPicker } from "./schedule-navigator";
import { TimelineGrid } from "./timeline-grid";

export interface ScheduleViewProps extends ResourceViewProps {
  readonly mode?: "calendar" | "timeline";
  readonly date?: Date;
  readonly onDateChange?: (date: Date) => void;
}

const SKELETON_ROWS = 8;

function sumOf(counts: ReadonlyMap<string, number> | undefined): number {
  return [...(counts?.values() ?? [])].reduce((all, count) => all + count, 0);
}

function ScheduleSkeleton(): ReactElement {
  return (
    <div className="flex flex-col gap-2 p-(--gutter)">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <Skeleton key={index} className="h-8 w-full" />
      ))}
    </div>
  );
}

function ScheduleBody({
  view,
  fields,
  mode,
  activeId,
  props,
}: {
  readonly view: ViewContext;
  readonly fields: ScheduleFields;
  readonly mode: ScheduleMode;
  readonly activeId: string | undefined;
  readonly props: ScheduleViewProps;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const label = useLabel();
  const edit = useQuickEdit(view.resource);
  const period = useSchedulePeriod(view, fields, mode, props.date, props.onDateChange);
  const { anchor, zoom, window } = period;
  const calendar = mode === "calendar";
  const month = useViewRows(
    view.resource,
    windowQuery(view.query, fields, window),
    MONTH_LIMIT,
    calendar,
    true,
  );
  const around = useRowsAround(
    view,
    fields,
    period.fetched,
    period.target,
    !calendar && period.ready,
  );
  const loaded = calendar ? month : around;
  const rows: ViewRows = period.ready ? loaded : { ...loaded, loading: true };
  const counts = useDayCounts(view, fields, window, calendar);
  const shown = rows.rows.map(edit.shown);
  const partial = !calendar && rows.more && !rows.loading;
  const counted = calendar && rows.more && !rows.loading;
  const resource = label.resourceInline(view.def);
  const title = calendar
    ? format
        .dateFormat({ month: "long", year: "numeric", timeZone: fields.timeZone })
        .format(anchor)
    : zoom === "days"
      ? format.date(window.from)
      : t(($) => $.views.timeline.range, {
          start: format.date(window.from),
          end: format.date(window.to),
        });
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={
        calendar
          ? t(($) => $.views.calendar.label, { resource: label.resource(view.def) })
          : t(($) => $.views.timeline.label, { resource: label.resource(view.def) })
      }
      slot={calendar ? "calendar-view" : "timeline-view"}
      skeleton={<ScheduleSkeleton />}
      allowEmpty
    >
      <Navigator
        title={title}
        previous={
          calendar ? t(($) => $.views.calendar.previous) : t(($) => $.views.timeline.previous)
        }
        next={calendar ? t(($) => $.views.calendar.next) : t(($) => $.views.timeline.next)}
        onMove={period.move}
        onToday={period.today}
      >
        {partial ? (
          <NavigatorNote slot="timeline-partial">
            {t(($) => $.views.timeline.partial, { count: rows.rows.length, resource })}
          </NavigatorNote>
        ) : null}
        {counted ? (
          <NavigatorNote slot="calendar-counts">
            {t(($) => $.views.calendar.counts, {
              count: rows.total ?? sumOf(counts),
              resource,
            })}
          </NavigatorNote>
        ) : null}
        {!calendar && period.zooms.length > 1 ? (
          <ZoomPicker zooms={period.zooms} zoom={zoom} onZoom={period.choose} pushed={!partial} />
        ) : null}
      </Navigator>
      {calendar ? (
        <CalendarGrid
          view={view}
          fields={fields}
          rows={shown}
          edit={edit}
          anchor={anchor}
          activeId={activeId}
          counts={counts}
          complete={!rows.more}
        />
      ) : (
        <TimelineGrid
          view={view}
          fields={fields}
          rows={shown}
          edit={edit}
          window={window}
          zoom={zoom}
          activeId={activeId}
          settled={!rows.loading && !rows.stale}
          target={period.target}
          onSeen={period.onSeen}
          onJump={period.jump}
        />
      )}
    </ViewFrame>
  );
}

export function ScheduleView(props: ScheduleViewProps): ReactElement | null {
  const view = useViewContext(props);
  const { timeZone } = useFormat();
  const start = view?.shape.start;
  if (view === undefined || start === undefined) return null;
  const end: FieldDef | undefined = view.shape.end;
  const mode: ScheduleMode = props.mode ?? (end === undefined ? "calendar" : "timeline");
  return (
    <ScheduleBody
      key={`${view.def.name}:${mode}`}
      view={view}
      fields={{ start, end, timeZone }}
      mode={end === undefined ? "calendar" : mode}
      activeId={props.activeId}
      props={props}
    />
  );
}
