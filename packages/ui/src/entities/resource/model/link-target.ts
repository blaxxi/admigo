import { evaluateRule, fillTemplate } from "@admigo/core";
import type { Admin, FieldDef, Query } from "@admigo/core";
import { useCallback } from "react";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, TAB_PARAM } from "@/shared/config";
import { defaultQuery } from "./defaults";
import { safeHref, webHref } from "@/shared/lib";
import { routeSearch, searchFor } from "./search";
import type { RouteSearch } from "./search";

type Row = Readonly<Record<string, unknown>>;

export type FieldLink = Exclude<NonNullable<FieldDef["link"]>, string>;
type LinkRoute = NonNullable<FieldLink["to"]>;

export type LinkTarget =
  | {
      readonly kind: "route";
      readonly to: string;
      readonly params?: Readonly<Record<string, string>>;
      readonly search: RouteSearch;
    }
  | { readonly kind: "href"; readonly href: string; readonly web: boolean };

export type ResolveLink = (link: FieldLink, record: Row) => LinkTarget | undefined;

export function templateFilters(
  templates: Readonly<Record<string, string>>,
  record: Row,
): Query["filters"] | undefined {
  const filters = Object.entries(templates).map(([field, template]) => ({
    field,
    op: "eq" as const,
    value: fillTemplate(template, record),
  }));
  return filters.every((filter) => filter.value !== undefined) ? filters : undefined;
}

function routeTarget(route: LinkRoute, record: Row, admin: Admin): LinkTarget | undefined {
  const target = admin.findResource(route.resource);
  if (target === undefined) return undefined;
  if (route.id !== undefined) {
    const id = fillTemplate(route.id, record);
    const carried = templateFilters(route.filters ?? {}, record);
    if (id === undefined || carried === undefined) return undefined;
    return {
      kind: "route",
      to: ROUTE_PATHS.record,
      params: { resource: target.def.name, id },
      search: {
        ...(route.tab === undefined ? {} : { [TAB_PARAM]: route.tab }),
        ...Object.fromEntries(carried.map((filter) => [filter.field, String(filter.value)])),
      },
    };
  }
  const filters = templateFilters(route.filters ?? {}, record);
  if (filters === undefined) return undefined;
  return {
    kind: "route",
    to: ROUTE_PATHS.list,
    params: { resource: target.def.name },
    search: searchFor(target, {
      ...defaultQuery(target.def),
      filters,
    }),
  };
}

const WHOLE_VALUE = /^\s*\{[^{}]+\}\s*$/;

function hrefTarget(template: string, record: Row): LinkTarget | undefined {
  const filled = fillTemplate(
    template,
    record,
    WHOLE_VALUE.test(template) ? {} : { encode: encodeURIComponent },
  );
  const href = filled === undefined ? undefined : safeHref(filled);
  if (href === undefined) return undefined;
  if (href.startsWith("/") && !href.startsWith("//")) {
    const url = new URL(href, globalThis.location.origin);
    return { kind: "route", to: url.pathname, search: routeSearch(url.searchParams) };
  }
  return { kind: "href", href, web: webHref(href) !== undefined };
}

export function fieldLink(field: FieldDef): FieldLink | undefined {
  return typeof field.link === "string" ? { href: field.link } : field.link;
}

export function useLinkTarget(): ResolveLink {
  const admin = useAdmin();
  return useCallback(
    (link, record) => {
      if (link.when !== undefined && !evaluateRule(link.when, { ...record })) return undefined;
      if (link.to !== undefined) return routeTarget(link.to, record, admin);
      return link.href === undefined ? undefined : hrefTarget(link.href, record);
    },
    [admin],
  );
}
