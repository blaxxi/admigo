import type { FieldDef } from "@admigo/core";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { statusStyle, useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { StatusGlyph } from "@/shared/ui/identity";
import { hueOf } from "../model/timeline";
import type { Placed, Scale } from "../model/timeline";
import type { BarDrag, Visible } from "../model/use-timeline";
import type { ViewContext } from "../model/use-view";

const MIN_BAR = 6;
const NARROW_BAR = 96;
const BAR_INSET = 2;
const BAR_TOP = 4;
export const LANE_PX = 36;

type Side = "before" | "after";

function sideOf(visible: Visible | undefined, from: number, to: number): Side | undefined {
  if (visible === undefined) return undefined;
  if (to <= visible.start) return "before";
  if (from >= visible.end) return "after";
  return undefined;
}

function BarMarker({
  side,
  title,
  onShow,
}: {
  readonly side: Side;
  readonly title: string;
  readonly onShow: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        "pointer-events-none absolute inset-0 flex items-center",
        side === "after" && "justify-end",
      )}
    >
      <button
        type="button"
        data-slot="timeline-marker"
        aria-label={t(($) => $.views.timeline.show, { title })}
        onClick={onShow}
        className={cn(
          "pointer-events-auto sticky z-10 flex size-7 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-text-secondary shadow-xs outline-none transition-colors duration-fast hover:bg-[linear-gradient(var(--fill),var(--fill))] hover:text-text focus-visible:focus-ring",
          side === "before" ? "start-[calc(var(--label-w)+--spacing(1))]" : "end-1",
        )}
      >
        <HugeiconsIcon
          icon={side === "before" ? ArrowLeft01Icon : ArrowRight01Icon}
          strokeWidth={1.5}
          className="size-4 rtl:rotate-180"
        />
      </button>
    </span>
  );
}

export interface BarTimeline {
  readonly view: ViewContext;
  readonly name: (row: Placed["row"]) => string;
  readonly scale: Scale;
  readonly unitWidth: number;
  readonly width: number;
  readonly visible: Visible | undefined;
  readonly activeId: string | undefined;
  readonly editable: boolean;
  readonly lane: FieldDef | undefined;
  readonly drag: BarDrag;
  readonly reveal: (start: number) => void;
  readonly when: (date: Date) => string;
}

interface BarBox {
  readonly start: number;
  readonly width: number;
  readonly before: boolean;
  readonly after: boolean;
  readonly shown: boolean;
}

function barBox(
  { scale, unitWidth, width, drag }: BarTimeline,
  placed: Placed,
  id: string,
): BarBox {
  const total = scale.count;
  const active = drag.drag?.id === id ? drag.drag : undefined;
  const shift = active === undefined ? 0 : active.days;
  const [from, to] = scale.edges(placed.span);
  const fromUnit = from + (active?.kind === "move" || active?.kind === "start" ? shift : 0);
  const toUnit = to + (active?.kind === "move" || active?.kind === "end" ? shift : 0);
  const left = Math.max(fromUnit, 0);
  const right = Math.min(Math.max(toUnit, fromUnit), total);
  const before = fromUnit <= 0;
  const after = toUnit >= total;
  const boxWidth = Math.max(
    (right - left) * unitWidth - (before ? 0 : BAR_INSET) - (after ? 0 : BAR_INSET),
    MIN_BAR,
  );
  const start = Math.max(
    Math.min(left * unitWidth + (before ? 0 : BAR_INSET), width - boxWidth),
    0,
  );
  return { start, width: boxWidth, before, after, shown: right > left };
}

function useBarLabel(timeline: BarTimeline, placed: Placed) {
  const { t } = useTranslation();
  const label = useLabel();
  const { statuses } = useSettings();
  const { view } = timeline;
  const state = view.shape.status;
  const value = state === undefined ? undefined : placed.row[state.name];
  const style =
    state === undefined ? undefined : statusStyle(statuses, view.def.name, state.name, value);
  const stateText =
    state === undefined ||
    style === undefined ||
    (typeof value !== "string" && typeof value !== "number")
      ? undefined
      : label.enumValue(view.def, state, value);
  const range = t(($) => $.views.timeline.range, {
    start: timeline.when(placed.span.from),
    end: timeline.when(placed.span.to),
  });
  return { style, stateText, range, hue: hueOf(view, placed.row, statuses) };
}

