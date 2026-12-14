import type { AdminResource, FieldDef, Query, ResourceDef } from "@admigo/core";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import {
  coverFields,
  dataShape,
  defaultQuery,
  galleryImages,
  imageSource,
  isGallery,
  pagedListQuery,
  rowKey,
} from "@/entities/resource";
import type { DataShape } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";

export type Row = Readonly<Record<string, unknown>>;

export interface ResourceViewProps {
  readonly resource: string;
  readonly query?: Query;
  readonly activeId?: string;
  readonly onOpen?: (id: string) => void;
  readonly className?: string;
  readonly empty?: ReactNode;
}

export interface ViewRows {
  readonly rows: readonly Row[];
  readonly total: number | undefined;
  readonly loading: boolean;
  readonly stale: boolean;
  readonly error: unknown;
  readonly more: boolean;
  readonly fetchingMore: boolean;
  readonly loadMore: () => void;
  readonly retry: () => void;
}

export interface ViewContext {
  readonly resource: AdminResource;
  readonly def: ResourceDef;
  readonly shape: DataShape;
  readonly query: Query;
  readonly find: (name: string) => AdminResource | undefined;
  readonly open: (id: string) => void;
  readonly idOf: (row: Row) => string;
  readonly className: string | undefined;
  readonly empty: ReactNode;
}

export function useFindResource(): (name: string) => AdminResource | undefined {
  const admin = useAdmin();
  return useCallback((name: string) => admin.findResource(name), [admin]);
}

export function useViewContext(props: ResourceViewProps): ViewContext | undefined {
  const find = useFindResource();
  const navigate = useNavigate();
  const resource = find(props.resource);
  const def = resource?.def;
  const shape = useMemo(
    () => (def === undefined ? undefined : dataShape(def, (name) => find(name)?.def)),
    [def, find],
  );
  const { onOpen } = props;
  const latestOpen = useRef(onOpen);
  useLayoutEffect(() => {
    latestOpen.current = onOpen;
  });
  const open = useCallback(
    (id: string) => {
      const handler = latestOpen.current;
      if (handler !== undefined) handler(id);
      else if (def !== undefined && def.operations.get) {
        void navigate({ to: ROUTE_PATHS.record, params: { resource: def.name, id } });
      }
    },
    [def, navigate],
  );
  const { query, className, empty } = props;
  return useMemo(
    () =>
      resource === undefined || def === undefined || shape === undefined
        ? undefined
        : {
            resource,
            def,
            shape,
            query: query ?? defaultQuery(def),
            find,
            open,
            idOf: (row: Row) => rowKey(def, row),
            className,
            empty,
          },
    [resource, def, shape, query, find, open, className, empty],
  );
}

export function useViewRows(
  resource: AdminResource,
  query: Query,
  upTo = 0,
  enabled = true,
  whole = false,
): ViewRows {
  const result = useInfiniteQuery({ ...pagedListQuery(resource, query), enabled });
  const pages = result.data?.pages ?? [];
  const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
  const total = pages[0]?.total;
  const fits = !whole || total === undefined || total <= upTo;
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = result;
  const auto = hasNextPage && !isFetching && !isFetchNextPageError && loaded < upTo && fits;
  useEffect(() => {
    if (auto) void fetchNextPage();
  }, [auto, loaded, fetchNextPage]);
  return {
    rows: pages.flatMap((page) => page.items),
    total,
    loading: result.data === undefined && result.isFetching,
    stale: result.isPlaceholderData,
    error: result.data === undefined ? result.error : null,
    more: result.hasNextPage,
    fetchingMore: result.isFetchingNextPage,
    loadMore: () => {
      if (result.hasNextPage && !result.isFetchingNextPage) void result.fetchNextPage();
    },
    retry: () => void result.refetch(),
  };
}

export function coverUrl(
  field: FieldDef | undefined,
  row: Row,
  fields: readonly FieldDef[] = [],
): string | undefined {
  if (field === undefined) return undefined;
  const tried = [field, ...coverFields(fields), ...fields.filter(isGallery)];
  for (const candidate of tried) {
    const value = row[candidate.name];
    const url =
      candidate.type === "list" ? galleryImages(candidate, value)[0]?.url : imageSource(value);
    if (url !== undefined) return url;
  }
  return undefined;
}

export type { RecordSlot } from "@/shared/config";

export function pickFields(
  def: ResourceDef,
  names: readonly string[] | undefined,
  fallback: readonly FieldDef[],
): readonly FieldDef[] {
  if (names === undefined) return fallback;
  return names.flatMap((name) => def.fields.filter((field) => field.name === name));
}
