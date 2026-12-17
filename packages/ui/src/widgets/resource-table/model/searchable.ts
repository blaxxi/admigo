import type { AdminResource, Query } from "@admigo/core";

const PROBE = "search";

export function searchable(resource: AdminResource): boolean {
  return (
    resource.capabilities().search &&
    (resource.def.search === true || resource.def.globalSearch !== undefined)
  );
}

export function searchParam(
  resource: AdminResource,
  base: Query,
  options: Parameters<AdminResource["serializeQuery"]>[1],
): string | undefined {
  const without = new Set(resource.serializeQuery({ ...base, search: "" }, options).keys());
  return [...resource.serializeQuery({ ...base, search: PROBE }, options).keys()].find(
    (key) => !without.has(key),
  );
}
