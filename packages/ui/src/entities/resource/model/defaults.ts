import { isRecord } from "@admigo/core/primitives";
import { createQuery } from "@admigo/core";
import type { Admin, AdminResource, FieldDef, Query, ResourceDef, SavedView } from "@admigo/core";

type Filter = Query["filters"][number];
import { eventField } from "./measures";
import { periodField } from "./period";
import { titleField } from "./presentation";
import { isEvent } from "./record-name";

const PER_PAGE = 50;

export function defaultView(def: ResourceDef): SavedView | undefined {
  return def.views?.find((view) => view.isDefault === true);
}

const BODY = /^(body|message|content|text|comment|notes?)$/i;
const BODY_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "translatable"]);

export function postBody(def: ResourceDef): FieldDef | undefined {
  if (titleField(def) !== undefined) return undefined;
  return def.fields.find(
    (field) => BODY_TYPES.has(field.type) && field.writeOnly !== true && BODY.test(field.name),
  );
}

function postedField(def: ResourceDef): FieldDef | undefined {
  if (titleField(def) !== undefined || (postBody(def) === undefined && !isEvent(def)))
    return undefined;
  return eventField(def);
}

export function choosesPageSize(def: ResourceDef): boolean {
  return def.listing?.paginated !== false && def.listing?.pageSize === undefined;
}

function pageSize(def: ResourceDef): number {
  const size = def.listing?.pageSize;
  return typeof size === "number" ? size : PER_PAGE;
}

export function defaultQuery(def: ResourceDef): Query {
  const view = defaultView(def)?.query;
  if (view !== undefined) return view;
  const period = periodField(def) ?? postedField(def);
  const named = def.listing?.sortOptions?.find((option) => option.default === true);
  return createQuery({
    ...(named !== undefined
      ? { sort: [{ field: named.value, dir: "asc" }] }
      : period === undefined || period.sortable === false
        ? {}
        : { sort: [{ field: period.name, dir: "desc" }] }),
    page: { kind: "offset", page: 1, perPage: pageSize(def) },
  });
}

export function isBrowsable(def: ResourceDef): boolean {
  return def.operations.list && def.kind !== "report";
}

export function navResources(admin: Admin): readonly AdminResource[] {
  return admin.resources.filter(({ def }) => isBrowsable(def));
}

function shownOn(field: FieldDef, surface: "list" | "record"): boolean {
  return field.writeOnly !== true && field.absentFrom?.includes(surface) !== true;
}

export function listedFields(def: ResourceDef): readonly FieldDef[] {
  return def.fields.filter((field) => shownOn(field, "list"));
}

export function recordFields(def: ResourceDef): readonly FieldDef[] {
  return def.fields.filter((field) => shownOn(field, "record"));
}

export function firstPage(page: Query["page"]): Query["page"] {
  return page.kind === "offset" ? { ...page, page: 1 } : { kind: "cursor", first: page.first };
}

function filterKey(query: Query): string {
  return JSON.stringify(
    [...query.filters]
      .map((filter) => [filter.field, filter.op, filter.value])
      .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right))),
  );
}

const MISSING_VIEW = "missing:";
const LOCALE_PATH = ".";

export function missingLocale(view: SavedView): string | undefined {
  return view.id.startsWith(MISSING_VIEW) ? view.id.slice(MISSING_VIEW.length) : undefined;
}

function translationViews(def: ResourceDef): SavedView[] {
  const title = titleField(def);
  const [source, ...others] = title?.type === "translatable" ? (title.locales ?? []) : [];
  if (title === undefined || source === undefined) return [];
  const base = defaultQuery(def);
  return others.map((locale) => ({
    id: `${MISSING_VIEW}${locale}`,
    resource: def.name,
    name: locale,
    scope: "global",
    query: {
      ...base,
      filters: [{ field: `${title.name}${LOCALE_PATH}${locale}`, op: "isNull", value: true }],
    },
    columns: [title.name, `${title.name}${LOCALE_PATH}${locale}`],
  }));
}

export function listViews(def: ResourceDef): readonly SavedView[] {
  return [...(def.views ?? []), ...translationViews(def)];
}

export function activeView(def: ResourceDef, query: Query): SavedView | undefined {
  const key = filterKey(query);
  return listViews(def).find((view) => filterKey(view.query) === key);
}

function localeFilter(
  def: ResourceDef,
  filter: Filter,
): { field: string; locale: string } | undefined {
  if (filter.op !== "isNull") return undefined;
  const dot = filter.field.indexOf(LOCALE_PATH);
  if (dot === -1) return undefined;
  const name = filter.field.slice(0, dot);
  const locale = filter.field.slice(dot + 1);
  const field = def.fields.find((candidate) => candidate.name === name);
  return field?.type === "translatable" && field.locales?.includes(locale) === true
    ? { field: name, locale }
    : undefined;
}

function blank(value: unknown): boolean {
  return typeof value !== "string" || value.trim() === "";
}

export interface PageFilter {
  readonly query: Query;
  readonly partial: boolean;
  readonly keep: (row: Readonly<Record<string, unknown>>) => boolean;
}

export function pageFilter(def: ResourceDef, query: Query): PageFilter {
  const local = query.filters.flatMap((filter) => {
    const found = localeFilter(def, filter);
    return found === undefined ? [] : [{ ...found, missing: filter.value !== false }];
  });
  if (local.length === 0) return { query, partial: false, keep: () => true };
  return {
    query: {
      ...query,
      filters: query.filters.filter((filter) => localeFilter(def, filter) === undefined),
    },
    partial: true,
    keep: (row) =>
      local.every(({ field, locale, missing }) => {
        const value = row[field];
        return blank(isRecord(value) ? value[locale] : undefined) === missing;
      }),
  };
}

function sortKey(query: Query): string {
  return JSON.stringify(query.sort.map(({ field, dir }) => [field, dir]));
}

export function isViewModified(view: SavedView, query: Query): boolean {
  return (
    sortKey(view.query) !== sortKey(query) || (view.query.search ?? "") !== (query.search ?? "")
  );
}
