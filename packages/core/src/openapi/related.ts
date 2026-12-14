import type { Id, OperationDef, ListResult, Query } from "../model/index.js";
import type {
  AdapterRequestOptions,
  DataAdapter,
  InvokeInput,
  RelatedListRequest,
} from "../adapter/types.js";
import { listByForeignKey, withoutForeignKey } from "../query/related.js";
import { buildSearchParams, parseListResponse } from "./mapping.js";
import type { RestQueryMapping } from "./mapping-types.js";
import { compositeKeyParts } from "../primitives/id.js";

const PATH_PARAM = /\{([^/{}]+)\}/;

export interface RelatedContext {
  readonly query?: (query: Query) => URLSearchParams;
  readonly read?: (
    operation: OperationDef,
    input: InvokeInput,
    call: AdapterRequestOptions,
  ) => Promise<ListResult>;
  readonly adapter: Required<Pick<DataAdapter, "list" | "invoke">>;
  readonly mapping: RestQueryMapping;
  readonly operations: readonly OperationDef[];
}

interface NestedCall {
  readonly operation: OperationDef;
  readonly path: Readonly<Record<string, Id>>;
  readonly query: Readonly<Record<string, readonly string[]>>;
}

function paginationParams(mapping: RestQueryMapping): readonly string[] {
  switch (mapping.page.kind) {
    case "offset":
      return [mapping.page.pageParam, mapping.page.perPageParam];
    case "cursor":
      return [mapping.page.afterParam, mapping.page.firstParam];
  }
}

function acceptedParams(operation: OperationDef, mapping: RestQueryMapping): ReadonlySet<string> {
  const declared = operation.params.filter((p) => p.in === "query").map((p) => p.name);
  return new Set([...paginationParams(mapping), ...declared]);
}

function nestedQuery(
  operation: OperationDef,
  request: RelatedListRequest,
  context: RelatedContext,
): Record<string, string[]> | undefined {
  const accepted = acceptedParams(operation, context.mapping);
  const query = withoutForeignKey(request.query, request.relation.foreignKey);
  const nested = PATH_PARAM.test(request.child.path);
  const values = new Map<string, string[]>();
  for (const [name, value] of context.query?.(query) ??
    buildSearchParams(query, context.mapping, request.child.fields)) {
    if (accepted.has(name)) values.set(name, [...(values.get(name) ?? []), value]);
    else if (!nested) return undefined;
  }
  return Object.fromEntries(values);
}

function parentParam(operation: OperationDef, request: RelatedListRequest): string | undefined {
  const parentPath = `${request.parent.path}/`;
  if (!operation.path.startsWith(parentPath)) return undefined;
  return PATH_PARAM.exec(operation.path.slice(parentPath.length))?.[1];
}

function parentPath(request: RelatedListRequest, param: string): Readonly<Record<string, Id>> {
  const inherited = [...request.parent.path.matchAll(/\{([^/{}]+)\}/g)].map((m) => m[1] ?? "");
  if (inherited.length === 0) return { [param]: request.parentId };
  const parts = compositeKeyParts(request.parentId);
  return parts?.length === inherited.length + 1
    ? Object.fromEntries(parts.map((part, index) => [inherited[index] ?? param, part]))
    : { [param]: request.parentId };
}

function nestedCall(context: RelatedContext, request: RelatedListRequest): NestedCall | undefined {
  const id = request.relation.operationId;
  const operation = context.operations.find((candidate) => candidate.id === id);
  if (operation === undefined) return undefined;
  const param = parentParam(operation, request);
  const query = nestedQuery(operation, request, context);
  if (param === undefined || query === undefined) return undefined;
  return { operation, path: parentPath(request, param), query };
}

export async function listRelatedRest(
  context: RelatedContext,
  request: RelatedListRequest,
): Promise<ListResult> {
  const call = nestedCall(context, request);
  if (call === undefined) return listByForeignKey(context.adapter, request);
  const { signal, meta } = request;
  if (context.read !== undefined)
    return context.read(call.operation, { path: call.path, query: call.query }, { signal, meta });
  const body = await context.adapter.invoke(
    call.operation,
    { path: call.path, query: call.query },
    { ...(signal !== undefined && { signal }), ...(meta !== undefined && { meta }) },
  );
  return parseListResponse(body, context.mapping);
}
