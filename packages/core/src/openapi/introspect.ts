import type { GeneratedConfig } from "../config/types.js";
import { AdminError } from "../errors.js";
import type {
  FieldDef,
  OperationDef,
  RelationDef,
  ResourceDef,
  ResourceListing,
} from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { buildField } from "./fields.js";
import { DEFAULT_ENVELOPE_KEY } from "./conventions.js";
import { documentsOf } from "./documents.js";
import { labelFromName } from "../primitives/name.js";
import { foreignKeyPrefix, resourceFor } from "./foreign-key.js";
import { treeShape } from "./tree-rows.js";
import {
  SEARCH_NAMES,
  paramSchema,
  readListCapabilities,
  sortPairOf,
} from "./list-capabilities.js";
import { declaresPaging, listPaging, withPaging } from "./list-paging.js";
import { resolveMapping } from "./mapping.js";
import type { RestQueryMapping } from "./mapping-types.js";
import { itemListOf, withItemOperations } from "./item-operations.js";
import { collectOperations, mergedParams, operationIdOf, requestFields } from "./operations.js";
import type { OperationRoute, RawParam } from "./operations.js";
import { dig, flattenSchema, schemaRefs, stringsOf, terminalRef } from "./refs.js";
import type { Schema } from "./refs.js";
import { withReverseRelations } from "./relations.js";
import {
  discoverCollections,
  pathParams,
  responseSchema,
  singularSegment,
  unwrapEnvelope,
} from "./collections.js";
import type { Collection } from "./collections.js";
import { mergeSurfaces } from "./surfaces.js";
import type { Surfaces } from "./surfaces.js";
import {
  compositeKey,
  IDENTIFIER_NAMES,
  paramField,
  pickIdField,
  routeKey,
  SYNTHETIC_KEY,
} from "./route-keys.js";

interface IntrospectOptions {
  readonly specUrl: string;
  readonly baseUrl: string;
  readonly envelopeKey?: string;
  readonly mapping?: string | Readonly<Record<string, unknown>>;
  readonly onWarning?: (message: string) => void;
}

interface Draft {
  readonly collection: Collection;
  readonly resource: ResourceDef;
  readonly route: OperationRoute;
}

const DEFAULT_MAPPING = "generic";
const UPDATE_METHODS = ["patch", "put", "post"] as const;

interface Context {
  readonly spec: unknown;
  readonly paths: Schema;
  readonly envelopeKey: string;
  readonly mapping: RestQueryMapping;
  readonly resourceNames: string[];
  readonly refResources: Map<string, string>;
  readonly warn: (message: string) => void;
}

function schemaFields(context: Context, schema: unknown): readonly FieldDef[] | undefined {
  const shape = flattenSchema(context.spec, schema);
  const properties = dig(shape, "properties");
  if (!isRecord(properties) || Object.keys(properties).length === 0) return undefined;
  const required = stringsOf(dig(shape, "required"));
  return Object.entries(properties).map(([name, raw]) =>
    buildField(context.spec, name, raw, required, context.resourceNames, context.refResources),
  );
}

function itemOf(context: Context, collection: Collection): Schema | undefined {
  const item = collection.itemPath === undefined ? undefined : context.paths[collection.itemPath];
  return isRecord(item) ? item : undefined;
}

function updateOf(item: Schema | undefined): { method: string; operation: Schema } | undefined {
  for (const method of UPDATE_METHODS) {
    const operation = item?.[method];
    if (isRecord(operation)) return { method, operation };
  }
  return undefined;
}

function paramDescription(operation: unknown, name: string): unknown {
  const params = dig(operation, "parameters");
  if (!Array.isArray(params)) return undefined;
  return params.find((param) => isRecord(param) && param["name"] === name)?.["description"];
}

function itemRouteKey(item: Schema | undefined, param: string | undefined): string | undefined {
  if (item === undefined || param === undefined) return undefined;
  for (const method of ["get", ...UPDATE_METHODS, "delete"]) {
    const key = routeKey(paramDescription(item[method], param) ?? paramDescription(item, param));
    if (key !== undefined) return key;
  }
  return undefined;
}

function listQuery(spec: unknown, pathItem: Schema): readonly RawParam[] {
  const operation = pathItem["get"];
  return mergedParams(spec, pathItem, isRecord(operation) ? operation : {}).filter(
    (param) => param.location === "query",
  );
}

function queryParams(context: Context, collection: Collection): readonly RawParam[] {
  return listQuery(context.spec, collection.pathItem);
}

