import type { AdminResource, Query } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { defaultQuery, listQuery } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { ListMeta, MetricFilter } from "@/shared/config";

export interface ListMetaOptions {
  readonly filters?: readonly MetricFilter[];
  readonly search?: string;
}

export interface ListMetaState {
  readonly meta: ListMeta;
  readonly status: "loading" | "error" | "ready";
  readonly refetch: () => void;
}

const NO_META: ListMeta = {};
const NO_FILTERS: readonly MetricFilter[] = [];

export function metaQuery(resource: AdminResource, options: ListMetaOptions): Query {
  const { filters = NO_FILTERS, search } = options;
  return {
    ...defaultQuery(resource.def),
    filters,
    ...(search === undefined || search === "" ? {} : { search }),
  };
}

export function useResourceMeta(resource: AdminResource, query: Query): ListMetaState {
  const list = useQuery({ ...listQuery(resource, query), enabled: resource.def.operations.list });
  return {
    meta: list.data?.meta ?? NO_META,
    status: list.isError ? "error" : list.data === undefined ? "loading" : "ready",
    refetch: () => void list.refetch(),
  };
}

export function useListMeta(resource: string, options: ListMetaOptions = {}): ListMetaState {
  const admin = useAdmin();
  const found = admin.findResource(resource);
  if (found === undefined) throw new Error(`useListMeta: there is no resource "${resource}".`);
  return useResourceMeta(found, metaQuery(found, options));
}
