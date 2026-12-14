import type { AdminResource } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { ReactElement } from "react";
import {
  defaultQuery,
  isOnePerParent,
  isStatusResource,
  listQuery,
  rowKey,
} from "@/entities/resource";
import { StatusBoard } from "@/widgets/insights";
import { useLabel } from "@/shared/i18n";
import { RecordLayout } from "@/pages/record";
import { ResourceListPage } from "@/pages/resource-list";
import { useAdmin } from "@/shared/api";
import { HubTabs } from "@/widgets/app-shell";

function OnlyRecord({ resource }: { readonly resource: AdminResource }): ReactElement | null {
  const { def } = resource;
  const list = useQuery(listQuery(resource, defaultQuery(def)));
  if (list.data === undefined && list.error === null) return null;
  const [only, ...rest] = list.data?.items ?? [];
  const single =
    only !== undefined &&
    rest.length === 0 &&
    list.data?.nextCursor === undefined &&
    (list.data?.total ?? 1) === 1;
  if (!single) return <ResourceListPage />;
  return <RecordLayout resource={def.name} id={rowKey(def, only)} />;
}

export function ListRoute(): ReactElement {
  return (
    <>
      <HubTabs />
      <ListBody />
    </>
  );
}

const STATUS_LIST_ROWS = 200;

function ListBody(): ReactElement | null {
  const admin = useAdmin();
  const label = useLabel();
  const { resource: name } = useParams({ strict: false });
  const resource = admin.findResource(name);
  if (resource !== undefined && isStatusResource(resource.def))
    return (
      <StatusBoard
        key={resource.def.name}
        resources={[resource.def.name]}
        title={label.resource(resource.def)}
        limit={STATUS_LIST_ROWS}
      />
    );
  if (resource !== undefined && resource.def.operations.get && isOnePerParent(resource.def)) {
    return <OnlyRecord key={resource.def.name} resource={resource} />;
  }
  return <ResourceListPage />;
}
