import type { LabelSurface } from "@/shared/i18n";
import type { ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Cell } from "@/entities/resource";
import { useFormat, useLabel } from "@/shared/i18n";
import { useMinute } from "@/shared/lib";
import { Button } from "@/shared/ui/shadcn";
import { timelineEvents } from "../model/layout";
import type { RecordLayout, TimelineEvent } from "../model/layout";
import { Section } from "./record-header";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

const MIN_EVENTS = 2;

const CLOCK_SLACK_MS = 60_000;

function EventDetail({ event }: { readonly event: TimelineEvent }): ReactElement | null {
  const format = useFormat();
  if (event.detail.length === 0) return null;
  const texts = event.detail.flatMap(({ value, money }) => {
    if (typeof value === "number") return [money ? format.money(value) : format.number(value)];
    return typeof value === "string" && value !== "" ? [value] : [];
  });
  return <span className="text-text-secondary"> · {texts.join(" · ")}</span>;
}

function EventTitle({
  def,
  event,
  record,
}: {
  readonly def: ResourceDef;
  readonly event: TimelineEvent;
  readonly record: Row;
}): ReactElement {
  const label = useLabel();
  if (event.field.union !== undefined) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="font-medium text-text-strong">
          {label.field(def, event.field, SURFACE)}
        </span>
        <Cell def={def} field={event.field} record={record} />
      </span>
    );
  }
  const [part] = event.detail;
  const state = part?.value;
  if (
    event.field.type === "enum" &&
    (typeof state === "string" || typeof state === "number" || typeof state === "boolean")
  ) {
    return (
      <span className="font-medium text-text-strong">
        {label.enumValue(def, event.field, state)}
      </span>
    );
  }
  return (
    <>
      <span className="font-medium text-text-strong">
        {label.field(def, event.item ?? event.field)}
      </span>
      <EventDetail event={event} />
    </>
  );
}

export function Timeline({
  def,
  layout,
  record,
  limit,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly limit: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useFormat();
  const now = useMinute();
  const [all, setAll] = useState(false);
  const events = timelineEvents(layout, record, new Date(now + CLOCK_SLACK_MS));
  if (events.length < MIN_EVENTS) return null;
  const shown = all ? events : events.slice(0, limit);
  return (
    <Section
      title={t(($) => $.record.timeline)}
      {...(all || events.length <= limit
        ? {}
        : {
            action: (
              <Button variant="link" size="sm" onClick={() => setAll(true)}>
                {t(($) => $.record.showAll, { count: events.length })}
              </Button>
            ),
          })}
    >
      <ol data-slot="timeline" className="relative flex flex-col">
        {shown.map((event, index) => (
          <li
            key={`${event.field.name}:${event.at}:${String(index)}`}
            className="relative flex min-h-7 flex-col gap-0.5 ps-5 pb-3 last:pb-0"
          >
            {index === shown.length - 1 ? null : (
              <span aria-hidden className="absolute start-[3px] top-3 bottom-0 w-px bg-border" />
            )}
            <span
              aria-hidden
              className={cn(
                "absolute start-0 top-[7px] size-[7px] rounded-[50%] border-[1.5px] border-border-strong bg-background",
                index === 0 && "border-text-strong bg-text-strong",
              )}
            />
            <span className="text-sm text-text">
              <EventTitle def={def} event={event} record={record} />
            </span>
            <time dateTime={event.at} className="text-xs text-text-secondary tabular-nums">
              {event.field.type === "date"
                ? format.listDate(event.at, new Date(now))
                : format.listDateTime(event.at, new Date(now))}
            </time>
          </li>
        ))}
      </ol>
    </Section>
  );
}
