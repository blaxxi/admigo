import type { AdminResource, Query } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { listQuery, recordId, useNearNow } from "@/entities/resource";

export interface Siblings {
  readonly position: number | undefined;
  readonly total: number | undefined;
  readonly previous: string | undefined;
  readonly next: string | undefined;
}

export function useSiblings(resource: AdminResource, query: Query, id: string): Siblings {
  const near = useNearNow(resource.def, query);
  const list = useQuery({ ...listQuery(resource, near?.ahead ?? query), staleTime: Infinity });
  const past = useQuery({
    ...listQuery(resource, near?.past ?? query),
    staleTime: Infinity,
    enabled: near !== undefined,
  });
  const items = [
    ...(list.data?.items ?? []),
    ...(near === undefined ? [] : (past.data?.items ?? [])),
  ];
  const ids = items.map((row) => String(recordId(resource.def, row) ?? ""));
  const index = ids.indexOf(id);
  if (index === -1) {
    return { position: undefined, total: undefined, previous: undefined, next: undefined };
  }
  const offset = query.page.kind === "offset" ? (query.page.page - 1) * query.page.perPage : 0;
  const total =
    near === undefined
      ? list.data?.total
      : list.data?.total === undefined || past.data?.total === undefined
        ? undefined
        : list.data.total + past.data.total;
  return {
    position: offset + index + 1,
    total: total ?? ids.length,
    previous: ids[index - 1],
    next: ids[index + 1],
  };
}
