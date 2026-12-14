import { AdminError } from "@admigo/core";
import type { Admin, AdminResource, ListResult, Query, ResourceDef } from "@admigo/core";
import { useDebouncedCallback } from "@tanstack/react-pacer";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  buildTree,
  defaultQuery,
  descendantIds,
  findNode,
  isHierarchical,
  linkedTarget,
  listQuery,
  optionsQuery,
  recordId,
  recordQuery,
  relatedQuery,
  upcoming,
  useTemplate,
} from "@/entities/resource";
import { usePageFilters } from "@/features/filter-list";
import { useTenancy } from "@/entities/tenant";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useMinute } from "@/shared/lib";
import type { Row } from "./columns";
import { usePageAt } from "./use-page-at";
import { useParentRows } from "./use-parent-rows";

export type RelationDef = NonNullable<ResourceDef["relations"]>[number];
export type Filter = Query["filters"][number];
type Sort = Query["sort"][number];

export const FIRST_PAGE = 1;
export const NO_FILTERS: readonly Filter[] = [];
const NO_ROWS: readonly Row[] = [];
const NO_CURSORS: readonly string[] = [];
const SHOW_ALL_MOST = 100;
const SHORT_REST = 2;
const HOUR_MS = 3_600_000;
const SEARCH_WAIT_MS = 250;
const QUIET_FAILURES: ReadonlySet<string> = new Set(["unsupported", "forbidden", "notFound"]);

export function quiet(error: Error): boolean {
  return error instanceof AdminError && QUIET_FAILURES.has(error.kind);
}

function pageAt(
  cursor: boolean,
  perPage: number,
  page: number,
  after: string | undefined,
): Query["page"] {
  if (!cursor) return { kind: "offset", page, perPage };
  return after === undefined
    ? { kind: "cursor", first: perPage }
    : { kind: "cursor", first: perPage, after };
}

function applies(def: ResourceDef, filter: Filter): boolean {
  const field = def.fields.find((candidate) => candidate.name === filter.field);
  return (
    field !== undefined && (field.filterOps === undefined || field.filterOps.includes(filter.op))
  );
}

function membershipFilter(
  admin: Admin,
  parent: AdminResource,
  parentId: string,
  child: AdminResource,
): Filter | undefined {
  const supported = child.capabilities().filterOps;
  if (!supported.includes("hasAny")) return undefined;
  const field = child.def.fields.find(
    (candidate) =>
      candidate.type === "list" &&
      (candidate.filterOps === undefined || candidate.filterOps.includes("hasAny")) &&
      linkedTarget(admin, child.def, candidate)?.def.name === parent.def.name,
  );
  return field === undefined ? undefined : { field: field.name, op: "hasAny", value: [parentId] };
}

function keyedOnly(child: ResourceDef, relation: RelationDef): boolean {
  const link = child.parent;
  const field = child.fields.find((candidate) => candidate.name === relation.foreignKey);
  return (
    link?.key !== undefined &&
    link.field === relation.foreignKey &&
    field?.filterOps?.includes("eq") !== true &&
    field?.filterParams?.eq === undefined
  );
}

function linkFilter(
  admin: Admin,
  parent: AdminResource,
  parentId: string,
  child: AdminResource,
  relation: RelationDef,
  scope: Filter,
): Filter | undefined {
  if (!child.def.operations.list || keyedOnly(child.def, relation)) return undefined;
  if (relation.kind === "manyToMany") return membershipFilter(admin, parent, parentId, child);
  return applies(child.def, scope) ? scope : undefined;
}

function useScope(
  parent: AdminResource,
  parentId: string,
  child: AdminResource,
  relation: RelationDef,
): Filter {
  const field = child.def.fields.find((candidate) => candidate.name === relation.foreignKey);
  const nests =
    isHierarchical(parent.def) &&
    child.def.name !== parent.def.name &&
    field?.filterOps?.includes("in") === true;
  const all = useQuery({ ...optionsQuery(parent), enabled: nests });
  return useMemo(() => {
    const node =
      nests && all.data !== undefined
        ? findNode(buildTree(parent.def, all.data.items), parentId)
        : undefined;
    const ids = node === undefined ? [] : descendantIds(node);
    return ids.length > 1
      ? { field: relation.foreignKey, op: "in", value: ids }
      : { field: relation.foreignKey, op: "eq", value: parentId };
  }, [nests, all.data, parent.def, parentId, relation.foreignKey]);
}

export interface RelatedListInput {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly parentRecordId: string;
  readonly relation: RelationDef;
  readonly child: AdminResource;
  readonly initial: number;
  readonly more: unknown;
  readonly searchable: boolean;
}

