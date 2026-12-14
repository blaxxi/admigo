import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { get } from "es-toolkit/compat";
import { useMemo, useState } from "react";
import { useAdmin } from "./admin-context";
import { keys } from "./keys";

export interface EndpointInput {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly body?: unknown;
}

export interface EndpointPaging {
  readonly param?: string;
  readonly perPage?: number;
  readonly perPageParam?: string;
  readonly lastPage?: string;
  readonly total?: string;
}

export interface EndpointPage {
  readonly page: number;
  readonly pageCount?: number;
  readonly total?: number;
  readonly pageSize?: number;
  readonly onPageChange: (page: number) => void;
}

export interface EndpointOptions<T> extends EndpointInput {
  readonly enabled?: boolean;
  readonly paged?: EndpointPaging;
  readonly initial?: unknown;
  readonly refetchInterval?: number | false | ((data: NoInfer<T> | undefined) => number | false);
  readonly select?: (raw: unknown) => T;
}

export interface EndpointState<T> {
  readonly data: T | undefined;
  readonly status: "loading" | "error" | "ready";
  readonly error: Error | undefined;
  readonly stale: boolean;
  readonly fetching: boolean;
  readonly updatedAt: number | undefined;
  readonly refetch: () => void;
  readonly paging?: EndpointPage;
}

function inputOf({ path, query, body }: EndpointInput): EndpointInput {
  return {
    ...(path === undefined ? {} : { path }),
    ...(query === undefined ? {} : { query }),
    ...(body === undefined ? {} : { body }),
  };
}

function identity(raw: unknown): unknown {
  return raw;
}

const FIRST_PAGE = 1;

function countAt(raw: unknown, path: string | undefined): number | undefined {
  if (path === undefined || raw === undefined) return undefined;
  const value: unknown = get(raw, path);
  const amount = typeof value === "string" ? Number(value) : value;
  return typeof amount === "number" && Number.isFinite(amount) ? amount : undefined;
}

export function pageQuery(paged: EndpointPaging, page: number): Readonly<Record<string, number>> {
  return {
    [paged.param ?? "page"]: page,
    ...(paged.perPage === undefined ? {} : { [paged.perPageParam ?? "per_page"]: paged.perPage }),
  };
}

export function nextPage(
  paged: EndpointPaging,
  page: number,
  raw: unknown,
  rows: { readonly page: number; readonly loaded: number },
): number | undefined {
  const last = countAt(raw, paged.lastPage);
  if (last !== undefined) return page < last ? page + 1 : undefined;
  const total = countAt(raw, paged.total);
  if (total !== undefined) return rows.loaded < total ? page + 1 : undefined;
  return paged.perPage !== undefined && rows.page >= paged.perPage ? page + 1 : undefined;
}

function usePage(paged: EndpointPaging | undefined, input: EndpointInput) {
  const scope = paged === undefined ? "" : JSON.stringify(input);
  const [state, setState] = useState({ scope, page: FIRST_PAGE });
  const page = state.scope === scope ? state.page : FIRST_PAGE;
  const paging: EndpointInput =
    paged === undefined
      ? input
      : { ...input, query: { ...input.query, ...pageQuery(paged, page) } };
  return { page, input: paging, turn: (next: number) => setState({ scope, page: next }) };
}

export function useEndpoint<T>(
  operationId: string,
  options: EndpointOptions<T> & { readonly select: (raw: unknown) => T },
): EndpointState<T>;
export function useEndpoint(
  operationId: string,
  options?: Omit<EndpointOptions<unknown>, "select">,
): EndpointState<unknown>;
export function useEndpoint(
  operationId: string,
  options: EndpointOptions<unknown> = {},
): EndpointState<unknown> {
  const admin = useAdmin();
  const paged = usePage(options.paged, inputOf(options));
  const { input } = paged;
  const select = options.select ?? identity;
  const interval = options.refetchInterval;
  const query = useQuery({
    queryKey: keys.endpoint(operationId, input),
    queryFn: ({ signal }) => admin.invoke(operationId, input, { signal }),
    enabled: options.enabled ?? true,
    placeholderData: keepPreviousData,
    ...(options.initial === undefined
      ? {}
      : { initialData: options.initial, initialDataUpdatedAt: () => Date.now() }),
    refetchInterval:
      typeof interval === "function"
        ? (current) => {
            const raw = current.state.data;
            return interval(raw === undefined ? undefined : select(raw));
          }
        : interval,
  });
  const fresh = query.isPlaceholderData ? undefined : query.data;
  const [kept, setKept] = useState<{ readonly raw: unknown } | undefined>(undefined);
  if (fresh !== undefined && kept?.raw !== fresh) setKept({ raw: fresh });
  const raw = query.data ?? kept?.raw;
  const data = useMemo(() => (raw === undefined ? undefined : select(raw)), [raw, select]);
  return {
    data,
    status: query.isError ? "error" : raw === undefined ? "loading" : "ready",
    error: query.error ?? undefined,
    stale: query.isPlaceholderData || (query.data === undefined && kept !== undefined),
    fetching: query.isFetching,
    updatedAt: query.dataUpdatedAt === 0 ? undefined : query.dataUpdatedAt,
    refetch: () => void query.refetch(),
    ...(options.paged === undefined
      ? {}
      : { paging: pageOf(options.paged, paged.page, raw, paged.turn) }),
  };
}

function pageOf(
  paged: EndpointPaging,
  page: number,
  raw: unknown,
  turn: (page: number) => void,
): EndpointPage {
  const pageCount = countAt(raw, paged.lastPage);
  const total = countAt(raw, paged.total);
  return {
    page,
    onPageChange: turn,
    ...(pageCount === undefined ? {} : { pageCount }),
    ...(total === undefined ? {} : { total }),
    ...(paged.perPage === undefined ? {} : { pageSize: paged.perPage }),
  };
}
