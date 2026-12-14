import { useNavigate } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { defaultQuery, useRecordParam } from "@/entities/resource";
import { useRecordPeek } from "@/features/peek-record";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { HubTabs } from "@/widgets/app-shell";
import { RecordPeek } from "@/widgets/record-view";
import { RelatedTable } from "@/widgets/resource-table";

function Peek(): ReactElement | null {
  const admin = useAdmin();
  const navigate = useNavigate();
  const peeked = useRecordParam("peek").record;
  const controls = useRecordPeek();
  const resource = admin.findResource(peeked?.resource);
  if (peeked === undefined || resource === undefined) return null;
  return (
    <RecordPeek
      resource={resource}
      id={peeked.id}
      overlay
      query={defaultQuery(resource.def)}
      onMove={(id) => controls.open(resource.def.name, id)}
      onClose={controls.close}
      related={(relation, limit) => (
        <RelatedTable
          key={relation.name}
          parent={resource}
          parentId={peeked.id}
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

export function CustomPageFrame({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <>
      <HubTabs />
      {children}
      <Peek />
    </>
  );
}
