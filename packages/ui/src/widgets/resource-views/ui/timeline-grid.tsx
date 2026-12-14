import type { FieldDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { useRef } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  Cell,
  listQuery,
  RelationCell,
  relationResource,
  useRecordNames,
} from "@/entities/resource";
import { useFormat, useLabel } from "@/shared/i18n";
import { Button } from "@/shared/ui/shadcn";
import { nearestQueries, spanOf } from "../model/schedule";
import type { ScheduleFields, Span } from "../model/schedule";
import { subjectField } from "../model/subject";
import { laneValue, lanesOf, timelineScale, tracksOf } from "../model/timeline";
import type { Placed, Scale, Zoom } from "../model/timeline";
import type { QuickEdit } from "../model/use-quick-edit";
import {
  useBarDrag,
  useMinute,
  useTimelineScroll,
  useTrackWidth,
  useVisibleTrack,
} from "../model/use-timeline";
import type { Row, ViewContext } from "../model/use-view";
import { LANE_PX, TimelineBar } from "./timeline-bar";
import type { BarTimeline } from "./timeline-bar";
import { TimelineHeader } from "./timeline-header";

const TRACK_GAP_PX = 8;
const SCROLL_MARGIN = 24;
const CANCELED = /cancel|void|abandon|reject/i;
const FIT_PRECISION = 1000;

type Lane = ReturnType<typeof lanesOf>[number];

function TimelineLane({
  item,
  timeline,
  laneTarget,
}: {
  readonly item: Lane;
  readonly timeline: BarTimeline;
  readonly laneTarget: ReturnType<ViewContext["find"]>;
}): ReactElement {
  const { t } = useTranslation();
  const { view, lane, scale, unitWidth, width, activeId } = timeline;
  const tracks = tracksOf(item.items, scale.edges, TRACK_GAP_PX / unitWidth);
  const height = (Math.max(...tracks, 0) + 1) * LANE_PX;
  const first = item.items[0];
  const id = first === undefined ? item.key : view.idOf(first.row);
  const title = first === undefined ? "" : timeline.name(first.row);
  return (
    <div
      role="listitem"
      data-active={lane === undefined && activeId === id ? "" : undefined}
      style={{ height }}
      className="group/row flex border-b border-border-subtle transition-colors duration-fast hover:bg-fill-subtle data-active:bg-fill-subtle"
    >
      <span className="sticky start-0 z-10 flex w-(--label-w) shrink-0 items-center border-e border-border bg-background px-(--gutter) transition-shadow duration-fast group-hover/row:shadow-[inset_0_0_0_100vmax_var(--fill-subtle)] group-data-active/row:shadow-[inset_0_0_0_100vmax_var(--fill-subtle)]">
        {lane === undefined || laneTarget === undefined ? (
          <>
            <button
              type="button"
              onClick={() => view.open(id)}
              className="min-w-0 flex-1 cursor-pointer truncate rounded-sm text-start text-sm text-text-strong outline-none hover:underline focus-visible:focus-ring"
            >
              {title}
            </button>
            {view.shape.status === undefined ? null : (
              <span className="ms-2 flex shrink-0 text-xs max-sm:hidden">
                <Cell def={view.def} field={view.shape.status} record={item.row} />
              </span>
            )}
          </>
        ) : (
          <span
            data-slot="timeline-lane"
            className="flex h-9 min-w-0 flex-1 items-center self-start text-sm"
          >
            {item.key === "" ? (
              t(($) => $.views.timeline.unassigned)
            ) : (
              <RelationCell
                tight
                resource={laneTarget}
                value={laneValue(item.row[lane.name], item.key)}
              />
            )}
          </span>
        )}
      </span>
      <div className="relative shrink-0 overflow-x-clip" style={{ width }}>
        {item.items.map((placed, index) => (
          <TimelineBar
            key={view.idOf(placed.row)}
            timeline={timeline}
            placed={placed}
            track={tracks[index] ?? 0}
          />
        ))}
      </div>
    </div>
  );
}

function placedRows(
  rows: readonly Row[],
  fields: ScheduleFields,
  scale: Scale,
  status: FieldDef | undefined,
  laned: boolean,
): Placed[] {
  return rows.flatMap((row): Placed[] => {
    if (laned && status !== undefined && CANCELED.test(String(row[status.name]))) return [];
    const span = spanOf(row, fields);
    if (span === undefined) return [];
    const [from, to] = scale.edges(span);
    return to <= 0 || from >= scale.count ? [] : [{ row, span }];
  });
}

export interface TimelineGridProps {
  readonly view: ViewContext;
  readonly fields: ScheduleFields;
  readonly rows: readonly Row[];
  readonly edit: QuickEdit;
  readonly window: Span;
  readonly zoom: Zoom;
  readonly activeId: string | undefined;
  readonly settled: boolean;
  readonly target: Date | undefined;
  readonly onSeen: (span: Span) => void;
  readonly onJump: (date: Date) => void;
}

