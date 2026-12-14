import { cn } from "cn";
import { addDays, addHours } from "date-fns";
import type { ReactElement } from "react";
import { useFormat } from "@/shared/i18n";
import type { Span } from "../model/schedule";
import type { Scale, Zoom } from "../model/timeline";

export interface TimelineHeaderProps {
  readonly corner: string;
  readonly scale: Scale;
  readonly window: Span;
  readonly zoom: Zoom;
  readonly unitWidth: number;
  readonly timeZone: string | undefined;
}

export function TimelineHeader({
  corner,
  scale,
  window,
  zoom,
  unitWidth,
  timeZone,
}: TimelineHeaderProps): ReactElement {
  const format = useFormat();
  const hours = scale.unit === "hour";
  const units = Array.from({ length: scale.count }, (_, index) =>
    hours ? addHours(window.from, index) : addDays(window.from, index),
  );
  const boundary = (unit: Date) => (hours ? unit.getHours() === 0 : unit.getDate() === 1);
  const segments = units.reduce<Date[][]>((all, unit) => {
    const last = all.at(-1);
    if (last === undefined || boundary(unit)) all.push([unit]);
    else last.push(unit);
    return all;
  }, []);
  const monthName = format.dateFormat({ month: "short", timeZone });
  const dayName = format.dateFormat({ weekday: "short", month: "short", day: "numeric", timeZone });
  const hourName = format.dateFormat({ hour: "numeric", timeZone });
  return (
    <div aria-hidden className="sticky top-0 z-20 flex h-12 border-b border-border bg-background">
      <span
        data-slot="timeline-corner"
        className="sticky start-0 z-10 flex w-(--label-w) shrink-0 items-start border-e border-border bg-background px-(--gutter) pt-1.5 text-xs font-medium text-text-secondary"
      >
        {corner}
      </span>
      <div className="relative flex">
        {segments.map((segment) => {
          const head = segment[0];
          if (head === undefined) return null;
          return (
            <div
              key={head.getTime()}
              className={cn("flex shrink-0 flex-col", boundary(head) && "border-s border-border")}
              style={{ width: segment.length * unitWidth }}
            >
              <span
                data-slot="timeline-period"
                className="sticky start-(--label-w) self-start px-1 pt-1.5 text-xs font-medium whitespace-nowrap text-text-secondary data-cut:invisible"
              >
                {hours ? dayName.format(head) : monthName.format(head)}
              </span>
              <div className="mt-auto flex">
                {segment.map((unit) => (
                  <span
                    key={unit.getTime()}
                    data-slot="timeline-unit"
                    className={cn(
                      "flex shrink-0 pb-1.5 text-2xs text-text-tertiary tabular-nums",
                      hours ? "justify-start ps-1" : "justify-center",
                    )}
                    style={{ width: unitWidth }}
                  >
                    {hours ? hourName.format(unit) : zoom === "weeks" ? unit.getDate() : null}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