function declaredQuery(context: Context, collection: Collection): ReadonlySet<string> {
  return new Set(queryParams(context, collection).map((param) => param.name));
}

function maxPageSize(context: Context, collection: Collection, name: string): number | undefined {
  const param = queryParams(context, collection).find((candidate) => candidate.name === name);
  const maximum = param === undefined ? undefined : paramSchema(context.spec, param)["maximum"];
  return typeof maximum === "number" && Number.isInteger(maximum) && maximum > 0
    ? maximum
    : undefined;
}

function listingOf(
  context: Context,
  collection: Collection,
  mapping: RestQueryMapping,
): ResourceListing {
  const { shape } = collection;
  const declared = declaredQuery(context, collection);
  const pageParam =
    mapping.page.kind === "offset" ? mapping.page.pageParam : mapping.page.afterParam;
  const sizeParam =
    mapping.page.kind === "offset" ? mapping.page.perPageParam : mapping.page.firstParam;
  const paged = shape.items === undefined || declared.has(pageParam) || shape.total !== undefined;
  const search =
    mapping.search !== undefined && declared.has(mapping.search.param)
      ? undefined
      : SEARCH_NAMES.find((name) => declared.has(name));
  const sort = sortPairOf(declared, mapping);
  const largest = paged ? maxPageSize(context, collection, sizeParam) : undefined;
  return {
    ...(sort !== undefined && { sort }),
    ...(shape.items !== undefined &&
      shape.items !== mapping.response.itemsPath && { items: shape.items }),
    ...(shape.total !== undefined &&
      shape.total !== mapping.response.totalPath && { total: shape.total }),
    ...(!paged && { paginated: false }),
    ...(paged &&
      declared.has(pageParam) &&
      !declared.has(sizeParam) && { pageSize: "server" as const }),
    ...(search !== undefined && { search }),
    ...(shape.entries === true && { entries: true }),
    ...(largest !== undefined && { maxPageSize: largest }),
  };
}

function identity(
  collection: Collection,
  fields: readonly FieldDef[],
  key: string | undefined,
): { idField: string; key?: readonly string[]; synthetic: boolean } {
  const rows = fields.filter((field) => field.absentFrom?.includes("list") !== true);
  const picked = pickIdField(rows, fields, key);
  if (picked !== undefined) return { idField: picked, synthetic: false };
  const composite = compositeKey(rows);
  const [single] = composite;
  if (composite.length === 1 && single !== undefined && !single.includes("."))
    return { idField: single, synthetic: false };
  if (composite.length > 0) return { idField: SYNTHETIC_KEY, key: composite, synthetic: true };
  return { idField: "id", synthetic: false };
}

function syntheticField(): FieldDef {
  return {
    name: SYNTHETIC_KEY,
    type: "string",
    label: "Key",
    nullable: false,
    readOnly: true,
    required: false,
    sortable: false,
  };
}