export function TimelineGrid({
  view,
  fields,
  rows,
  edit,
  window,
  zoom,
  activeId,
  settled,
  target,
  onSeen,
  onJump,
}: TimelineGridProps): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const label = useLabel();
  const scale = timelineScale(window, zoom, useMinute());
  const name = useRecordNames(view.def, rows);
  const scroller = useRef<HTMLDivElement>(null);
  const visible = useVisibleTrack(scroller);
  const track = useTrackWidth(scroller);
  const fitted = Math.floor((track / scale.count) * FIT_PRECISION) / FIT_PRECISION;
  const unitWidth = track > 0 ? Math.max(scale.width, fitted) : scale.width;
  const reduced = useReducedMotion() === true;
  const { def } = view;
  const width = scale.count * unitWidth;
  const { timeZone } = fields;
  useTimelineScroll({
    scroller,
    visible,
    origin: window.from.getTime(),
    timeZone,
    zoom,
    total: scale.count,
    unitWidth,
    focus: target?.getTime(),
    onSeen,
  });
  const editable = edit.editable(fields.start) && edit.editable(fields.end);
  const drag = useBarDrag(view, fields, edit, scale, unitWidth, editable);
  const lane = subjectField(def, (resource) => view.find(resource)?.def);
  const lanes = lanesOf(
    placedRows(rows, fields, scale, view.shape.status, lane !== undefined),
    lane,
    view.idOf,
  );
  const timeline: BarTimeline = {
    view,
    name,
    scale,
    unitWidth,
    width,
    visible,
    activeId,
    editable,
    lane,
    drag,
    reveal: (start) => {
      const element = scroller.current;
      if (element === null) return;
      const rtl = getComputedStyle(element).direction === "rtl";
      const left = Math.max(0, start - SCROLL_MARGIN);
      element.scrollTo({ left: rtl ? -left : left, behavior: reduced ? "auto" : "smooth" });
    },
    when: (date) => (scale.unit === "hour" ? format.dateTime(date) : format.date(date)),
  };
  const laneTarget = lane === undefined ? undefined : view.find(relationResource(lane) ?? "");
  const corner = lane === undefined || laneTarget === undefined ? def : laneTarget.def;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        role="group"
        aria-label={t(($) => $.views.timeline.label, { resource: label.resource(def) })}
        aria-describedby={editable ? `${def.name}-timeline-help` : undefined}
        ref={scroller}
        data-scroll="sideways"
        className="min-h-0 flex-1 overflow-auto [scrollbar-width:thin]"
      >
        <div
          role="list"
          className="relative min-w-full [--label-w:15rem] max-sm:[--label-w:10.5rem]"
          style={{ width: `calc(var(--label-w) + ${width}px)` }}
        >
          <TimelineHeader
            corner={label.resource(corner)}
            scale={scale}
            window={window}
            zoom={zoom}
            unitWidth={unitWidth}
            timeZone={timeZone}
          />
          {scale.now >= 0 && scale.now <= scale.count ? (
            <span
              aria-hidden
              data-slot="timeline-now"
              className="pointer-events-none absolute top-12 bottom-0 z-10 w-px bg-primary"
              style={{ insetInlineStart: `calc(var(--label-w) + ${scale.now * unitWidth}px)` }}
            />
          ) : null}
          {lanes.map((item) => (
            <TimelineLane key={item.key} item={item} timeline={timeline} laneTarget={laneTarget} />
          ))}
        </div>
        {editable ? (
          <p id={`${def.name}-timeline-help`} className="sr-only">
            {t(($) => $.views.timeline.instructions)}
          </p>
        ) : null}
      </div>
      {settled && lanes.length === 0 ? (
        <EmptyPeriod view={view} fields={fields} window={window} onJump={onJump} />
      ) : null}
    </div>
  );
}

function EmptyPeriod({
  view,
  fields,
  window,
  onJump,
}: {
  readonly view: ViewContext;
  readonly fields: ScheduleFields;
  readonly window: Span;
  readonly onJump: (date: Date) => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const [after, before] = nearestQueries(view.query, fields, window);
  const next = useQuery(listQuery(view.resource, after));
  const previous = useQuery(listQuery(view.resource, before));
  const settled = next.data !== undefined && previous.data !== undefined;
  const found = [...(next.data?.items ?? []), ...(previous.data?.items ?? [])]
    .map((row) => spanOf(row, fields)?.from)
    .find((date) => date !== undefined);
  return (
    <div
      data-slot="timeline-empty"
      className="pointer-events-none absolute inset-x-0 top-12 flex flex-col items-center gap-2 px-(--gutter) pt-10 text-center text-sm text-text-secondary"
    >
      <p>{t(($) => $.views.timeline.empty, { resource: label.resourceInline(view.def) })}</p>
      {settled && found !== undefined ? (
        <Button
          variant="outline"
          size="sm"
          className="pointer-events-auto"
          onClick={() => onJump(found)}
        >
          {t(($) => $.views.timeline.nearest)}
        </Button>
      ) : null}
    </div>
  );
}
