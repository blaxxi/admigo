import { isRecord } from "@admigo/core/primitives";
import type { AdminResource } from "@admigo/core";
import type { ReactElement, ReactNode } from "react";
import { useRecord, eventPlan, payloadDetails } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useViewContext } from "../model/use-view";
import type { Row } from "../model/use-view";
import { Details, EventContext } from "./feed-reading";
import type { EventTargetSlot } from "./feed-reading";
import { EventLine } from "./feed-item";

export interface EventSummaryProps {
  readonly resource: string;
  readonly record: Row;
  readonly renderTarget?: (target: EventTargetSlot) => ReactNode;
}

export function EventSummary({
  resource,
  record,
  renderTarget,
}: EventSummaryProps): ReactElement | null {
  const admin = useAdmin();
  const view = useViewContext({ resource });
  if (view === undefined) return null;
  const plan = eventPlan(view.def, view.shape);
  if (plan.event === undefined) return null;
  const names = admin.resources.map((candidate) => candidate.def.name);
  const payloads = view.def.fields.filter(
    (field) =>
      field.type === "json" &&
      isRecord(record[field.name]) &&
      payloadDetails(view.def, plan, record, names, field).length > 0,
  );
  return (
    <section data-slot="event-summary" className="flex min-w-0 flex-col gap-4">
      <div className="text-base [&_[data-slot=feed-event]]:text-base">
        <EventLine view={view} row={record} />
      </div>
      {payloads.map((field) => (
        <Details key={field.name} view={view} plan={plan} field={field} row={record} />
      ))}
      <EventContext
        view={view}
        plan={plan}
        row={record}
        {...(renderTarget === undefined ? {} : { renderTarget })}
      />
    </section>
  );
}

export interface EventRecordSummaryProps {
  readonly resource: AdminResource;
  readonly id: string;
  readonly renderTarget?: (target: EventTargetSlot) => ReactNode;
}

export function EventRecordSummary({
  resource,
  id,
  renderTarget,
}: EventRecordSummaryProps): ReactElement | null {
  const { record } = useRecord(resource, id);
  if (!isRecord(record)) return null;
  return (
    <EventSummary
      resource={resource.def.name}
      record={record}
      {...(renderTarget === undefined ? {} : { renderTarget })}
    />
  );
}
