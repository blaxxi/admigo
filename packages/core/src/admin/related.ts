import type { AdapterRequestOptions, DataAdapter, RelatedListRequest } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { withoutUndefined } from "../internal/defined.js";
import type { Id, ListResult, Query, RelationDef, ResourceDef } from "../model/index.js";
import { listByForeignKey, withoutForeignKey } from "../query/related.js";
import { notFound } from "./not-found.js";
import { wholeList } from "./whole-list.js";

export type ResourceLookup = (name: string) => ResourceDef | undefined;

interface RelatedCall {
  readonly relation: string;
  readonly parentId: Id;
  readonly query: Query;
  readonly opts: Pick<AdapterRequestOptions, "signal" | "meta">;
}

const SCAN_PAGES = 20;
const SCAN_PAGE_SIZE = 100;

function filtersBy(child: ResourceDef, name: string, keyed: boolean): boolean {
  const field = child.fields.find((candidate) => candidate.name === name);
  if (field?.filterParams?.eq !== undefined) return true;
  return field?.filterOps === undefined ? !keyed : field.filterOps.includes("eq");
}

function unfiltered(request: RelatedListRequest): boolean {
  const { child, parent, relation } = request;
  if (relation.kind !== "hasMany" || relation.operationId !== undefined) return false;
  const link = child.parent;
  const keyed =
    link?.key !== undefined && link.resource === parent.name && link.field === relation.foreignKey;
  return !filtersBy(child, relation.foreignKey, keyed);
}

type Row = ListResult["items"][number];
type Call = Pick<AdapterRequestOptions, "signal" | "meta">;

async function readPages(adapter: DataAdapter, def: ResourceDef, call: Call): Promise<Row[]> {
  const perPage = def.listing?.maxPageSize ?? SCAN_PAGE_SIZE;
  const rows: Row[] = [];
  for (let page = 1; page <= SCAN_PAGES; page += 1) {
    const found = await adapter.list(
      def,
      { filters: [], sort: [], page: { kind: "offset", page, perPage } },
      call,
    );
    rows.push(...found.items);
    if (found.items.length < perPage || (found.total !== undefined && rows.length >= found.total))
      break;
  }
  return rows;
}

async function scanned(adapter: DataAdapter, request: RelatedListRequest): Promise<ListResult> {
  const { child, relation, parentId, query, signal, meta } = request;
  const rows = await readPages(adapter, child, withoutUndefined({ signal, meta }));
  const others = withoutForeignKey(query, relation.foreignKey);
  const matched = wholeList(
    child,
    { items: rows, total: rows.length },
    {
      ...others,
      filters: [...others.filters, { field: relation.foreignKey, op: "eq", value: parentId }],
    },
  );
  const { page, perPage: shown } =
    query.page.kind === "offset" ? query.page : { page: 1, perPage: matched.items.length };
  return {
    items: matched.items.slice((page - 1) * shown, page * shown),
    total: matched.items.length,
  };
}

function unprovenKey(request: RelatedListRequest): string | undefined {
  const { child, parent, relation } = request;
  const link = child.parent;
  if (link?.key === undefined || link.key === parent.idField) return undefined;
  if (link.resource !== parent.name || link.field !== relation.foreignKey) return undefined;
  const field = parent.fields.find((candidate) => candidate.name === link.key);
  return field?.unique === true ? undefined : link.key;
}

function refused(message: string): AdminError {
  return new AdminError("unsupported", message, { delivery: "notSent" });
}

async function holders(
  adapter: DataAdapter,
  request: RelatedListRequest,
  key: string,
): Promise<number> {
  const { parent, child, parentId, signal, meta } = request;
  const call = withoutUndefined({ signal, meta });
  const filters = filtersBy(parent, key, true);
  if (!filters && parent.listing?.page?.kind === "cursor")
    throw refused(
      `"${parent.name}" cannot filter by "${key}" and pages by cursor, so Admigo cannot check that one "${parent.name}" holds "${String(parentId)}" before listing its "${child.name}"`,
    );
  const rows = filters
    ? (
        await adapter.list(
          parent,
          {
            filters: [{ field: key, op: "eq", value: parentId }],
            sort: [],
            page: { kind: "offset", page: 1, perPage: 2 },
          },
          call,
        )
      ).items
    : await readPages(adapter, parent, call);
  return rows.filter((row) => String(Reflect.get(row, key)) === String(parentId)).length;
}

async function provenKey(adapter: DataAdapter, request: RelatedListRequest): Promise<void> {
  const key = unprovenKey(request);
  if (key === undefined) return;
  const { child, parent, parentId } = request;
  const count = await holders(adapter, request, key);
  if (count > 1)
    throw refused(
      `${String(count)} ${parent.name} share the ${key} "${String(parentId)}", so their "${child.name}" rows cannot be told apart: link "${child.name}" by id or declare ${parent.name}.${key} unique`,
    );
}

export async function listRelated(
  adapter: DataAdapter,
  request: RelatedListRequest,
): Promise<ListResult> {
  await provenKey(adapter, request);
  if (unfiltered(request)) {
    if (request.query.page.kind === "offset") return scanned(adapter, request);
    const { child, parent, relation } = request;
    throw refused(
      `"${child.name}" cannot filter by "${relation.foreignKey}" and pages by cursor, so its rows cannot be matched to one "${parent.name}"`,
    );
  }
  return adapter.listRelated === undefined
    ? listByForeignKey(adapter, request)
    : adapter.listRelated(request);
}

function relationOf(parent: ResourceDef, name: string): RelationDef {
  const relation = parent.relations?.find((candidate) => candidate.name === name);
  if (relation !== undefined) return relation;
  throw notFound(`Relation "${name}" is not on resource "${parent.name}"`);
}

function childOf(relation: RelationDef, lookup: ResourceLookup): ResourceDef {
  const child = lookup(relation.resource);
  if (child !== undefined) return child;
  throw notFound(
    `Relation "${relation.name}" targets resource "${relation.resource}" that is not in the config`,
  );
}

export function relatedRequest(
  parent: ResourceDef,
  call: RelatedCall,
  lookup: ResourceLookup,
): RelatedListRequest {
  const relation = relationOf(parent, call.relation);
  return {
    parent,
    parentId: call.parentId,
    relation,
    child: childOf(relation, lookup),
    query: call.query,
    ...withoutUndefined({ signal: call.opts.signal, meta: call.opts.meta }),
  };
}
