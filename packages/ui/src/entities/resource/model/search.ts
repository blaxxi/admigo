import type { AdminResource, Query } from "@admigo/core";
import { routeSearch } from "@/shared/lib";
import type { RouteSearch } from "@/shared/lib";
import { defaultQuery } from "./defaults";

export { routeSearch };
export type { RouteSearch };

export function searchFor(resource: AdminResource, query: Query): RouteSearch {
  return routeSearch(resource.serializeQuery(query, { defaults: defaultQuery(resource.def) }));
}
