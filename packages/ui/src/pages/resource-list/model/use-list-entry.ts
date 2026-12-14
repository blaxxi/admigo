import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { uniqBy } from "es-toolkit/array";
import { useEffect, useLayoutEffect, useRef } from "react";
import { defaultQuery, listViews, routeSearch, searchFor } from "@/entities/resource";
import { UI_PARAMS, useSettings, VIEW_PARAM } from "@/shared/config";
import { readStored, writeStored } from "@/shared/lib";

const REMEMBER_KEY = "admigo:list:";

export interface ListEntry {
  readonly reset: (() => void) | undefined;
}

export function queryParams(searchStr: string): URLSearchParams {
  const params = new URLSearchParams(searchStr);
  for (const key of UI_PARAMS) params.delete(key);
  return params;
}

function linkedName(field: FieldDef, params: URLSearchParams): string | undefined {
  if (field.filterOps?.includes("eq") !== true) return undefined;
  return [field.name, field.filterParams?.eq].find(
    (name): name is string => name !== undefined && params.has(name),
  );
}

function plainFilters(
  resource: AdminResource,
  params: URLSearchParams,
): URLSearchParams | undefined {
  const plain = uniqBy(
    resource.def.fields.flatMap((field) => {
      const name = linkedName(field, params);
      return name === undefined ? [] : [{ field, name }];
    }),
    ({ name }) => name,
  );
  if (plain.length === 0) return undefined;
  const filters = plain.map(({ field, name }) => ({
    field: field.name,
    op: "eq" as const,
    value: params.get(name) ?? "",
  }));
  const next = new URLSearchParams(params);
  for (const { name } of plain) next.delete(name);
  const query = { ...defaultQuery(resource.def), filters };
  for (const [key, value] of resource.serializeQuery(query, {
    defaults: defaultQuery(resource.def),
  }))
    next.append(key, value);
  return next;
}

export function rememberedSearch(
  resource: AdminResource,
  searchStr: string,
  stored: string | undefined,
): URLSearchParams | undefined {
  const params = new URLSearchParams(searchStr);
  const linked = plainFilters(resource, params);
  if (linked !== undefined) return linked;
  const saved = listViews(resource.def).find((view) => view.id === params.get(VIEW_PARAM));
  if (saved !== undefined) {
    params.delete(VIEW_PARAM);
    for (const [key, value] of Object.entries(searchFor(resource, saved.query)))
      params.set(key, String(value));
    return params;
  }
  if (stored === undefined || queryParams(searchStr).size > 0) return undefined;
  const restored = new URLSearchParams(stored);
  if (restored.size === 0) return undefined;
  for (const [key, value] of restored) params.append(key, value);
  return params;
}

export function useListEntry(resource: AdminResource, query: Query): ListEntry {
  const { remember } = useSettings();
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const { def } = resource;
  const kept = remember === true || (typeof remember === "object" && remember[def.name] === true);
  const key = `${REMEMBER_KEY}${def.name}`;
  const entered = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (entered.current === def.name) return;
    entered.current = def.name;
    const next = rememberedSearch(resource, searchStr, kept ? readStored(key) : undefined);
    if (next !== undefined) void navigate({ to: ".", search: routeSearch(next), replace: true });
  }, [def.name, key, kept, navigate, resource, searchStr]);
  const serialized = resource.serializeQuery(query, { defaults: defaultQuery(def) }).toString();
  useEffect(() => {
    if (kept && entered.current === def.name) writeStored(key, serialized);
  }, [def.name, key, kept, serialized]);
  const reset =
    kept && serialized !== ""
      ? () => {
          writeStored(key, "");
          const params = new URLSearchParams(searchStr);
          for (const name of queryParams(searchStr).keys()) params.delete(name);
          void navigate({ to: ".", search: routeSearch(params) });
        }
      : undefined;
  return { reset };
}
