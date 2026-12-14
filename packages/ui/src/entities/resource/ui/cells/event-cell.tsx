import type { ResourceDef } from "@admigo/core";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import { dataShape } from "../../model/archetype";
import { eventChange, eventPlan, eventSubject, eventTarget } from "../../model/event";
import { RelationCell } from "./record-cells";
import { StateValue } from "./state-value";

type Row = Readonly<Record<string, unknown>>;

export interface EventCellProps {
  readonly def: ResourceDef;
  readonly record: Row;
  readonly verb?: boolean;
  readonly fold?: boolean;
  readonly className?: string;
}

export function EventCell({
  def,
  record,
  verb = false,
  fold = false,
  className,
}: EventCellProps): ReactElement | null {
  const admin = useAdmin();
  const label = useLabel();
  const find = (name: string) => admin.findResource(name)?.def;
  const plan = eventPlan(def, dataShape(def, find));
  const names = admin.resources.map((resource) => resource.def.name);
  const target = eventTarget(def, plan, record, names) ?? eventSubject(def, plan, record, names);
  const resource = admin.findResource(target?.resource);
  const change = eventChange(def, record);
  const value = plan.event === undefined ? undefined : record[plan.event.name];
  const text =
    plan.event !== undefined && (typeof value === "string" || typeof value === "number")
      ? label.enumValue(def, plan.event, value)
      : undefined;
  if (target === undefined && change === undefined && (!verb || text === undefined)) return null;
  return (
    <span
      data-slot="feed-event"
      className={cn(
        "flex min-w-0 items-center gap-x-1.5 gap-y-1 text-sm text-text",
        fold && "h-(--chip-h) flex-wrap overflow-hidden",
        className,
      )}
    >
      <span data-slot="feed-what" className="flex max-w-full min-w-0 items-center gap-x-1.5">
        {verb && text !== undefined ? (
          <span className="shrink-0 whitespace-nowrap">{text}</span>
        ) : null}
        {target === undefined || resource === undefined ? null : (
          <span className="flex min-w-0">
            <RelationCell resource={resource} value={target.id} />
          </span>
        )}
      </span>
      {change === undefined ? null : (
        <span
          data-slot="feed-change"
          className="flex shrink-0 items-center gap-1 text-text-secondary"
        >
          <StateValue resource={resource?.def} change={change} state={change.from} />
          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={1.5} className="size-3.5" />
          <StateValue resource={resource?.def} change={change} state={change.to} />
        </span>
      )}
    </span>
  );
}