export interface RelatedPaging {
  readonly limit: number;
  readonly showAll: (limit: number) => void;
  readonly cursor: boolean;
  readonly paged: boolean;
  readonly perPage: number;
  readonly offsetAt: number;
  readonly trail: readonly string[];
  readonly setTrail: Dispatch<SetStateAction<readonly string[]>>;
  readonly at: number;
  readonly setAt: (page: number) => void;
}

function useRelatedPaging({ child, relation, initial, more }: RelatedListInput): RelatedPaging {
  const [limit, showAll] = useState(more === undefined ? (relation.pageSize ?? initial) : initial);
  const cursor = child.capabilities().cursor;
  const paged = (relation.pageSize !== undefined || cursor) && more === undefined;
  const [offsetAt, setOffsetAt] = usePageAt(cursor ? undefined : relation.url?.page);
  const [trail, setTrail] = useState<readonly string[]>(NO_CURSORS);
  return {
    limit,
    showAll,
    cursor,
    paged,
    perPage: paged ? limit : limit + SHORT_REST,
    offsetAt,
    trail,
    setTrail,
    at: cursor ? trail.length + FIRST_PAGE : offsetAt,
    setAt: (page) => {
      setOffsetAt(page);
      if (page === FIRST_PAGE) setTrail(NO_CURSORS);
    },
  };
}

export interface RelatedSearch {
  readonly filters: readonly Filter[];
  readonly setFilters: (filters: readonly Filter[]) => void;
  readonly searching: boolean;
  readonly term: string;
  readonly type: (term: string) => void;
  readonly search: string;
}

function useRelatedSearch(
  { child, relation, searchable }: RelatedListInput,
  setAt: (page: number) => void,
): RelatedSearch {
  const { def } = child;
  const linked = usePageFilters(def, relation.filters === true);
  const [chosenFilters, setFilters] = useState<readonly Filter[]>(linked);
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const typed = useDebouncedCallback(
    (next: string) => {
      setSearch(next.trim());
      setAt(FIRST_PAGE);
    },
    { wait: SEARCH_WAIT_MS },
  );
  return {
    filters: relation.filters === true ? chosenFilters : NO_FILTERS,
    setFilters,
    searching: searchable,
    term,
    type: (next) => {
      setTerm(next);
      typed(next);
    },
    search,
  };
}

interface RelatedSource {
  readonly list: UseQueryResult<ListResult<Row>>;
  readonly soon: UseQueryResult<ListResult<Row>>;
  readonly tenant: boolean;
}

function useRelatedSource(
  { parent, parentId, child, relation }: RelatedListInput,
  scope: Filter,
  query: Query,
  ahead: Query | undefined,
  filters: readonly Filter[],
): RelatedSource {
  const tenancy = useTenancy();
  const tenant = tenancy?.resource.def.name === parent.def.name && tenancy.currentId === parentId;
  const declared =
    !tenant && (parent.def.relations ?? []).some((item) => item.name === relation.name);
  const throughParent = declared && scope.op !== "in";
  const scoped = useQuery({
    ...listQuery(child, { ...query, filters: tenant ? query.filters : [scope, ...query.filters] }),
    enabled: !declared || scope.op === "in",
  });
  const direct = useQuery({
    ...relatedQuery(parent, parentId, relation.name, query),
    enabled: throughParent,
  });
  const soonDirect = useQuery({
    ...relatedQuery(parent, parentId, relation.name, ahead ?? query),
    enabled: ahead !== undefined && throughParent,
  });
  const soonScoped = useQuery({
    ...listQuery(child, {
      ...(ahead ?? query),
      filters: [...(ahead?.filters ?? []), ...filters, ...(tenant ? [] : [scope])],
    }),
    enabled: ahead !== undefined && !throughParent,
  });
  return {
    list: throughParent ? direct : scoped,
    soon: throughParent ? soonDirect : soonScoped,
    tenant,
  };
}

function useAhead(def: ResourceDef, chosen: unknown, at: number, query: Query): Query | undefined {
  const minute = useMinute();
  const hour = Math.floor(minute / HOUR_MS) * HOUR_MS;
  return useMemo(() => {
    if (chosen !== undefined || at !== FIRST_PAGE) return undefined;
    const schedule = upcoming(def, new Date(hour).toISOString());
    return schedule === undefined
      ? undefined
      : { ...query, filters: [schedule.filter, ...query.filters], sort: [schedule.sort] };
  }, [chosen, at, def, hour, query]);
}

