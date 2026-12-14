import type { Admin, AggregateRequest, Id, Query } from "@admigo/core";
import type { QueryKey } from "@tanstack/react-query";

const SEARCH = "$search";
const ENDPOINT = "$endpoint";
const PERMISSIONS = "$permissions";
const RECORD = "record";
const RELATED = "related";

export const keys = {
  all: (resource: string) => [resource] as const,
  list: (resource: string, query: Query) => [resource, "list", query] as const,
  infiniteList: (resource: string, query: Query) => [resource, "infinite", query] as const,
  aggregate: (resource: string, request: AggregateRequest) =>
    [resource, "aggregate", request] as const,
  record: (resource: string, id: Id) => [resource, RECORD, String(id)] as const,
  lookup: (resource: string, field: string, value: Id) =>
    [resource, "lookup", field, String(value)] as const,
  rules: (resource: string, id: Id | undefined, mode: string) =>
    id === undefined
      ? ([resource, "rules", mode] as const)
      : ([resource, RECORD, String(id), "rules", mode] as const),
  related: (resource: string, id: Id, relation: string, query: Query) =>
    [resource, RECORD, String(id), RELATED, relation, query] as const,
  check: (resource: string, field: string, value: unknown) =>
    [resource, "check", field, value] as const,
  search: (term: string) => [SEARCH, term] as const,
  endpoints: () => [ENDPOINT] as const,
  endpoint: (operationId: string, input: unknown) => [ENDPOINT, operationId, input] as const,
  permissions: (resource: string) => [PERMISSIONS, resource] as const,
};

export function resourceQueries(
  admin: Admin,
  resource: string,
): (query: { readonly queryKey: QueryKey }) => boolean {
  const parents = new Set(
    admin.resources.flatMap(({ def }) =>
      (def.relations ?? [])
        .filter((relation) => relation.resource === resource)
        .map((relation) => `${def.name}/${relation.name}`),
    ),
  );
  return ({ queryKey: [owner, kind, , section, relation] }) =>
    owner === resource ||
    owner === SEARCH ||
    (kind === RECORD && section === RELATED && parents.has(`${String(owner)}/${String(relation)}`));
}

export function changedQueries(
  admin: Admin,
  resource: string,
): (query: { readonly queryKey: QueryKey }) => boolean {
  const own = resourceQueries(admin, resource);
  const parents = new Set(
    admin.resources
      .filter(({ def }) => (def.relations ?? []).some((relation) => relation.resource === resource))
      .map(({ def }) => def.name),
  );
  return (query) => {
    const [owner, kind] = query.queryKey;
    return own(query) || (kind === RECORD && typeof owner === "string" && parents.has(owner));
  };
}
