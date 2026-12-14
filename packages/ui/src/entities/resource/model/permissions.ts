import type { AdminResource, ResourcePermissions } from "@admigo/core";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { keys } from "@/shared/api";

export type Permission = ResourcePermissions["create"];

const PERMISSIONS_STALE_MS = 5 * 60_000;
const ALLOWED: Permission = { allowed: true };
const UNAVAILABLE: Permission = { allowed: false };

export function permissionsQuery(resource: AdminResource) {
  return queryOptions({
    queryKey: keys.permissions(resource.def.name),
    queryFn: ({ signal }) => resource.permissions({ signal }),
    staleTime: PERMISSIONS_STALE_MS,
    retry: false,
  });
}

function offered(resource: AdminResource): ResourcePermissions {
  const { operations } = resource.def;
  const verdict = (available: boolean) => (available ? ALLOWED : UNAVAILABLE);
  return {
    read: ALLOWED,
    create: verdict(operations.create),
    update: verdict(operations.update),
    delete: verdict(operations.delete),
    actions: Object.fromEntries(resource.actions.map((action) => [action.operationId, ALLOWED])),
  };
}

export function usePermissions(resource: AdminResource): ResourcePermissions {
  const declared = useMemo(() => offered(resource), [resource]);
  const { data } = useQuery({
    ...permissionsQuery(resource),
    initialData: declared,
    initialDataUpdatedAt: 0,
  });
  return data;
}

export function actionPermission(
  permissions: ResourcePermissions,
  operationId: string,
): Permission {
  return permissions.actions[operationId] ?? ALLOWED;
}
