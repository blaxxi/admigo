import { AdminError } from "../errors.js";
import { withoutUndefined } from "../internal/defined.js";
import type { FieldDef, ResourceDef, Filter, FilterOp, Page, Query, Sort } from "../model/index.js";
import { DEFAULT_PER_PAGE, createQuery } from "./create.js";
import { FILTER_OPS } from "../model/index.js";
import {
  type DecodedValue,
  decodeValue,
  encodeFilterValues,
  isFilterable,
  takesList,
} from "./url-value.js";

export interface ParsedQuery {
  readonly query: Query;
  readonly dropped: readonly string[];
}

export interface QueryUrlOptions {
  readonly defaults?: Query;
  readonly prefix?: string;
  readonly pageParam?: string;
}

interface FilterTarget {
  readonly field: FieldDef;
  readonly op: FilterOp;
  readonly path?: string;
}

type Entry = readonly [string, string];
type OffsetPage = Extract<Page, { kind: "offset" }>;
type CursorPage = Extract<Page, { kind: "cursor" }>;

const FILTER_PREFIX = "f.";
const PREFIX_DELIMITER = ".";
const PREFIX_PATTERN = /^[^.]+\.$/;
const FILTER_CLEAR_KEY = "f";
const SEARCH_KEY = "q";
const SORT_KEY = "s";
const PAGE_KEY = "p";
const PER_PAGE_KEY = "pp";
const AFTER_KEY = "after";
const FIRST_KEY = "first";
const OFFSET_KEYS = [PAGE_KEY, PER_PAGE_KEY] as const;
const CURSOR_KEYS = [AFTER_KEY, FIRST_KEY] as const;
const DESCENDING_PREFIX = "-";
const POSITIVE_INTEGER = /^[1-9]\d*$/;
const FALLBACK_OFFSET: OffsetPage = { kind: "offset", page: 1, perPage: DEFAULT_PER_PAGE };