function draft(context: Context, collection: Collection): Draft {
  const { spec, warn } = context;
  const name = collection.name;
  const item = itemOf(context, collection);
  const itemGet = isRecord(item?.["get"]) ? item["get"] : undefined;
  const create = isRecord(collection.pathItem["post"]) ? collection.pathItem["post"] : undefined;
  const update = updateOf(item);
  const record =
    itemGet === undefined
      ? undefined
      : unwrapEnvelope(spec, responseSchema(spec, itemGet), context.envelopeKey);
  const surfaces: Surfaces = {
    list: schemaFields(context, collection.shape.rowSchema),
    record: record === undefined ? undefined : schemaFields(context, record),
    create:
      create === undefined
        ? undefined
        : requestFields(spec, create, context.resourceNames, context.refResources),
    update:
      update === undefined
        ? undefined
        : requestFields(spec, update.operation, context.resourceNames, context.refResources),
  };
  const merged = mergeSurfaces(surfaces);
  const paging = listPaging(
    declaredQuery(context, collection),
    context.mapping,
    collection.shape.nextCursor,
  );
  const mapping = withPaging(context.mapping, paging);
  const { search, fields, ignored } = readListCapabilities(
    spec,
    collection.pathItem,
    merged,
    mapping,
  );
  const key = itemRouteKey(item, collection.itemParam);
  const nested = collection.parent !== undefined;
  const own = identity(collection, fields, key);
  const parentKeys =
    nested && itemGet !== undefined && !own.synthetic
      ? pathParams(collection.path).map((param) =>
          paramField(param, paramDescription(collection.pathItem["get"], param), fields),
        )
      : [];
  const routed = parentKeys.length > 0 && parentKeys.every((name) => name !== undefined);
  const id = routed
    ? {
        idField: SYNTHETIC_KEY,
        key: [...(parentKeys as string[]), own.idField],
        synthetic: true,
      }
    : own;
  const shaped = treeShape(name, fields, own.idField);
  const listing = {
    ...listingOf(context, collection, mapping),
    ...paging,
    ...(shaped !== undefined && { tree: shaped.tree }),
    ...(ignored.length > 0 && { ignored }),
  };
  const ownFields = shaped?.fields ?? fields;
  if (ignored.length > 0)
    warn(
      ignored.length === 1
        ? `GET ${collection.path}: list parameter "${ignored.join("")}" matches no field; the admin leaves it unset (add a filter field in an override to use it)`
        : `GET ${collection.path}: list parameters ${ignored.map((n) => `"${n}"`).join(", ")} match no field; the admin leaves them unset (add filter fields in an override to use them)`,
    );
  if (surfaces.list === undefined && surfaces.record === undefined)
    warn(
      `GET ${collection.path}: rows have no schema; declare the fields of "${name}" in an override`,
    );
  if (id.synthetic)
    warn(`${name}: rows have no id; records are keyed by ${(id.key ?? []).join(" + ")}`);
  const resource: ResourceDef = {
    name,
    label: labelFromName(nested ? collection.segment : name),
    path: collection.path,
    origin: "openapi",
    ...((search === true || listing.search !== undefined) && { search: true }),
    ...(search === false && listing.search === undefined && { search: false }),
    ...(Object.keys(listing).length > 0 && { listing }),
    idField: id.idField,
    ...(id.key !== undefined && { key: id.key }),
    fields: id.synthetic ? [...ownFields, syntheticField()] : ownFields,
    ...(update !== undefined &&
      update.method !== "put" &&
      !nested && {
        writes: {
          update: {
            operation: operationIdOf(update.operation, update.method, collection.itemPath ?? ""),
            ...(update.method === "patch" && { partial: true }),
          },
        },
      }),
    operations: {
      list: !nested,
      get: itemGet !== undefined && (nested ? routed : !id.synthetic),
      create: !nested && create !== undefined,
      update: !nested && update !== undefined,
      delete: !nested && isRecord(item?.["delete"]),
    },
  };
  return {
    collection,
    resource,
    route: {
      name,
      path: collection.path,
      ...(collection.itemParam !== undefined && { itemParam: collection.itemParam }),
      idField: id.idField,
      fields,
    },
  };
}

function parentKey(parent: Collection, param: string, fields: readonly FieldDef[]): string {
  if (!fields.some((field) => field.name === param)) return param;
  const name = singularSegment(parent);
  return fields.some((field) => field.name.includes("_"))
    ? `${name}_id`
    : `${name.replaceAll(/_(\w)/gu, (_, letter: string) => letter.toUpperCase())}Id`;
}

function nestedRelations(drafts: readonly Draft[]): Map<string, RelationDef[]> {
  const relations = new Map<string, RelationDef[]>();
  for (const { collection, resource } of drafts) {
    const parent = collection.parent;
    if (parent?.itemParam === undefined) continue;
    const list = collection.pathItem["get"];
    const description = paramDescription(list, parent.itemParam);
    const foreignKey =
      paramField(parent.itemParam, description, resource.fields) ??
      parentKey(parent, parent.itemParam, resource.fields);
    const owner = drafts.find((candidate) => candidate.resource.name === parent.name)?.resource;
    const param =
      owner === undefined
        ? undefined
        : paramField(parent.itemParam, paramDescription(list, parent.itemParam), owner.fields);
    const relation: RelationDef = {
      name: collection.segment,
      label: labelFromName(collection.segment),
      resource: resource.name,
      foreignKey,
      kind: "hasMany",
      operationId: operationIdOf(list, "get", collection.path),
      ...(param !== undefined && param !== owner?.idField && { param }),
    };
    relations.set(parent.name, [...(relations.get(parent.name) ?? []), relation]);
  }
  return relations;
}

const KEY_SUFFIX = /^(.+)_(slug|key|uuid|code)$/;

