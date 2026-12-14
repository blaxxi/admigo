import type { DataAdapter, RelatedListRequest } from "../adapter/types.js";
import type { Filter, ListResult, Query } from "../model/index.js";

export function withoutForeignKey(q: Query, foreignKey: string): Query {
  return { ...q, filters: q.filters.filter((f) => f.field !== foreignKey) };
}

function parentFilter(request: RelatedListRequest): Filter {
  const { relation, parentId } = request;
  return relation.kind === "manyToMany" && relation.through === undefined
    ? { field: relation.foreignKey, op: "hasAny", value: [parentId] }
    : { field: relation.foreignKey, op: "eq", value: parentId };
}

function filteredByParent(request: RelatedListRequest): Query {
  const others = withoutForeignKey(request.query, request.relation.foreignKey);
  return { ...others, filters: [...others.filters, parentFilter(request)] };
}

export function listByForeignKey(
  adapter: Pick<DataAdapter, "list">,
  request: RelatedListRequest,
): Promise<ListResult> {
  const { signal, meta } = request;
  const call = { ...(signal !== undefined && { signal }), ...(meta !== undefined && { meta }) };
  return adapter.list(request.child, filteredByParent(request), call);
}
