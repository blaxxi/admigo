import { AdminError } from "@admigo/core";
import type { AdminResource, Query } from "@admigo/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  infiniteListQuery,
  listQuery,
  pagedListQuery,
  pageFilter,
  useNearNow,
} from "@/entities/resource";
import type { NearNow } from "@/entities/resource";
import { useBoundsIssue } from "@/features/filter-list";
import type { Row } from "./columns";

const NO_ROWS: readonly Row[] = [];

export const BOUNDS_ORDER = "boundsOrder";

export interface Rows {
  readonly rows: readonly Row[];
  readonly total: number | undefined;
  readonly loading: boolean;
  readonly refreshing: boolean;
  readonly error: unknown;
  readonly stale: boolean;
  readonly retry: () => void;
  readonly more?:
    { readonly next: () => void; readonly pending: boolean; readonly failed?: boolean } | undefined;
  readonly exhausted?: boolean;
  readonly partial?: boolean;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
}

function useOffsetRows(resource: AdminResource, query: Query, enabled: boolean): Rows {
  const list = useQuery({ ...listQuery(resource, query), enabled });
  return {
    rows: list.data?.items ?? NO_ROWS,
    total: list.data?.total,
    meta: list.data?.meta,
    loading: list.isLoading,
    refreshing: list.isPlaceholderData,
    error: list.data === undefined ? list.error : null,
    stale: list.isRefetchError,
    retry: () => void list.refetch(),
  };
}

function useMoreRows(
  list: {
    readonly data:
      | {
          readonly pages: readonly {
            readonly items: readonly Row[];
            readonly total?: number | undefined;
            readonly meta?: Readonly<Record<string, unknown>> | undefined;
          }[];
        }
      | undefined;
    readonly isPending: boolean;
    readonly isPlaceholderData: boolean;
    readonly error: unknown;
    readonly isRefetchError: boolean;
    readonly hasNextPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly isFetchNextPageError: boolean;
    readonly fetchNextPage: () => unknown;
    readonly refetch: () => unknown;
  },
  enabled: boolean,
): Rows {
  const rows = useMemo(
    () => list.data?.pages.flatMap((page) => [...page.items]) ?? NO_ROWS,
    [list.data],
  );
  const reported = list.data?.pages[0]?.total;
  return {
    rows,
    total: reported ?? (list.data === undefined || list.hasNextPage ? undefined : rows.length),
    meta: list.data?.pages[0]?.meta,
    loading: list.isPending && enabled,
    refreshing: list.isPlaceholderData,
    error: list.data === undefined ? list.error : null,
    stale: list.isRefetchError,
    retry: () => void list.refetch(),
    more: list.hasNextPage
      ? {
          next: () => void list.fetchNextPage(),
          pending: list.isFetchingNextPage,
          ...(list.isFetchNextPageError ? { failed: true } : {}),
        }
      : undefined,
    exhausted: list.data !== undefined && !list.hasNextPage,
  };
}

export function useRows(resource: AdminResource, wanted: Query): Rows {
  const { def } = resource;
  const filter = useMemo(() => pageFilter(def, wanted), [def, wanted]);
  const near = useNearNow(def, filter.query);
  const order = useBoundsIssue(def.name, wanted.filters);
  const asks = order === undefined;
  const { total, cursor } = resource.capabilities();
  const numbered = total && !cursor;
  const split = near ?? { ahead: filter.query, past: filter.query };
  const plain = useServerRows(resource, filter.query, asks && near === undefined);
  const stream = useStreamNear(resource, split, asks && near !== undefined && !numbered);
  const pages = usePagesNear(resource, split, asks && near !== undefined && numbered);
  const refused = useMemo(
    () =>
      order === undefined ? undefined : new AdminError("validation", order, { code: BOUNDS_ORDER }),
    [order],
  );
  const rows = near === undefined ? plain : numbered ? pages : stream;
  const kept = useMemo(
    () => (filter.partial ? rows.rows.filter(filter.keep) : rows.rows),
    [filter, rows.rows],
  );
  if (refused !== undefined)
    return { ...plain, rows: NO_ROWS, total: undefined, loading: false, error: refused };
  if (!filter.partial) return rows;
  return { ...rows, rows: kept, partial: true };
}

