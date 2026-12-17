import type { AdminResource, Query } from "@admigo/core";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { omit } from "es-toolkit/object";
import { useCallback, useMemo } from "react";
import { defaultQuery, routeSearch } from "@/entities/resource";
import { unboundedFields, UI_PARAMS, useSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { expandWithinSearch, foldWithinSearch, markWithin, withinOrigins } from "@/shared/lib";
import { searchable, searchParam } from "./searchable";

export interface ListState {
  readonly query: Query;
  readonly dropped: readonly string[];
  readonly setQuery: (query: Query, options?: { readonly replace?: boolean }) => void;
  readonly dismissDropped: () => void;
  readonly searchOf?: (query: Query) => URLSearchParams;
}

export function useListState(
  resource: AdminResource,
  { prefix = "", defaults }: { readonly prefix?: string; readonly defaults?: Query } = {},
): ListState {
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const navigate = useNavigate();
  const { timeZone } = useFormat();
  const { fields } = useSettings();
  const options = useMemo(() => {
    const base = defaults ?? defaultQuery(resource.def);
    return prefix === "" ? { defaults: base } : { prefix, defaults: base };
  }, [prefix, defaults, resource]);
  const { query, dropped } = useMemo(() => {
    const search = new URLSearchParams(searchStr);
    const params = expandWithinSearch(search, resource.def, new Date(), timeZone, prefix);
    for (const key of UI_PARAMS) params.delete(key);
    const parsed = resource.parseQuery(params, options);
    markWithin(parsed.query.filters, search, resource.def, prefix);
    if (parsed.query.search === undefined || searchable(resource)) return parsed;
    const query = omit(parsed.query, ["search"]);
    const key = searchParam(resource, query, options);
    return { query, dropped: key === undefined ? parsed.dropped : [...parsed.dropped, key] };
  }, [resource, searchStr, options, timeZone, prefix]);

  const paramsFor = useCallback(
    (next: Query, remove: readonly string[]) => {
      const now = new Date();
      const params = expandWithinSearch(
        new URLSearchParams(searchStr),
        resource.def,
        now,
        timeZone,
        prefix,
      );
      const owned = resource.serializeQuery(query, options);
      for (const key of [...owned.keys(), ...remove]) params.delete(key);
      for (const [key, value] of resource.serializeQuery(next, options)) params.append(key, value);
      return foldWithinSearch(
        params,
        { fields: unboundedFields(resource.def.fields, fields, resource.def.name) },
        now,
        timeZone,
        prefix,
        withinOrigins(next.filters),
      );
    },
    [options, query, resource, searchStr, timeZone, prefix, fields],
  );

  const write = useCallback(
    (next: Query, remove: readonly string[], replace: boolean) => {
      void navigate({ to: ".", search: routeSearch(paramsFor(next, remove)), replace });
    },
    [navigate, paramsFor],
  );

  const setQuery = useCallback(
    (next: Query, { replace = false }: { readonly replace?: boolean } = {}) =>
      write(next, [], replace),
    [write],
  );
  const dismissDropped = useCallback(() => write(query, dropped, true), [dropped, query, write]);

  const searchOf = useCallback((next: Query) => paramsFor(next, []), [paramsFor]);

  return { query, dropped, setQuery, dismissDropped, searchOf };
}
