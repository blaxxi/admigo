import { isEmptyValue } from "@admigo/core/primitives";
import { createQuery } from "@admigo/core";
import type { Admin, FieldDef } from "@admigo/core";
import { useDebouncedValue } from "@tanstack/react-pacer";
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { get } from "es-toolkit/compat";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { pageSize } from "./queries";
import { nextPage, pageQuery, useAdmin } from "@/shared/api";
import { PICKED, rulePaths, SUBJECT } from "./form-rules";
import { useListMeta } from "./list-meta";
import type { Rule } from "./form-rules";
import { ruleOptions, rowsAt, sourceOptions } from "./option-source";
import type { SourceOption } from "./option-source";

type Row = Readonly<Record<string, unknown>>;
type Source = NonNullable<FieldDef["options"]>;

const OPTION_PAGE_SIZE = 100;
const NONE: readonly SourceOption[] = [];

type Remote = Extract<Source, { kind: "resource" | "operation" }>;
type Operation = Extract<Source, { kind: "operation" }>;
type InvokeInput = NonNullable<Parameters<Admin["invoke"]>[1]>;

const SEARCH_WAIT_MS = 250;
const FIRST_PAGE = 1;

function isPaged(source: Source | undefined): source is Operation {
  return (
    source?.kind === "operation" && (source.paged !== undefined || source.searchParam !== undefined)
  );
}

export function isPagedSource(field: FieldDef): boolean {
  return isPaged(field.options);
}

function isRemote(source: Source | undefined): source is Remote {
  return source !== undefined && (source.kind === "resource" || source.kind === "operation");
}

type Dependency = { readonly field: string; readonly optional?: boolean } & (
  | { readonly param: string; readonly filterField?: never }
  | { readonly filterField: string; readonly param?: never }
);

function dependencies(source: Source | undefined): readonly Dependency[] {
  const none: readonly Dependency[] = [];
  return isRemote(source) && source.dependsOn !== undefined ? none.concat(source.dependsOn) : none;
}

function dependency(field: FieldDef, values: Row | undefined): readonly unknown[] {
  return dependencies(field.options).map(({ field: named }) =>
    Object.hasOwn(values ?? {}, named) ? values?.[named] : get(values, named),
  );
}

export function waitsFor(source: Source | undefined, depends: readonly unknown[]): boolean {
  const wanted = dependencies(source);
  return (
    isRemote(source) &&
    depends.some((value, index) => wanted[index]?.optional !== true && isEmptyValue(value))
  );
}

export function recordOptions(field: FieldDef, values: Row | undefined): readonly SourceOption[] {
  const source = field.options;
  if (source?.kind !== "record") return NONE;
  const base: unknown =
    source.from === undefined ? values?.[SUBJECT] : get(values?.[PICKED], source.from);
  return sourceOptions(source, rowsAt(base, source.path), "id", field.picker, itemFields(field));
}

function metaOptions(
  field: FieldDef,
  meta: Readonly<Record<string, unknown>> | undefined,
): readonly SourceOption[] {
  const source = field.options;
  if (source?.kind !== "meta") return NONE;
  return sourceOptions(source, rowsAt(meta?.[source.path], undefined), "id", field.picker);
}

export function itemFields(field: FieldDef): readonly string[] | undefined {
  return field.type === "list" && field.items?.type === "object"
    ? (field.items.fields ?? []).map((entry) => entry.name)
    : undefined;
}

async function loadOptions(
  admin: Admin,
  source: Remote,
  field: FieldDef,
  depends: readonly unknown[],
  signal: AbortSignal,
): Promise<readonly SourceOption[]> {
  if (source.kind === "resource") {
    const target = admin.resource(source.resource);
    const filters = dependencies(source).flatMap(({ filterField }, index) =>
      filterField === undefined || isEmptyValue(depends[index])
        ? []
        : [{ field: filterField, op: "eq" as const, value: depends[index] }],
    );
    const perPage = pageSize(target.def, OPTION_PAGE_SIZE);
    const page = await target.list(
      createQuery({ filters, page: { kind: "offset", page: 1, perPage } }),
      { signal },
    );
    return sourceOptions(source, page.items, target.def.idField, field.picker, itemFields(field));
  }
  const body = await admin.invoke(source.operationId, operationInput(admin, source, depends), {
    signal,
  });
  return sourceOptions(source, rowsAt(body, source.path), "id", field.picker, itemFields(field));
}