function withRelationKeys(resources: readonly ResourceDef[]): ResourceDef[] {
  const byName = new Map(resources.map((resource) => [resource.name, resource]));
  const names = [...byName.keys()];
  const keyed = (field: FieldDef): FieldDef => {
    const relation = field.relation;
    if (relation !== undefined && "resource" in relation && relation.embedding === "id") {
      const target = byName.get(relation.resource);
      const key = foreignKeyPrefix(field.name) === undefined ? undefined : "id";
      return target === undefined || key === undefined || target.idField === key
        ? field
        : { ...field, relation: { ...relation, key } };
    }
    const match = field.type === "string" ? KEY_SUFFIX.exec(field.name) : null;
    const resource = match?.[1] === undefined ? undefined : resourceFor(match[1], names);
    const target = resource === undefined ? undefined : byName.get(resource);
    if (target === undefined || match?.[2] === undefined) return field;
    const key = match[2];
    return {
      ...field,
      type: "relation",
      relation: {
        resource: target.name,
        kind: "belongsTo",
        embedding: "id",
        ...(target.idField !== key && { key }),
      },
    };
  };
  return resources.map((resource) => ({ ...resource, fields: resource.fields.map(keyed) }));
}

function withNested(resource: ResourceDef, nested: readonly RelationDef[]): ResourceDef {
  if (nested.length === 0) return resource;
  const known = resource.relations ?? [];
  const extra = nested.filter((relation) => !known.some((r) => r.resource === relation.resource));
  const relations = known.map((relation) => {
    const twin = nested.find((candidate) => candidate.resource === relation.resource);
    return twin?.operationId === undefined || relation.operationId !== undefined
      ? relation
      : { ...relation, operationId: twin.operationId };
  });
  return { ...resource, relations: [...relations, ...extra] };
}

const REPORT_NAME =
  /(?:^|-)(?:stats|statistics|metrics|analytics|reports?|funnel|leaderboard|overview|summary|counts?)$/;
const PLAIN_IDS = new Set([...IDENTIFIER_NAMES, SYNTHETIC_KEY]);

function isReport(resource: ResourceDef, operations: readonly OperationDef[]): boolean {
  const { list, get, create, update, delete: remove } = resource.operations;
  if (!list || get || create || update || remove) return false;
  if (resource.path.includes("{")) return false;
  if (operations.some((op) => op.resource === resource.name && op.method !== "get")) return false;
  const ownId = resource.fields.some((field) => field.name === "id");
  return REPORT_NAME.test(resource.name) || (!ownId && !PLAIN_IDS.has(resource.idField));
}

export function introspectOpenApi(spec: unknown, opts: IntrospectOptions): GeneratedConfig {
  const version = dig(spec, "openapi");
  const paths = dig(spec, "paths");
  if (typeof version !== "string" || !version.startsWith("3.") || !isRecord(paths)) {
    throw new AdminError("server", "Document is not an openapi 3.x specification");
  }
  const envelopeKey = opts.envelopeKey ?? DEFAULT_ENVELOPE_KEY;
  const mapping = resolveMapping(opts.mapping ?? DEFAULT_MAPPING);
  const warn = opts.onWarning ?? (() => undefined);
  const { collections, skipped } = discoverCollections(spec, paths, envelopeKey, (pathItem) =>
    declaresPaging(new Set(listQuery(spec, pathItem).map((param) => param.name)), mapping),
  );
  skipped.forEach((message) => warn(message));
  const refResources = new Map<string, string>();
  for (const collection of collections) {
    const item =
      collection.itemPath === undefined ? undefined : dig(paths, collection.itemPath, "get");
    const record = isRecord(item)
      ? unwrapEnvelope(spec, responseSchema(spec, item), envelopeKey)
      : undefined;
    for (const ref of [...schemaRefs(collection.shape.rowSchema), ...schemaRefs(record)]) {
      const terminal = terminalRef(spec, ref);
      if (!refResources.has(terminal)) refResources.set(terminal, collection.name);
    }
  }
  const context: Context = {
    spec,
    paths,
    envelopeKey,
    mapping,
    resourceNames: collections.map((c) => c.name),
    refResources,
    warn,
  };
  const drafts = collections.map((collection) => draft(context, collection));
  const resources = withRelationKeys(drafts.map((d) => d.resource)).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const operations = collectOperations(
    spec,
    drafts.map((d) => d.route),
    refResources,
    warn,
    (path) => itemListOf(resources, path) !== undefined,
  );
  const nested = nestedRelations(drafts);
  const reports = new Set(
    resources.filter((resource) => isReport(resource, operations)).map((r) => r.name),
  );
  return {
    version: 1,
    dataSource: { kind: "openapi", specUrl: opts.specUrl, baseUrl: opts.baseUrl },
    resources: withReverseRelations(withItemOperations(resources, operations), operations).map(
      (resource) => ({
        ...withNested(resource, nested.get(resource.name) ?? []),
        ...(reports.has(resource.name) && { kind: "report" as const }),
      }),
    ),
    operations,
    documents: documentsOf(spec, operations, envelopeKey),
  };
}
