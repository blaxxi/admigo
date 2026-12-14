import { isRecord } from "@admigo/core/primitives";
import type { Id } from "@admigo/core";
import type { ReactElement } from "react";
import { useRecord, TimelineBar, useTimelineChoice } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { LifecycleTimelineSetting } from "@/shared/config";

export interface LifecycleTimelineProps {
  readonly resource: string;
  readonly id: Id;
  readonly field?: string;
  readonly timeline?: LifecycleTimelineSetting | boolean;
  readonly className?: string;
}

export function LifecycleTimeline({
  resource: name,
  id,
  field,
  timeline,
  className,
}: LifecycleTimelineProps): ReactElement | null {
  const admin = useAdmin();
  const resource = admin.findResource(name);
  if (resource === undefined) throw new Error(`LifecycleTimeline: there is no resource "${name}".`);
  const { record } = useRecord(resource, id);
  const choice = useTimelineChoice(
    resource.def,
    field,
    timeline ?? (field === undefined ? undefined : true),
  );
  if (choice === undefined || !isRecord(record)) return null;
  return (
    <TimelineBar
      def={resource.def}
      record={record}
      choice={choice}
      {...(className === undefined ? {} : { className })}
    />
  );
}