const HANDLE =
  "absolute inset-y-0 w-1.5 cursor-ew-resize opacity-0 transition-[opacity,background-color] duration-fast group-hover/bar:opacity-100 group-hover/bar:bg-(--hue-dot)/40";

export function TimelineBar({
  timeline,
  placed,
  track,
}: {
  readonly timeline: BarTimeline;
  readonly placed: Placed;
  readonly track: number;
}): ReactElement {
  const { t } = useTranslation();
  const { view, drag, editable, lane, visible, activeId } = timeline;
  const { row } = placed;
  const top = track * LANE_PX + BAR_TOP;
  const id = view.idOf(row);
  const title = timeline.name(row);
  const box = barBox(timeline, placed, id);
  const { style, stateText, range, hue } = useBarLabel(timeline, placed);
  const narrow = box.width < NARROW_BAR;
  const hidden = visible === undefined ? 0 : visible.start - box.start;
  const lead = Math.min(Math.max(hidden, 0), Math.max(box.width - NARROW_BAR, 0));
  const side = box.shown ? sideOf(visible, box.start, box.start + box.width) : undefined;
  return (
    <Fragment>
      {box.shown ? (
        <button
          type="button"
          data-slot="timeline-bar"
          data-active={activeId === id ? "" : undefined}
          data-before={box.before ? "" : undefined}
          data-after={box.after ? "" : undefined}
          data-hue={hue}
          aria-label={[title, stateText, range].filter((part) => part !== undefined).join(", ")}
          aria-roledescription={editable ? t(($) => $.views.timeline.bar) : undefined}
          onPointerDown={drag.begin(row, "move")}
          onKeyDown={drag.keys(row)}
          onClick={() => {
            if (!drag.dragged.current) view.open(id);
          }}
          className={cn(
            "group/bar absolute flex h-7 min-w-0 items-center overflow-hidden rounded-md border border-(--hue-dot)/45 bg-hue-fill text-xs font-medium text-hue-ink outline-none transition-[box-shadow] duration-fast focus-visible:focus-ring data-active:border-(--hue-dot) data-after:rounded-e-none data-after:border-e-0 data-before:rounded-s-none data-before:border-s-0",
            !narrow && "px-2",
            editable && "cursor-grab touch-none active:cursor-grabbing",
            drag.drag?.id === id && "shadow-pop",
          )}
          style={{ insetInlineStart: box.start, width: box.width, top }}
        >
          {editable ? (
            <span
              aria-hidden
              onPointerDown={drag.begin(row, "start")}
              className={cn(HANDLE, "start-0")}
            />
          ) : null}
          {narrow ? null : (
            <span className="flex min-w-0 items-center gap-1.5" style={{ marginInlineStart: lead }}>
              {style === undefined || lane === undefined ? null : (
                <span data-slot="bar-status" className="flex shrink-0">
                  <StatusGlyph kind={style.glyph} hue={style.hue} className="text-hue-ink" />
                </span>
              )}
              <span className="truncate">{title}</span>
            </span>
          )}
          {editable ? (
            <span
              aria-hidden
              onPointerDown={drag.begin(row, "end")}
              className={cn(HANDLE, "end-0")}
            />
          ) : null}
        </button>
      ) : null}
      {!box.shown || !narrow || lane === undefined ? null : (
        <span
          aria-hidden
          className="pointer-events-none absolute flex h-7 items-center text-xs whitespace-nowrap text-text-secondary"
          style={{ insetInlineStart: box.start + box.width + BAR_INSET * 3, top }}
        >
          {title}
        </span>
      )}
      {side === undefined || lane !== undefined ? null : (
        <BarMarker side={side} title={title} onShow={() => timeline.reveal(box.start)} />
      )}
    </Fragment>
  );
}
