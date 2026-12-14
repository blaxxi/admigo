import type { AdminResource, Query } from "@admigo/core";
import { useNavigate } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { leadsWithEvent } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { RecordPeek } from "@/widgets/record-view";
import type { usePeek } from "@/widgets/record-view";
import { RelatedTable } from "@/widgets/resource-table";
import { EventRecordSummary } from "@/widgets/resource-views";

export function ListPeek({
  resource,
  id,
  overlay,
  query,
  peek,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly overlay: boolean;
  readonly query: Query;
  readonly peek: ReturnType<typeof usePeek>;
}): ReactElement {
  const navigate = useNavigate();
  const admin = useAdmin();
  const { def } = resource;
  return (
    <RecordPeek
      resource={resource}
      id={id}
      overlay={overlay}
      {...(leadsWithEvent(def, (name) => admin.findResource(name)?.def)
        ? { header: <EventRecordSummary resource={resource} id={id} /> }
        : {})}
      query={query}
      onMove={peek.open}
      onClose={peek.close}
      related={(relation, limit) => (
        <RelatedTable
          key={relation.name}
          parent={resource}
          parentId={id}
          relation={relation}
          limit={limit}
          onOpen={(child, target) =>
            void navigate({ to: ROUTE_PATHS.record, params: { resource: child, id: target } })
          }
        />
      )}
    />
  );
}
