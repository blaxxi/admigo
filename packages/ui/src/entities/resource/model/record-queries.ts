import { AdminError } from "@admigo/core";
import type { AdminResource, Id, ListResult, Query } from "@admigo/core";
import {
  keepPreviousData,
  queryOptions,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { QueryClient, QueryKey, UseQueryResult } from "@tanstack/react-query";
import { listedRecord } from "./queries";
import { keys } from "@/shared/api";

export function updateKey(resource: string) {
  return [resource, "update"] as const;
}

export function pendingPatch(variables: unknown, id: Id): object | undefined {
  if (typeof variables !== "object" || variables === null) return undefined;
  const target: unknown = Reflect.get(variables, "id");
  const data: unknown = Reflect.get(variables, "data");
  const sameRecord =
    (typeof target === "string" || typeof target === "number") && String(target) === String(id);
  return sameRecord && typeof data === "object" && data !== null ? data : undefined;
}

export interface RecordQueryOptions {
  readonly batched?: boolean;
}

function missing(resource: string, id: Id): AdminError {
  return new AdminError("notFound", `${resource} ${String(id)} was not found`, {
    delivery: "answered",
  });
}

async function loadOne<T extends object>(
  resource: AdminResource<T>,
  id: Id,
  signal: AbortSignal,
): Promise<T> {
  const record = await resource.load(id, { signal });
  if (record === undefined) throw missing(resource.def.name, id);
  return record;
}

export function recordQuery<T extends object>(
  resource: AdminResource<T>,
  id: Id,
  { batched = false }: RecordQueryOptions = {},
) {
  return queryOptions({
    queryKey: keys.record(resource.def.name, id),
    queryFn: ({ signal }): Promise<T> =>
      batched ? loadOne(resource, id, signal) : resource.get(id, { signal }),
  });
}

export function lookupQuery(resource: AdminResource, id: Id, key?: string) {
  const field = key ?? resource.def.idField;
  const byId = resource.def.operations.get && field === resource.def.idField;
  const queryKey: QueryKey = byId
    ? keys.record(resource.def.name, id)
    : keys.lookup(resource.def.name, field, id);
  return queryOptions({
    queryKey,
    queryFn: async ({ signal, client }): Promise<Record<string, unknown>> => {
      if (byId) return loadOne(resource, id, signal);
      const found = await listedRecord(client, resource, field, id, signal);
      if (found === undefined) throw missing(resource.def.name, id);
      return found;
    },
  });
}

export function relatedQuery<T extends object>(
  resource: AdminResource<T>,
  id: Id,
  relation: string,
  query: Query,
) {
  return queryOptions({
    queryKey: keys.related(resource.def.name, id, relation, query),
    queryFn: ({ signal }): Promise<ListResult<Record<string, unknown>>> =>
      resource.related(relation, id, query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export interface RecordState<T extends object> {
  readonly record: T | undefined;
  readonly saving: boolean;
  readonly query: UseQueryResult<T>;
}

function listedRow<T extends object>(
  client: QueryClient,
  resource: AdminResource<T>,
  id: Id,
): T | undefined {
  const { idField, name } = resource.def;
  for (const [, data] of client.getQueriesData<ListResult<T>>({ queryKey: [name, "list"] })) {
    const row = data?.items.find(
      (item) => String((item as Record<string, unknown>)[idField]) === String(id),
    );
    if (row !== undefined) return row;
  }
  return undefined;
}

export function useRecord<T extends object>(resource: AdminResource<T>, id: Id): RecordState<T> {
  const client = useQueryClient();
  const fetchable = resource.def.operations.get;
  const query = useQuery({
    ...recordQuery(resource, id),
    enabled: fetchable,
    ...(fetchable ? {} : { initialData: () => listedRow(client, resource, id) }),
  });
  const patches = useMutationState({
    filters: { mutationKey: updateKey(resource.def.name), status: "pending" },
    select: (mutation) => pendingPatch(mutation.state.variables, id),
  });
  const patch = patches.findLast((candidate) => candidate !== undefined);
  return {
    record:
      patch === undefined || query.data === undefined ? query.data : { ...query.data, ...patch },
    saving: patch !== undefined,
    query,
  };
}