function operationInput(admin: Admin, source: Operation, depends: readonly unknown[]): InvokeInput {
  const operation = admin.config.operations.find(
    (candidate) => candidate.id === source.operationId,
  );
  const path: Record<string, string | number> = {};
  const query: Record<string, string | number | boolean> = { ...source.query };
  dependencies(source).forEach(({ param }, index) => {
    const value = depends[index];
    if (param === undefined || isEmptyValue(value)) return;
    if (!(typeof value === "string" || typeof value === "number")) return;
    const inPath = operation?.params.some((entry) => entry.name === param && entry.in === "path");
    (inPath === true ? path : query)[param] = value;
  });
  return {
    ...(Object.keys(path).length === 0 ? {} : { path }),
    ...(Object.keys(query).length === 0 ? {} : { query }),
  };
}

interface OptionPage {
  readonly options: readonly SourceOption[];
  readonly next: number | undefined;
  readonly last?: number;
}

function lastPage(paged: NonNullable<Operation["paged"]>, body: unknown): number | undefined {
  const value: unknown = paged.lastPage === undefined ? undefined : get(body, paged.lastPage);
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
}

async function optionPage(
  admin: Admin,
  field: FieldDef,
  source: Operation,
  depends: readonly unknown[],
  term: string,
  at: number,
  signal: AbortSignal,
): Promise<OptionPage> {
  const paged = source.paged ?? {};
  const input = operationInput(admin, source, depends);
  const searched =
    source.searchParam === undefined || term === "" ? {} : { [source.searchParam]: term };
  const query = {
    ...input.query,
    ...(source.paged === undefined ? {} : pageQuery(paged, at)),
    ...searched,
  };
  const body = await admin.invoke(source.operationId, { ...input, query }, { signal });
  const rows = rowsAt(body, source.path);
  const last = lastPage(paged, body);
  return {
    ...(last === undefined ? {} : { last }),
    options: sourceOptions(source, rows, "id", field.picker, itemFields(field)),
    next:
      source.paged === undefined
        ? undefined
        : nextPage(paged, at, body, { page: rows.length, loaded: at * rows.length }),
  };
}

function turnsPages(source: Source | undefined): boolean {
  return isPaged(source) && source.paged?.mode === "pages";
}

function pagedOptionsQuery(
  admin: Admin,
  field: FieldDef,
  depends: readonly unknown[],
  term: string,
) {
  const source = isPaged(field.options) ? field.options : undefined;
  return infiniteQueryOptions({
    queryKey: ["admigo", "options", field.name, source, field.picker, depends, term],
    enabled: source !== undefined && !turnsPages(source) && !waitsFor(source, depends),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last: OptionPage) => last.next,
    queryFn: ({ pageParam, signal }): Promise<OptionPage> =>
      source === undefined
        ? Promise.resolve({ options: NONE, next: undefined })
        : optionPage(admin, field, source, depends, term, pageParam, signal),
  });
}

function turnedOptionsQuery(
  admin: Admin,
  field: FieldDef,
  depends: readonly unknown[],
  term: string,
  at: number,
) {
  const source = isPaged(field.options) ? field.options : undefined;
  return queryOptions({
    queryKey: ["admigo", "options", field.name, source, field.picker, depends, term, at],
    enabled: source !== undefined && turnsPages(source) && !waitsFor(source, depends),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }): Promise<OptionPage> =>
      source === undefined
        ? Promise.resolve({ options: NONE, next: undefined })
        : optionPage(admin, field, source, depends, term, at, signal),
  });
}

export function sourceOptionsQuery(admin: Admin, field: FieldDef, values: Row | undefined) {
  const source = field.options;
  const depends = dependency(field, values);
  const queryKey: readonly unknown[] = [
    "admigo",
    "options",
    field.name,
    source,
    field.picker,
    depends,
  ];
  return queryOptions({
    queryKey,
    enabled: isRemote(source) && !waitsFor(source, depends),
    queryFn: ({ signal }) =>
      !isRemote(source) || waitsFor(source, depends)
        ? NONE
        : loadOptions(admin, source, field, depends, signal),
  });
}

export interface OptionPager {
  readonly label?: string;
  readonly back: boolean;
  readonly next: boolean;
  readonly onTurn: (step: -1 | 1) => void;
  readonly previousLabel?: string;
  readonly nextLabel?: string;
}

export interface SourceOptions {
  readonly options: readonly SourceOption[];
  readonly loading: boolean;
  readonly more?: () => void;
  readonly pager?: OptionPager;
  readonly search?: { readonly term: string; readonly onTerm: (term: string) => void };
  readonly partial?: boolean;
}

export function useSourceOptions(field: FieldDef, values: Row | undefined): SourceOptions {
  const loaded = useLoadedOptions(field, values);
  const source = field.options;
  const reads = source !== undefined && formReads(source).length > 0;
  const options = useMemo(
    () => (reads && source !== undefined ? ruleOptions(source, loaded.options, values) : NONE),
    [reads, source, loaded.options, values],
  );
  return reads ? { ...loaded, options } : loaded;
}

