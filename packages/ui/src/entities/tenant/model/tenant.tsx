import type { AdminResource, ListResult, Query } from "@admigo/core";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import { createContext, use, useCallback, useMemo, useSyncExternalStore } from "react";
import type { ReactElement, ReactNode } from "react";
import { pageSize, recordId, titleField } from "@/entities/resource/@x/tenant";
import { keys, useAdmin } from "@/shared/api";
import type { Tenant } from "@/shared/tenancy";

type Row = Readonly<Record<string, unknown>>;

const TenantContext = createContext<Tenant | undefined>(undefined);

const TENANT_PAGE_SIZE = 100;

export function TenantProvider({
  tenant,
  children,
}: {
  readonly tenant: Tenant | undefined;
  readonly children: ReactNode;
}): ReactElement {
  return <TenantContext value={tenant}>{children}</TenantContext>;
}

function tenantsQuery(resource: AdminResource): Query {
  const title = titleField(resource.def);
  return {
    filters: [],
    sort: title === undefined ? [] : [{ field: title.name, dir: "asc" }],
    page: { kind: "offset", page: 1, perPage: pageSize(resource.def, TENANT_PAGE_SIZE) },
  };
}

const NO_TENANTS: QueryKey = ["$tenants"];

export interface Tenancy {
  readonly resource: AdminResource;
  readonly records: readonly Row[] | undefined;
  readonly error: unknown;
  readonly retry: () => void;
  readonly current: Row | undefined;
  readonly currentId: string | undefined;
  readonly select: (id: string) => void;
}

function idOf(resource: AdminResource, record: Row): string | undefined {
  const id = recordId(resource.def, record);
  return id === undefined ? undefined : String(id);
}

const NEVER = () => () => undefined;
const NONE = () => undefined;

export function useTenancy(): Tenancy | undefined {
  const tenant = use(TenantContext);
  const admin = useAdmin();
  const client = useQueryClient();
  const resource = admin.findResource(tenant?.resource);
  if (tenant !== undefined && resource === undefined) {
    throw new Error(`The tenant resource "${tenant.resource}" is not in the admin config.`);
  }
  const queryKey =
    resource === undefined ? NO_TENANTS : keys.list(resource.def.name, tenantsQuery(resource));
  const list = useQuery<ListResult<Row>>({
    queryKey,
    queryFn:
      resource === undefined
        ? skipToken
        : ({ signal }) => resource.list(tenantsQuery(resource), { signal }),
  });
  const chosen = useSyncExternalStore(tenant?.subscribe ?? NEVER, tenant?.current ?? NONE);
  const records = list.data?.items;
  const select = useCallback(
    (id: string) => {
      if (tenant === undefined || id === tenant.current()) return;
      const kept = JSON.stringify(queryKey);
      tenant.select(id);
      client.removeQueries({ predicate: (query) => JSON.stringify(query.queryKey) !== kept });
    },
    [tenant, client, queryKey],
  );
  return useMemo(() => {
    if (tenant === undefined || resource === undefined) return undefined;
    const current = records?.find((record) => idOf(resource, record) === chosen) ?? records?.[0];
    return {
      resource,
      records,
      error: list.error,
      retry: () => void list.refetch(),
      current,
      currentId: current === undefined ? undefined : idOf(resource, current),
      select,
    };
  }, [tenant, resource, records, chosen, list, select]);
}

export function useTenantChoice(): string | undefined {
  const tenant = use(TenantContext);
  return useSyncExternalStore(tenant?.subscribe ?? NEVER, tenant?.current ?? NONE);
}
