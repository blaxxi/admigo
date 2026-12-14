import type { AdminResource, Query, ResourceDef } from "@admigo/core";
import { useQueries } from "@tanstack/react-query";
import { relatedQuery, useRelationParents, listQuery } from "@/entities/resource";
import { useAdmin } from "@/shared/api";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

const COUNT_QUERY: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 1 } };

export interface RelationCount {
  readonly relation: RelationDef;
  readonly count: number | undefined;
  readonly settled: boolean;
}

export function useRelationCounts(
  resource: AdminResource,
  id: string,
  relations: readonly RelationDef[],
): readonly RelationCount[] {
  const admin = useAdmin();
  const declared = new Set((resource.def.relations ?? []).map((relation) => relation.name));
  const parents = useRelationParents(resource, id, relations);
  const counts = useQueries({
    queries: relations.map((relation, index) => {
      const child = admin.findResource(relation.resource);
      const value = parents[index] ?? id;
      const enabled = parents[index] !== undefined;
      return declared.has(relation.name) || child === undefined
        ? { ...relatedQuery(resource, value, relation.name, COUNT_QUERY), retry: false, enabled }
        : {
            ...listQuery(child, {
              ...COUNT_QUERY,
              filters: [{ field: relation.foreignKey, op: "eq", value }],
            }),
            retry: false,
            enabled,
          };
    }),
  });
  return relations.map((relation, index) => {
    const state = counts[index];
    const data = state?.data;
    return {
      relation,
      count: data === undefined ? undefined : (data.total ?? data.items.length),
      settled: state?.isError === true || data !== undefined,
    };
  });
}