function useLoadedOptions(field: FieldDef, values: Row | undefined): SourceOptions {
  const { t } = useTranslation();
  const admin = useAdmin();
  const meta = useListMeta();
  const source = field.options;
  const depends = dependency(field, values);
  const waiting = waitsFor(source, depends);
  const paged = isPaged(source);
  const [term, setTerm] = useState("");
  const [debounced] = useDebouncedValue(term.trim(), { wait: SEARCH_WAIT_MS });
  const scope = JSON.stringify([depends, debounced]);
  const [turned, setTurned] = useState({ scope, at: FIRST_PAGE });
  const at = turned.scope === scope ? turned.at : FIRST_PAGE;
  const remote = useQuery({
    ...sourceOptionsQuery(admin, field, values),
    enabled: !paged && isRemote(source) && !waiting,
  });
  const pages = useInfiniteQuery(pagedOptionsQuery(admin, field, depends, debounced));
  const single = useQuery(turnedOptionsQuery(admin, field, depends, debounced, at));
  if (source === undefined) return { options: NONE, loading: false };
  if (source.kind === "static") return { options: sourceOptions(source, []), loading: false };
  if (source.kind === "record") return { options: recordOptions(field, values), loading: false };
  if (source.kind === "meta") return { options: metaOptions(field, meta), loading: false };
  if (!paged) return { options: remote.data ?? NONE, loading: remote.isPending && !waiting };
  const searching = source.searchParam === undefined ? {} : { search: { term, onTerm: setTerm } };
  if (source.paged?.mode === "pages") {
    const ahead = single.data?.next !== undefined && !single.isPlaceholderData;
    const behind = at > FIRST_PAGE;
    return {
      options: single.data?.options ?? NONE,
      loading: single.isPending && !waiting,
      partial: ahead || behind,
      ...(ahead || behind
        ? {
            pager: {
              ...(single.data?.last === undefined
                ? {}
                : { label: t(($) => $.list.pageSlash, { page: at, pages: single.data.last }) }),
              back: behind,
              next: ahead,
              onTurn: (step: -1 | 1) => setTurned({ scope, at: at + step }),
              ...(source.paged.previous === undefined
                ? {}
                : { previousLabel: source.paged.previous }),
              ...(source.paged.next === undefined ? {} : { nextLabel: source.paged.next }),
            },
          }
        : {}),
      ...searching,
    };
  }
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  return {
    options: pages.data?.pages.flatMap((page) => page.options) ?? NONE,
    loading: pages.isPending && !waiting,
    partial: hasNextPage,
    ...(hasNextPage && !isFetchingNextPage ? { more: () => void fetchNextPage() } : {}),
    ...searching,
  };
}

export interface SourceNeeds {
  readonly watched: readonly string[];
  readonly picked: readonly string[];
}

const PICKED_PREFIX = `${PICKED}.`;
const SUBJECT_PREFIX = `${SUBJECT}.`;
const HEAD = /^[^.[\]]+/;
const FORM_PREFIX = "$form.";

function formReads(source: Source | undefined): readonly string[] {
  const rules = [source?.disabledWhen, source?.hiddenWhen].filter(
    (rule): rule is Rule => rule !== undefined,
  );
  return rules.flatMap((rule) =>
    rulePaths(rule).flatMap((path) => {
      if (!path.startsWith(FORM_PREFIX)) return [];
      const head = HEAD.exec(path.slice(FORM_PREFIX.length))?.[0];
      return head === undefined ? [] : [head];
    }),
  );
}

export function sourceNeeds(field: FieldDef): SourceNeeds {
  const source = field.options;
  if (source?.kind === "record")
    return { watched: formReads(source), picked: source.from === undefined ? [] : [source.from] };
  const named = dependencies(source).map(({ field: name }) => name);
  return {
    watched: [
      ...named.filter(
        (name) => !name.startsWith(SUBJECT_PREFIX) && !name.startsWith(PICKED_PREFIX),
      ),
      ...formReads(source),
    ],
    picked: named.flatMap((name) => {
      if (!name.startsWith(PICKED_PREFIX)) return [];
      const head = HEAD.exec(name.slice(PICKED_PREFIX.length))?.[0];
      return head === undefined ? [] : [head];
    }),
  };
}

export function pickedNeeds(fields: readonly FieldDef[], names: readonly string[]): string[] {
  const needed = new Set([...names, ...fields.flatMap((field) => sourceNeeds(field).picked)]);
  let grown = true;
  while (grown) {
    grown = false;
    for (const field of fields) {
      if (!needed.has(field.name)) continue;
      for (const name of sourceNeeds(field).picked) {
        if (needed.has(name)) continue;
        needed.add(name);
        grown = true;
      }
    }
  }
  return [...needed];
}
