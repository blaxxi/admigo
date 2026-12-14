import type {
  AdminResource,
  AggregateRequest,
  FieldDef,
  ListResult,
  Query,
  ResourceDef,
} from "@admigo/core";
import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { keys } from "@/shared/api";
import { pageFilter } from "./defaults";
import { titleField } from "./presentation";
import { zonedAggregate } from "./zoned-buckets";

const WINDOW_OPS = ["gte", "lt"] as const;

export function pageSize(def: ResourceDef, wanted: number): number {
  const most = def.listing?.maxPageSize;
  return most === undefined ? wanted : Math.min(wanted, most);
}

function withinPage(def: ResourceDef, page: Query["page"]): Query["page"] {
  return page.kind === "offset"
    ? { ...page, perPage: pageSize(def, page.perPage) }
    : { ...page, first: pageSize(def, page.first) };
}

function sent<T extends object>(resource: AdminResource<T>, query: Query): Query {
  const filtered = pageFilter(resource.def, query).query;
  return { ...filtered, page: withinPage(resource.def, filtered.page) };
}

export function listQuery<T extends object>(resource: AdminResource<T>, wanted: Query) {
  const query = sent(resource, wanted);
  return queryOptions({
    queryKey: keys.list(resource.def.name, query),
    queryFn: ({ signal }): Promise<ListResult<T>> => resource.list(query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export const OPTION_LIMIT = 500;
const OPTION_PAGE = { kind: "offset", page: 1, perPage: OPTION_LIMIT } as const;
const CURSOR_PAGE = 100;

async function cursorOptions<T extends object>(
  resource: AdminResource<T>,
  query: Query,
  signal: AbortSignal,
): Promise<ListResult<T>> {
  const first = pageSize(resource.def, CURSOR_PAGE);
  const items: T[] = [];
  let after: string | undefined;
  let last: ListResult<T> | undefined;
  do {
    const page: Query["page"] =
      after === undefined ? { kind: "cursor", first } : { kind: "cursor", first, after };
    last = await resource.list({ ...query, page }, { signal });
    items.push(...last.items);
    const next = last.pagination?.next;
    after = next?.kind === "cursor" ? next.after : last.nextCursor;
  } while (after !== undefined && items.length < OPTION_LIMIT);
  return { ...last, items };
}

async function offsetOptions<T extends object>(
  resource: AdminResource<T>,
  query: Query,
  signal: AbortSignal,
): Promise<ListResult<T>> {
  const perPage = pageSize(resource.def, OPTION_LIMIT);
  const items: T[] = [];
  let last: ListResult<T>;
  let page = 1;
  do {
    last = await resource.list({ ...query, page: { kind: "offset", page, perPage } }, { signal });
    items.push(...last.items);
    page += 1;
  } while (
    last.items.length === perPage &&
    items.length < OPTION_LIMIT &&
    (last.total === undefined || items.length < last.total)
  );
  return { ...last, items };
}

function filtersBy(def: ResourceDef, field: string): boolean {
  return def.fields.some(
    (candidate) =>
      candidate.name === field &&
      (candidate.filterOps?.includes("eq") === true || candidate.filterParams?.eq !== undefined),
  );
}

const SCAN_STALE_MS = 60_000;

export async function listedRecord<T extends object>(
  client: QueryClient,
  resource: AdminResource<T>,
  field: string,
  value: string | number,
  signal: AbortSignal,
): Promise<T | undefined> {
  const listed = filtersBy(resource.def, field)
    ? await (resource.capabilities().cursor ? cursorOptions : offsetOptions)(
        resource,
        sent(resource, { filters: [{ field, op: "eq", value }], sort: [], page: OPTION_PAGE }),
        signal,
      )
    : await client.fetchQuery({ ...optionsQuery(resource), staleTime: SCAN_STALE_MS });
  return listed.items.find((row) => String(Reflect.get(row, field)) === String(value));
}

export function optionsQuery<T extends object>(
  resource: AdminResource<T>,
  fixed: Query["filters"] = [],
) {
  const query: Query = { filters: fixed, sort: [], page: OPTION_PAGE };
  const sentQuery = sent(resource, query);
  const read = resource.capabilities().cursor ? cursorOptions : offsetOptions;
  return queryOptions({
    queryKey: keys.list(resource.def.name, { ...sentQuery, page: OPTION_PAGE }),
    queryFn: ({ signal }): Promise<ListResult<T>> => read(resource, sentQuery, signal),
    placeholderData: keepPreviousData,
  });
}

const COUNT_STALE_MS = 60_000;

export function boundable(resource: AdminResource, time: FieldDef): boolean {
  const supported = time.filterOps ?? resource.capabilities().filterOps;
  return WINDOW_OPS.every((op) => supported?.includes(op) ?? true);
}

export function aggregateQuery<T extends object>(
  resource: AdminResource<T>,
  request: AggregateRequest,
  timeZone?: string,
) {
  return queryOptions({
    queryKey: [...keys.aggregate(resource.def.name, request), timeZone ?? null],
    queryFn: ({ signal }) =>
      timeZone === undefined
        ? resource.aggregate(request, { signal })
        : zonedAggregate(resource, request, timeZone, signal),
    staleTime: COUNT_STALE_MS,
  });
}

const COUNT_PAGE = { kind: "offset", page: 1, perPage: 1 } as const;

export function countQuery<T extends object>(resource: AdminResource<T>, query: Query) {
  const counted: Query = { ...sent(resource, query), sort: [], page: COUNT_PAGE };
  return queryOptions({
    queryKey: keys.list(resource.def.name, counted),
    queryFn: ({ signal }): Promise<ListResult<T>> => resource.list(counted, { signal }),
    select: (result): number | undefined => result.total,
    notifyOnChangeProps: ["data", "error"],
    staleTime: COUNT_STALE_MS,
    enabled: resource.capabilities().total,
  });
}

function cursorPage(query: Query, after: string | undefined): Query["page"] {
  const first = query.page.kind === "cursor" ? query.page.first : query.page.perPage;
  return after === undefined ? { kind: "cursor", first } : { kind: "cursor", first, after };
}

export function pagedListQuery<T extends object>(resource: AdminResource<T>, wanted: Query) {
  if (resource.capabilities().cursor) return infiniteListQuery(resource, wanted);
  const query = sent(resource, wanted);
  const perPage = query.page.kind === "offset" ? query.page.perPage : query.page.first;
  return infiniteQueryOptions({
    queryKey: keys.infiniteList(resource.def.name, query),
    queryFn: ({ pageParam, signal }): Promise<ListResult<T>> =>
      resource.list({ ...query, page: pageParam }, { signal }),
    initialPageParam: { kind: "offset", page: 1, perPage } as Query["page"],
    getNextPageParam: (last, _pages, page): Query["page"] | undefined => {
      if (last.pagination !== undefined) return last.pagination.next;
      if (page.kind !== "offset" || last.items.length < page.perPage) return undefined;
      return { ...page, page: page.page + 1 };
    },
    placeholderData: keepPreviousData,
  });
}

export function infiniteListQuery<T extends object>(resource: AdminResource<T>, wanted: Query) {
  const query = sent(resource, wanted);
  return infiniteQueryOptions({
    queryKey: keys.infiniteList(resource.def.name, query),
    queryFn: ({ pageParam, signal }): Promise<ListResult<T>> =>
      resource.list({ ...query, page: pageParam }, { signal }),
    initialPageParam: cursorPage(
      query,
      query.page.kind === "cursor" ? query.page.after : undefined,
    ),
    getNextPageParam: (last): Query["page"] | undefined => {
      if (last.pagination !== undefined) return last.pagination.next;
      return last.nextCursor === undefined ? undefined : cursorPage(query, last.nextCursor);
    },
    placeholderData: keepPreviousData,
  });
}

const PICKER_PAGE = 50;
const TITLE_SEARCH_OPS = ["contains", "startsWith", "eq"] as const;

export interface PickerSearch {
  readonly query: Query;
  readonly server: boolean;
}

function titleSearch<T extends object>(
  resource: AdminResource<T>,
  term: string,
): Query["filters"] | undefined {
  const field = titleField(resource.def);
  const ops = field?.filterOps ?? [];
  const op = TITLE_SEARCH_OPS.find((candidate) => ops.includes(candidate));
  if (field === undefined || op === undefined) return undefined;
  return [{ field: field.name, op, value: term }];
}

export function pickerSearch<T extends object>(
  resource: AdminResource<T>,
  typed: string,
  fixed: Query["filters"] = [],
): PickerSearch {
  const term = typed.trim();
  const page: Query["page"] = resource.capabilities().cursor
    ? { kind: "cursor", first: PICKER_PAGE }
    : { kind: "offset", page: 1, perPage: PICKER_PAGE };
  const title = titleField(resource.def);
  const sort: Query["sort"] =
    title?.sortable === true && title.type !== "translatable"
      ? [{ field: title.name, dir: "asc" }]
      : [];
  const base: Query = { filters: fixed, sort, page };
  if (term === "") return { query: base, server: true };
  if (resource.capabilities().search) return { query: { ...base, search: term }, server: true };
  const filters = titleSearch(resource, term);
  return filters === undefined
    ? { query: base, server: false }
    : { query: { ...base, filters: [...fixed, ...filters] }, server: true };
}

export function pickerQuery<T extends object>(
  resource: AdminResource<T>,
  typed: string,
  fixed: Query["filters"] = [],
) {
  return pagedListQuery(resource, pickerSearch(resource, typed, fixed).query);
}