function sameEntries(left: readonly Entry[], right: readonly Entry[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function filterEntries(filters: readonly Filter[]): Entry[] {
  return filters.flatMap((filter): Entry[] => {
    const key = `${FILTER_PREFIX}${filter.field}.${filter.op}`;
    const values = encodeFilterValues(filter);
    const emptyList = (filter.op === "in" || filter.op === "notIn") && values.length === 0;
    return (emptyList ? [""] : values).map((value): Entry => [key, value]);
  });
}

function clearedFiltersEntries(query: Query, defaults: Query): Entry[] {
  return query.filters.length === 0 && defaults.filters.length > 0 ? [[FILTER_CLEAR_KEY, ""]] : [];
}

function sortToken(sort: Sort): string {
  return sort.dir === "desc" ? `${DESCENDING_PREFIX}${sort.field}` : sort.field;
}

function sortValue(sort: readonly Sort[]): string {
  return sort.map(sortToken).join(",");
}

function changed(key: string, value: string | undefined, base: string | undefined): Entry[] {
  return value === undefined || value === base ? [] : [[key, value]];
}

function offsetEntries(page: OffsetPage, base: Page): Entry[] {
  const baseOffset = base.kind === "offset" ? base : undefined;
  return [
    ...changed(PAGE_KEY, String(page.page), baseOffset && String(baseOffset.page)),
    ...changed(PER_PAGE_KEY, String(page.perPage), baseOffset && String(baseOffset.perPage)),
  ];
}

function cursorEntries(page: CursorPage, base: Page): Entry[] {
  const baseCursor = base.kind === "cursor" ? base : undefined;
  return [
    ...changed(FIRST_KEY, String(page.first), baseCursor && String(baseCursor.first)),
    ...changed(AFTER_KEY, page.after, baseCursor?.after),
  ];
}

function pageEntries(page: Page, base: Page): Entry[] {
  return page.kind === "offset" ? offsetEntries(page, base) : cursorEntries(page, base);
}

function differingEntries(query: readonly Entry[], defaults: readonly Entry[]): Entry[] {
  return sameEntries(query, defaults) ? [] : [...query];
}

function prefixed(entries: readonly Entry[], prefix: string): [string, string][] {
  return entries.map(([key, value]) => [`${prefix}${key}`, value]);
}

export function serializeQuery(query: Query, opts: QueryUrlOptions = {}): URLSearchParams {
  const { defaults = createQuery() } = opts;
  const prefix = checkedPrefix(opts.prefix);
  const entries: Entry[] = [
    ...clearedFiltersEntries(query, defaults),
    ...differingEntries(filterEntries(query.filters), filterEntries(defaults.filters)),
    ...changed(SEARCH_KEY, query.search ?? "", defaults.search ?? ""),
    ...changed(SORT_KEY, sortValue(query.sort), sortValue(defaults.sort)),
    ...pageEntries(query.page, defaults.page),
  ];
  const named = opts.pageParam;
  const renamed =
    named === undefined
      ? entries
      : entries.map(([key, value]): Entry => [key === PAGE_KEY ? named : key, value]);
  return new URLSearchParams(prefixed(renamed, prefix));
}

function withPageKey(params: URLSearchParams, named: string | undefined, dropped: Set<string>) {
  if (named === undefined || named === PAGE_KEY) return params;
  if (params.has(PAGE_KEY)) dropped.add(PAGE_KEY);
  return new URLSearchParams(
    [...params].flatMap(([key, value]): [string, string][] =>
      key === PAGE_KEY ? [] : [[key === named ? PAGE_KEY : key, value]],
    ),
  );
}

function isFilterOp(value: string): value is FilterOp {
  return FILTER_OPS.some((op) => op === value);
}

function parseFilterKey(
  key: string,
  fields: ReadonlyMap<string, FieldDef>,
): FilterTarget | undefined {
  const rest = key.slice(FILTER_PREFIX.length);
  const split = rest.lastIndexOf(".");
  if (split <= 0) return undefined;
  const path = rest.slice(0, split);
  const op = rest.slice(split + 1);
  if (!isFilterOp(op)) return undefined;
  const field = fields.get(path);
  if (field !== undefined) return isFilterable(field, op) ? { field, op } : undefined;
  return localeTarget(path, op, fields);
}

function localeTarget(
  path: string,
  op: FilterOp,
  fields: ReadonlyMap<string, FieldDef>,
): FilterTarget | undefined {
  const dot = path.indexOf(".");
  const field = dot <= 0 ? undefined : fields.get(path.slice(0, dot));
  const known =
    op === "isNull" &&
    field?.type === "translatable" &&
    field.locales?.includes(path.slice(dot + 1)) === true;
  return known ? { field, op, path } : undefined;
}

function decodeListValues(
  field: FieldDef,
  op: FilterOp,
  raws: readonly string[],
): DecodedValue | undefined {
  const values: unknown[] = [];
  if ((op === "in" || op === "notIn") && raws.length === 1 && raws[0] === "")
    return { value: values };
  for (const raw of raws) {
    const decoded = decodeValue(field, op, raw);
    if (decoded === undefined) return undefined;
    values.push(decoded.value);
  }
  return { value: values };
}

function decodeFilterValue(
  target: FilterTarget,
  params: URLSearchParams,
  key: string,
  raw: string,
): DecodedValue | undefined {
  const { field, op } = target;
  return takesList(op)
    ? decodeListValues(field, op, params.getAll(key))
    : decodeValue(field, op, raw);
}

function parseFilters(
  params: URLSearchParams,
  fields: ReadonlyMap<string, FieldDef>,
  dropped: Set<string>,
): Filter[] {
  const filters: Filter[] = [];
  const seenIn = new Set<string>();
  for (const [key, raw] of params) {
    if (!key.startsWith(FILTER_PREFIX) || seenIn.has(key)) continue;
    const target = parseFilterKey(key, fields);
    const decoded = target && decodeFilterValue(target, params, key, raw);
    if (target === undefined || decoded === undefined) {
      dropped.add(key);
      if (target !== undefined && takesList(target.op)) seenIn.add(key);
      continue;
    }
    if (takesList(target.op)) seenIn.add(key);
    filters.push({ field: target.path ?? target.field.name, op: target.op, value: decoded.value });
  }
  return filters;
}

function parseSort(
  raw: string,
  fields: ReadonlyMap<string, FieldDef>,
  dropped: Set<string>,
  named: readonly string[],
): Sort[] {
  if (raw === "") return [];
  if (named.includes(raw)) return [{ field: raw, dir: "asc" }];
  const sort: Sort[] = [];
  const seen = new Set<string>();
  for (const token of raw.split(",")) {
    const dir = token.startsWith(DESCENDING_PREFIX) ? "desc" : "asc";
    const field = dir === "desc" ? token.slice(DESCENDING_PREFIX.length) : token;
    if (!fields.has(field)) dropped.add(SORT_KEY);
    else if (!seen.has(field)) sort.push({ field, dir });
    seen.add(field);
  }
  return sort;
}

function parsePositiveInteger(
  params: URLSearchParams,
  key: string,
  dropped: Set<string>,
): number | undefined {
  const raw = params.get(key);
  if (raw === null) return undefined;
  const value = POSITIVE_INTEGER.test(raw) ? Number(raw) : Number.NaN;
  if (Number.isSafeInteger(value)) return value;
  dropped.add(key);
  return undefined;
}

function parseAfter(params: URLSearchParams, dropped: Set<string>): string | undefined {
  const raw = params.get(AFTER_KEY);
  if (raw === "") dropped.add(AFTER_KEY);
  return raw === null || raw === "" ? undefined : raw;
}

interface OffsetParts {
  readonly page?: number;
  readonly perPage?: number;
}

interface CursorParts {
  readonly first?: number;
  readonly after?: string;
}

function parseOffsetParts(params: URLSearchParams, dropped: Set<string>): OffsetParts {
  return withoutUndefined({
    page: parsePositiveInteger(params, PAGE_KEY, dropped),
    perPage: parsePositiveInteger(params, PER_PAGE_KEY, dropped),
  });
}

function parseCursorParts(params: URLSearchParams, dropped: Set<string>): CursorParts {
  return withoutUndefined({
    first: parsePositiveInteger(params, FIRST_KEY, dropped),
    after: parseAfter(params, dropped),
  });
}

function isEmpty(parts: object): boolean {
  return Object.keys(parts).length === 0;
}

function buildOffsetPage(parts: OffsetParts, base: Page): OffsetPage {
  const start = base.kind === "offset" ? base : FALLBACK_OFFSET;
  return {
    kind: "offset",
    page: parts.page ?? start.page,
    perPage: parts.perPage ?? start.perPage,
  };
}

function buildCursorPage(parts: CursorParts, base: Page): CursorPage {
  const start = base.kind === "cursor" ? base : undefined;
  const first = parts.first ?? start?.first ?? DEFAULT_PER_PAGE;
  const after = parts.after ?? start?.after;
  return after === undefined ? { kind: "cursor", first } : { kind: "cursor", first, after };
}

function dropKeys(params: URLSearchParams, keys: readonly string[], dropped: Set<string>): void {
  for (const key of keys) if (params.has(key)) dropped.add(key);
}

function parsePage(params: URLSearchParams, base: Page, dropped: Set<string>): Page {
  const offset = parseOffsetParts(params, dropped);
  const cursor = parseCursorParts(params, dropped);
  if (isEmpty(offset) && isEmpty(cursor)) return base;
  const useOffset = isEmpty(cursor) || (!isEmpty(offset) && base.kind === "offset");
  dropKeys(params, useOffset ? CURSOR_KEYS : OFFSET_KEYS, dropped);
  return useOffset ? buildOffsetPage(offset, base) : buildCursorPage(cursor, base);
}

function hasFilterKey(params: URLSearchParams): boolean {
  return [...params.keys()].some((key) => key.startsWith(FILTER_PREFIX));
}

function resolveFilters(
  params: URLSearchParams,
  fields: ReadonlyMap<string, FieldDef>,
  defaults: Query,
  dropped: Set<string>,
): readonly Filter[] {
  const cleared = params.get(FILTER_CLEAR_KEY);
  if (cleared !== null && cleared !== "") dropped.add(FILTER_CLEAR_KEY);
  const parsed = hasFilterKey(params) ? parseFilters(params, fields, dropped) : [];
  if (parsed.length > 0) return parsed;
  return cleared === "" ? [] : defaults.filters;
}

function parseSearch(params: URLSearchParams, base: string | undefined): string | undefined {
  const raw = params.get(SEARCH_KEY);
  if (raw === null) return base;
  return raw === "" ? undefined : raw;
}

const SINGLE_KEYS: ReadonlySet<string> = new Set([
  FILTER_CLEAR_KEY,
  SEARCH_KEY,
  SORT_KEY,
  ...OFFSET_KEYS,
  ...CURSOR_KEYS,
]);

function dropUnknownKeys(params: URLSearchParams, dropped: Set<string>): void {
  for (const key of params.keys()) {
    if (!key.startsWith(FILTER_PREFIX) && !SINGLE_KEYS.has(key)) dropped.add(key);
  }
}

function checkedPrefix(prefix: string | undefined): string {
  if (prefix === undefined) return "";
  if (PREFIX_PATTERN.test(prefix) && prefix !== FILTER_PREFIX) return prefix;
  throw new AdminError(
    "validation",
    `Query URL prefix "${prefix}" must be one segment ending with "${PREFIX_DELIMITER}"`,
  );
}

function isPrefixedKey(key: string): boolean {
  return key.includes(PREFIX_DELIMITER) && !key.startsWith(FILTER_PREFIX);
}

function ownParams(params: URLSearchParams, prefix: string): URLSearchParams {
  if (prefix === "") return new URLSearchParams([...params].filter(([key]) => !isPrefixedKey(key)));
  const own = [...params].filter(([key]) => key.startsWith(prefix));
  return new URLSearchParams(own.map(([key, value]) => [key.slice(prefix.length), value]));
}

export function parseQuery(
  input: URLSearchParams,
  resource: ResourceDef,
  opts: QueryUrlOptions = {},
): ParsedQuery {
  const { defaults = createQuery() } = opts;
  const prefix = checkedPrefix(opts.prefix);
  const dropped = new Set<string>();
  const params = withPageKey(ownParams(input, prefix), opts.pageParam, dropped);
  const fields = new Map(resource.fields.map((field) => [field.name, field]));
  dropUnknownKeys(params, dropped);
  const sortRaw = params.get(SORT_KEY);
  const search = parseSearch(params, defaults.search);
  const query: Query = {
    filters: resolveFilters(params, fields, defaults, dropped),
    sort:
      sortRaw === null
        ? defaults.sort
        : parseSort(
            sortRaw,
            fields,
            dropped,
            (resource.listing?.sortOptions ?? []).map((option) => option.value),
          ),
    page: parsePage(params, defaults.page, dropped),
    ...(search !== undefined && { search }),
  };
  return { query, dropped: [...dropped].map((key) => `${prefix}${key}`) };
}