function sum(left: number | undefined, right: number | undefined): number | undefined {
  return left === undefined || right === undefined ? undefined : left + right;
}

function useStreamNear(resource: AdminResource, near: NearNow, on: boolean): Rows {
  const ahead = useServerRows(resource, near.ahead, on);
  const past = useServerRows(resource, near.past, on);
  const done = !ahead.loading && ahead.more === undefined;
  const rows = useMemo(
    () => (done ? [...ahead.rows, ...past.rows] : ahead.rows),
    [done, ahead.rows, past.rows],
  );
  return {
    rows,
    total: sum(ahead.total, past.total),
    meta: ahead.meta,
    loading: ahead.loading,
    refreshing: ahead.refreshing || past.refreshing,
    error: ahead.error ?? past.error,
    stale: ahead.stale || past.stale,
    retry: () => {
      ahead.retry();
      past.retry();
    },
    more: ahead.more ?? (done ? past.more : undefined),
  };
}

const FIRST_PAGE = { kind: "offset", page: 1, perPage: 50 } as const;

function usePagesNear(resource: AdminResource, near: NearNow, on: boolean): Rows {
  const page = near.ahead.page.kind === "offset" ? near.ahead.page : FIRST_PAGE;
  const size = page.perPage;
  const offset = (page.page - 1) * size;
  const ahead = useQuery({ ...listQuery(resource, near.ahead), enabled: on });
  const before = ahead.data?.total;
  const skip = before === undefined ? 0 : Math.max(0, offset - before);
  const first = Math.floor(skip / size) + 1;
  const pastPage = (index: number): Query => ({
    ...near.past,
    page: { kind: "offset", page: first + index, perPage: size },
  });
  const past = useQuery({
    ...listQuery(resource, pastPage(0)),
    enabled: on && before !== undefined,
  });
  const next = useQuery({
    ...listQuery(resource, pastPage(1)),
    enabled: on && before !== undefined && skip % size !== 0,
  });
  const rows = useMemo(() => {
    const own = ahead.data?.items ?? NO_ROWS;
    if (before === undefined || offset + size <= before) return own;
    const start = skip - (first - 1) * size;
    const later = [...(past.data?.items ?? NO_ROWS), ...(next.data?.items ?? NO_ROWS)];
    return [...own, ...later.slice(start, start + size - own.length)];
  }, [ahead.data, past.data, next.data, before, offset, size, skip, first]);
  const lists = [ahead, past, next];
  return {
    rows,
    total: sum(before, past.data?.total),
    meta: ahead.data?.meta,
    loading: ahead.isLoading || past.isLoading,
    refreshing: lists.some((list) => list.isPlaceholderData),
    error: ahead.data === undefined ? ahead.error : past.data === undefined ? past.error : null,
    stale: lists.some((list) => list.isRefetchError),
    retry: () => lists.forEach((list) => void list.refetch()),
  };
}

function useServerRows(resource: AdminResource, query: Query, on: boolean): Rows {
  const { total, cursor } = resource.capabilities();
  const offset = useOffsetRows(resource, query, on && total && !cursor);
  const cursorList = useMoreRows(
    useInfiniteQuery({ ...infiniteListQuery(resource, query), enabled: on && cursor }),
    on && cursor,
  );
  const paged = !total && !cursor;
  const pagedList = useMoreRows(
    useInfiniteQuery({ ...pagedListQuery(resource, query), enabled: on && paged }),
    on && paged,
  );
  if (cursor) return cursorList;
  return paged ? pagedList : offset;
}