function useHolder(
  parent: AdminResource,
  parentRecordId: string,
  relation: RelationDef,
): { readonly record: Row | undefined; readonly summary: string | undefined } {
  const holderQuery = useQuery({
    ...recordQuery(parent, parentRecordId),
    enabled: parent.def.operations.get,
  });
  const record: Row | undefined =
    typeof holderQuery.data === "object" && holderQuery.data !== null
      ? { ...holderQuery.data }
      : undefined;
  const word = useTemplate();
  const summary =
    relation.summary === undefined || record === undefined
      ? undefined
      : word(relation.summary, record, { def: parent.def, partial: true });
  return { record, summary };
}

export interface RelatedList {
  readonly sort: readonly Sort[];
  readonly setSort: (sort: readonly Sort[]) => void;
  readonly paging: RelatedPaging;
  readonly find: RelatedSearch;
  readonly scope: Filter;
  readonly tenant: boolean;
  readonly list: UseQueryResult<ListResult<Row>>;
  readonly rows: readonly Row[];
  readonly holder: Row | undefined;
  readonly summary: string | undefined;
  readonly link: Filter | undefined;
  readonly following: string | undefined;
  readonly turning: boolean;
  readonly pages: number | undefined;
  readonly appending: boolean;
  readonly loadMore: () => void;
}

export function useRelatedList(input: RelatedListInput): RelatedList {
  const { parent, parentId, parentRecordId, relation, child, more } = input;
  const admin = useAdmin();
  const settings = useSettings();
  const { def } = child;
  const [chosen, setSort] = useState<readonly Sort[] | undefined>(undefined);
  const sort = chosen ?? defaultQuery(def).sort;
  const paging = useRelatedPaging(input);
  const { limit, cursor, paged, perPage, offsetAt, trail, setTrail } = paging;
  const find = useRelatedSearch(input, paging.setAt);
  const { filters, searching, search } = find;
  const query: Query = useMemo(
    () => ({
      filters: [...filters],
      sort,
      page: pageAt(cursor, perPage, offsetAt, trail.at(-1)),
      ...(searching && search !== "" ? { search } : {}),
    }),
    [filters, sort, perPage, cursor, offsetAt, trail, searching, search],
  );
  const ahead = useAhead(def, chosen, paging.at, query);
  const scope = useScope(parent, parentId, child, relation);
  const { list, soon, tenant } = useRelatedSource(input, scope, query, ahead, filters);
  const holder = useHolder(parent, parentRecordId, relation);
  const nearby = ahead === undefined ? undefined : soon.data?.items;
  const all = useParentRows(def, parent, parentRecordId, list.data?.items ?? NO_ROWS);
  const link = linkFilter(admin, parent, parentId, child, relation, scope);
  const following = list.data?.nextCursor;
  const turning = cursor && paged && (trail.length > 0 || following !== undefined);
  const pages =
    (paged && (list.data?.total ?? 0) > perPage) ||
    (link === undefined && more === undefined && (list.data?.total ?? 0) > SHOW_ALL_MOST)
      ? Math.ceil((list.data?.total ?? 0) / perPage)
      : undefined;
  const whole =
    turning ||
    pages !== undefined ||
    (more === undefined && (list.data?.total ?? all.length) <= limit + SHORT_REST);
  const fetched = useMemo(() => {
    if (nearby === undefined || nearby.length === 0) return all;
    if (!whole) return nearby;
    const early = new Set(nearby.map((row) => String(recordId(def, row))));
    return [...nearby, ...all.filter((row) => !early.has(String(recordId(def, row))))];
  }, [nearby, whole, all, def]);
  const pageRows = useMemo(
    () => (whole ? fetched : fetched.slice(0, limit)),
    [whole, fetched, limit],
  );
  const appending = cursor && paged && settings.lists?.[def.name]?.paging === "more";
  const appendScope = JSON.stringify([filters, sort, search]);
  const [appended, setAppended] = useState<{
    readonly scope: string;
    readonly rows: readonly Row[];
  }>({ scope: appendScope, rows: NO_ROWS });
  if (appending && appended.scope !== appendScope) {
    setAppended({ scope: appendScope, rows: NO_ROWS });
    setTrail(NO_CURSORS);
  }
  const earlier = appending && appended.scope === appendScope ? appended.rows : NO_ROWS;
  const rows = useMemo(
    () => (appending ? [...earlier, ...(list.isPlaceholderData ? NO_ROWS : pageRows)] : pageRows),
    [appending, earlier, list.isPlaceholderData, pageRows],
  );
  return {
    sort,
    setSort,
    paging,
    find,
    scope,
    tenant,
    list,
    rows,
    holder: holder.record,
    summary: holder.summary,
    link,
    following,
    turning,
    pages,
    appending,
    loadMore: () => {
      if (following === undefined) return;
      setAppended({ scope: appendScope, rows });
      setTrail((current) => [...current, following]);
    },
  };
}
