import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, Query } from "@admigo/core";
import { cn } from "cn";
import type { ReactElement } from "react";
import { Cell, EventCell, RecordLine, relationResource, ResourceIcon } from "@/entities/resource";
import type { EventPlan } from "@/entities/resource";
import { statusStyle, useSettings } from "@/shared/config";
import { StatusGlyph } from "@/shared/ui/identity";
import { useLabel } from "@/shared/i18n";
import type { Formatters } from "@/shared/i18n";
import { constructFrom, differenceInCalendarDays } from "date-fns";
import { dayKey, parseWhen } from "../model/schedule";
import type { ReadMarks } from "../model/feed";
import type { QuickEdit } from "../model/use-quick-edit";
import type { Row, ViewContext } from "../model/use-view";
import type { FeedViewProps } from "./feed-view";

interface DayGroup {
  readonly key: string;
  readonly label: string;
  readonly rows: readonly Row[];
}

function dayName(day: Date, format: Formatters): string {
  const now = constructFrom(day, new Date());
  const offset = differenceInCalendarDays(day, now);
  if (offset === 0 || offset === -1) {
    const word = format.relative(day, now, { style: "day" });
    return word.charAt(0).toLocaleUpperCase(format.locale) + word.slice(1);
  }
  return format
    .dateFormat({ weekday: "short", month: "short", day: "numeric", timeZone: format.timeZone })
    .format(day);
}

export function byDay(
  rows: readonly Row[],
  time: FieldDef | undefined,
  format: Formatters,
): readonly DayGroup[] {
  const groups: { key: string; label: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const when = time === undefined ? undefined : parseWhen(row[time.name], format.timeZone);
    const key = when === undefined ? "none" : dayKey(when);
    const last = groups.at(-1);
    if (last !== undefined && last.key === key) last.rows.push(row);
    else groups.push({ key, label: when === undefined ? "" : dayName(when, format), rows: [row] });
  }
  return groups;
}

export function newestFirst(query: Query, time: FieldDef | undefined): Query {
  if (query.sort.length > 0 || time === undefined || time.sortable === false) return query;
  return { ...query, sort: [{ field: time.name, dir: "desc" }] };
}

export function Related({
  view,
  field,
  row,
  size,
}: {
  readonly view: ViewContext;
  readonly field: FieldDef | undefined;
  readonly row: Row;
  readonly size: 24 | 32;
}): ReactElement | null {
  if (field === undefined) return null;
  const target = relationResource(field);
  const resource = target === undefined ? undefined : view.find(target);
  const value = row[field.name];
  if (resource === undefined) return null;
  if (!isRecord(value) && typeof value !== "string" && typeof value !== "number") return null;
  return <RecordLine resource={resource} value={value} size={size} />;
}

export function Heading({
  view,
  plan,
  row,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
}): ReactElement {
  const { statuses } = useSettings();
  const label = useLabel();
  const { def } = view;
  const marker = def.fields.find(
    (field) =>
      field.type === "enum" &&
      field !== plan.event &&
      statusStyle(statuses, def.name, field.name, row[field.name]) !== undefined,
  );
  const style =
    marker === undefined
      ? undefined
      : statusStyle(statuses, def.name, marker.name, row[marker.name]);
  const event = plan.event === undefined ? undefined : row[plan.event.name];
  const text =
    plan.event !== undefined && (typeof event === "string" || typeof event === "number")
      ? label.enumValue(def, plan.event, event)
      : undefined;
  return (
    <span
      data-slot="feed-heading"
      className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-text-strong"
    >
      {style === undefined ? (
        <ResourceIcon def={def} className="size-4 text-icon" />
      ) : (
        <StatusGlyph kind={style.glyph} hue={style.hue} />
      )}
      {text === undefined ? null : <span className="truncate">{text}</span>}
    </span>
  );
}

function Summary({
  view,
  plan,
  row,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
}): ReactElement | null {
  if (plan.body !== undefined) {
    const text = row[plan.body.name];
    return typeof text === "string" ? (
      <p className="line-clamp-2 text-sm text-text-secondary">{text}</p>
    ) : null;
  }
  if (plan.event === undefined) return null;
  return <EventLine view={view} row={row} />;
}

export function EventLine({
  view,
  row,
}: {
  readonly view: ViewContext;
  readonly row: Row;
}): ReactElement | null {
  return <EventCell def={view.def} record={row} verb className="flex-wrap" />;
}

export function FeedItem({
  view,
  plan,
  row,
  marks,
  selected,
  onSelect,
  render,
  edit,
}: {
  readonly view: ViewContext;
  readonly plan: EventPlan;
  readonly row: Row;
  readonly marks: ReadMarks;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly render: FeedViewProps["renderItem"];
  readonly edit: QuickEdit;
}): ReactElement {
  const { def } = view;
  const id = view.idOf(row);
  const unread = marks.unread(id, row);
  if (render !== undefined) {
    return (
      <div
        role="option"
        id={`feed-${def.name}-${id}`}
        aria-selected={selected}
        data-slot="feed-item"
        data-unread={unread ? "" : undefined}
        onClick={onSelect}
        className="cursor-pointer rounded-md"
      >
        {render({
          record: row,
          id,
          open: () => view.open(id),
          save: (values) => edit.patch(row, values),
          selected,
          unread,
        })}
      </div>
    );
  }
  return (
    <div
      role="option"
      id={`feed-${def.name}-${id}`}
      aria-selected={selected}
      data-slot="feed-item"
      data-unread={unread ? "" : undefined}
      onClick={onSelect}
      className={cn(
        "relative flex cursor-pointer flex-col gap-1 rounded-md px-2.5 py-2 transition-colors duration-fast hover:bg-fill-subtle aria-selected:bg-fill",
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {unread ? (
          <span
            aria-hidden
            className="absolute start-0.5 top-3.5 size-1.5 rounded-full bg-primary"
          />
        ) : null}
        <span className={cn("flex min-w-0 flex-1", unread && "[&_*]:font-semibold")}>
          {plan.person === undefined ? (
            <Heading view={view} plan={plan} row={row} />
          ) : (
            <Related view={view} field={plan.person} row={row} size={24} />
          )}
        </span>
        {plan.time === undefined ? null : (
          <span className="shrink-0 text-xs text-text-secondary">
            <Cell def={def} field={plan.time} record={row} />
          </span>
        )}
      </div>
      <div
        className={cn("flex min-w-0 flex-col gap-1", plan.person === undefined ? "ps-5.5" : "ps-8")}
      >
        {plan.person === undefined && plan.body === undefined ? null : (
          <Summary view={view} plan={plan} row={row} />
        )}
        {plan.parent === undefined && plan.status === undefined ? null : (
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {plan.status === undefined ? null : <Cell def={def} field={plan.status} record={row} />}
            {plan.parent === undefined ? null : (
              <span className="flex min-w-0 truncate">
                <Cell def={def} field={plan.parent} record={row} />
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
