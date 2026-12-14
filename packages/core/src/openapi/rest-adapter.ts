import { flattenTree } from "./tree-rows.js";
import { getProperty } from "dot-prop";
import { isPromise } from "es-toolkit";
import { FILTER_OPS } from "../model/index.js";
import type { Id, ListResult, Page, Query, ResourceDef, ResourceListing } from "../model/index.js";
import type { AdapterCapabilities, AdapterRequestOptions, DataAdapter } from "../adapter/types.js";
import type { ResolvedConfig } from "../config/types.js";
import { AdminError } from "../errors.js";
import { abortError } from "../internal/abort-error.js";
import { createHttpTransport, responseBody } from "../transport/http.js";
import { copyAdminError } from "../internal/copy-admin-error.js";
import { beforeSending } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import { nestedMember, recordKey } from "../internal/record-key.js";
import {
  aggregateCapabilities,
  aggregateOperation,
  aggregateUrl,
  parseBuckets,
} from "./aggregate.js";
import { deleteMany, updateMany } from "./bulk.js";
import type { BulkContext } from "./bulk.js";
import { bulkMode } from "../operations/native-bulk.js";
import { capabilitiesFor } from "./capabilities.js";
import { withPaging } from "./list-paging.js";
import { deliveryForStatus, toAdminError } from "./errors.js";
import { headerPagination } from "./header-pagination.js";
import { getMany } from "./get-many.js";
import { mappingDiagnostics } from "./mapping-fit.js";
import { parseResourceList } from "./resource-list.js";
import { listRelatedRest } from "./related.js";
import { buildInvokeUrl } from "./invoke-url.js";
import { encodeInvokeBody, encodeWrite, writeSettings } from "./request-body.js";
import type { RequestBody } from "./request-body.js";
import { readRequestMeta, replaceQuery } from "./request-meta.js";
import { assertRequiredParams } from "./required-params.js";
import { buildSearchParams, parseListResponse, resolveMapping } from "./mapping.js";
import type {
  ErrorFormatOverrides,
  ItemEnvelope,
  RestQueryMapping,
  RestValidateOnly,
} from "./mapping-types.js";
import {
  isConfirmed,
  resolveValidateOnly,
  unconfirmedValidation,
  validateOnlyParts,
} from "./validate-only.js";
import type { StaticAuth } from "../transport/auth.js";

type RestAdapterConfig<N extends string> = Pick<
  ResolvedConfig<N>,
  "dataSource" | "operations" | "resources"
>;

type RequestValues = Readonly<Record<string, string>>;

interface ResourceOptions extends Partial<
  Pick<AdapterCapabilities, "filterOps" | "search" | "cursor" | "total">
> {
  readonly mapping?: string | RestQueryMapping;
  readonly listParams?: (
    query: Query,
  ) => URLSearchParams | Readonly<Record<string, string | readonly string[]>>;
  readonly list?: (
    body: unknown,
    headers: Headers,
  ) => Omit<ListResult, "items"> & { readonly items: readonly unknown[] };
  readonly decode?: (raw: unknown) => Record<string, unknown>;
  readonly encode?: (
    record: Readonly<Record<string, unknown>>,
    mode: "create" | "update",
  ) => unknown;
}

export interface RestAdapterOptions<N extends string = string> {
  readonly mapping?: string | RestQueryMapping;
  readonly validateOnly?: string | RestValidateOnly;
  readonly resources?: Readonly<Partial<Record<N, ResourceOptions>>>;
  readonly fetch?: typeof fetch;
  readonly headers?: () => RequestValues | Promise<RequestValues>;
  readonly query?: () => RequestValues | Promise<RequestValues>;
  readonly credentials?: NonNullable<RequestInit["credentials"]>;
  readonly recover?: (error: AdminError) => Promise<boolean>;
  readonly auth?: StaticAuth;
  readonly warn?: (message: string) => void;
}

const DELETE_OK = new Set([200, 202, 204]);
const WRITE_METHODS = { create: "POST", update: "PUT" } as const;
const ROOT_ITEMS = "";
const ENTRY_KEY = "key";

function keyedRows(body: unknown): unknown {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return body;
  return Object.entries(body).map(([key, value]: [string, unknown]) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? { [ENTRY_KEY]: key, ...value }
      : { [ENTRY_KEY]: key, value },
  );
}

function listMeta(
  body: unknown,
  listing: ResourceListing | undefined,
): Readonly<Record<string, unknown>> | undefined {
  if (listing?.meta === undefined) return undefined;
  return Object.fromEntries(
    Object.entries(listing.meta).flatMap(([name, path]) => {
      const value: unknown = getProperty(body, path);
      return value === undefined ? [] : [[name, value]];
    }),
  );
}

function namedSort(resource: ResourceDef, query: Query): string | undefined {
  const [first] = query.sort;
  return resource.listing?.sortOptions?.some((option) => option.value === first?.field) === true
    ? first?.field
    : undefined;
}

function withListing(
  base: RestQueryMapping,
  listing: ResourceListing | undefined,
): RestQueryMapping {
  if (listing === undefined) return base;
  const paged = withPaging(base, listing);
  return {
    ...paged,
    ...(listing.search !== undefined && { search: { param: listing.search } }),
    ...(listing.sort !== undefined && {
      sort:
        listing.sort.directionParam === undefined
          ? { param: listing.sort.param, descPrefix: "", separator: base.sort.separator }
          : { ...base.sort, ...listing.sort },
    }),
    ...(listing.filterList !== undefined && { filterList: listing.filterList }),
    response: {
      ...paged.response,
      ...(listing.items !== undefined &&
        listing.items !== ROOT_ITEMS && { itemsPath: listing.items }),
      ...(listing.total !== undefined && { totalPath: listing.total }),
    },
  };
}

function pageParams(mapping: RestQueryMapping): readonly string[] {
  return mapping.page.kind === "offset"
    ? [mapping.page.pageParam, mapping.page.perPageParam]
    : [mapping.page.afterParam, mapping.page.firstParam];
}

function withoutPaging(
  params: URLSearchParams,
  mapping: RestQueryMapping,
  listing: ResourceListing | undefined,
): URLSearchParams {
  if (listing?.paginated === false) for (const name of pageParams(mapping)) params.delete(name);
  if (listing?.pageSize === "server")
    params.delete(
      mapping.page.kind === "offset" ? mapping.page.perPageParam : mapping.page.firstParam,
    );
  return params;
}

const LISTED_FILTER_OPS: readonly string[] = ["eq", "in", "neq", "notIn"];

function withDeclaredOps(
  resource: ResourceDef,
  ops: AdapterCapabilities["filterOps"],
): AdapterCapabilities["filterOps"] {
  const declared = new Set([
    ...resource.fields.flatMap((field) => Object.keys(field.filterParams ?? {})),
    ...(resource.listing?.filterList === undefined ? [] : LISTED_FILTER_OPS),
  ]);
  if (declared.size === 0) return ops;
  return FILTER_OPS.filter((op) => (ops ?? []).includes(op) || declared.has(op));
}

interface ParentPart {
  readonly path: string;
  readonly id: Id;
}

function withSyntheticKey(
  resource: ResourceDef,
  row: Record<string, unknown>,
  parent: ParentPart | undefined,
): Record<string, unknown> {
  const key = resource.key;
  if (key === undefined || key.includes(resource.idField)) return row;
  if (key.length < 2 && !key.some((name) => name.includes("."))) return row;
  if (row[resource.idField] !== undefined) return row;
  const parts = key.map(
    (name) => getProperty(row, name) ?? (name === parent?.path ? parent.id : null),
  );
  return { ...row, [resource.idField]: JSON.stringify(parts) };
}

function unwrapItem(
  body: unknown,
  envelope: ItemEnvelope | undefined,
  customDecoder = false,
): unknown {
  if (!isRecord(body)) {
    if (customDecoder) return body;
    throw new AdminError("server", "Response is not a JSON object", { delivery: "sent" });
  }
  if (!envelope) return body;
  const data = Object.hasOwn(body, envelope.key) ? body[envelope.key] : undefined;
  const wrapperKeys = new Set([envelope.key, ...envelope.siblings]);
  if (
    Object.hasOwn(body, envelope.key) &&
    (customDecoder || isRecord(data)) &&
    Object.keys(body).every((k) => wrapperKeys.has(k))
  )
    return data;
  return body;
}

async function failure(
  res: Response,
  signal: AbortSignal | undefined,
  format: ErrorFormatOverrides,
): Promise<AdminError> {
  const error = await toAdminError(res, format);
  return signal?.aborted ? abortError(signal, deliveryForStatus(res.status)) : error;
}

interface OutgoingRequest {
  method: string;
  url: string;
  body?: RequestBody;
  contentType?: string;
  signal?: AbortSignal;
  headers?: Readonly<Record<string, string>>;
  metaHeaders?: Readonly<Record<string, string>>;
  markerHeaders?: Readonly<Record<string, string>>;
  errorFormat?: ErrorFormatOverrides;
  onUploadProgress?: (loaded: number, total: number) => void;
}

interface WriteRequest {
  resource: ResourceDef;
  mode: "create" | "update";
  method?: string;
  url: string;
  data: Record<string, unknown>;
  signal?: AbortSignal;
  metaHeaders?: Readonly<Record<string, string>>;
  onUploadProgress?: (loaded: number, total: number) => void;
}

interface Target {
  url: string;
  signal?: AbortSignal;
  metaHeaders: Readonly<Record<string, string>>;
  onUploadProgress?: (loaded: number, total: number) => void;
}

function targetFor(url: string, call: AdapterRequestOptions | undefined): Target {
  return beforeSending(() => {
    const meta = readRequestMeta(call?.meta);
    return {
      url: replaceQuery(url, meta.query),
      signal: call?.signal,
      metaHeaders: meta.headers,
      ...(call?.onUploadProgress !== undefined && { onUploadProgress: call.onUploadProgress }),
    };
  });
}

type Adapter = Required<Omit<DataAdapter, "permissions">>;
type Operations = RestAdapterConfig<string>["operations"];

interface Lookup {
  readonly mapping: RestQueryMapping;
  readonly resourceMappings: ReadonlyMap<string, RestQueryMapping>;
  readonly mappingFor: (resource: ResourceDef) => RestQueryMapping;
  readonly hooksFor: (resource: ResourceDef) => ResourceOptions | undefined;
  readonly fanoutFor: (resource: ResourceDef) => boolean;
}

function resourceLookup(
  names: readonly string[],
  mapping: RestQueryMapping,
  resourceSettings: Readonly<Partial<Record<string, ResourceOptions>>>,
): Lookup {
  const resourceNames = new Set<string>(names);
  for (const name of Object.keys(resourceSettings)) {
    if (!resourceNames.has(name))
      throw new AdminError("server", `Unknown resource in RestAdapterOptions.resources: "${name}"`);
  }
  const resourceMappings = new Map(
    Object.entries(resourceSettings).flatMap(([name, settings]) =>
      settings === undefined
        ? []
        : [
            [
              name,
              settings.mapping === undefined ? mapping : resolveMapping(settings.mapping),
            ] as const,
          ],
    ),
  );
  const listingMappings = new Map<string, RestQueryMapping>();
  const mappingFor = (resource: ResourceDef) => {
    const explicit = resourceMappings.get(resource.name);
    if (explicit !== undefined) return explicit;
    const cached = listingMappings.get(resource.name);
    if (cached !== undefined) return cached;
    const derived = withListing(mapping, resource.listing);
    listingMappings.set(resource.name, derived);
    return derived;
  };
  const hooksFor = (resource: ResourceDef) =>
    Object.hasOwn(resourceSettings, resource.name) ? resourceSettings[resource.name] : undefined;
  const fanoutFor = (resource: ResourceDef) => {
    const settings = hooksFor(resource);
    const declared =
      resource.listing?.paginated === false
        ? undefined
        : resource.fields.find((field) => field.name === resource.idField)?.filterOps;
    return (
      settings?.listParams !== undefined ||
      settings?.filterOps?.includes("in") === false ||
      declared?.includes("in") === false
    );
  };
  return { mapping, resourceMappings, mappingFor, hooksFor, fanoutFor };
}

function listQueries(
  { mappingFor, hooksFor }: Lookup,
  warn: ((message: string) => void) | undefined,
): (resource: ResourceDef, query: Query) => URLSearchParams {
  const warned = new Set<string>();
  function checkSort(resource: ResourceDef, query: Query, params: URLSearchParams) {
    if (query.sort.length === 0) return;
    if ([...params].some(([key, value]) => /sort|order/i.test(key) && value !== "")) return;
    const fields = query.sort.map((sort) => sort.field).join(", ");
    const key = `${resource.name}:${fields}`;
    if (warned.has(key)) return;
    warned.add(key);
    (warn ?? globalThis.console?.warn)?.(
      `Sorting ${resource.name} by ${fields} was requested, but its listParams sent no sort parameter, so the backend uses its default order. Map these fields in listParams or mark them sortable: false.`,
    );
  }

  function queryFor(resource: ResourceDef, query: Query): URLSearchParams {
    return beforeSending(() => {
      const custom = hooksFor(resource)?.listParams?.(query);
      if (isPromise(custom)) {
        void custom.catch(() => undefined);
        throw new AdminError("server", "Resource list parameter hooks must be synchronous");
      }
      if (custom === undefined) {
        const mapping = mappingFor(resource);
        const named = namedSort(resource, query);
        const params = buildSearchParams(
          named === undefined ? query : { ...query, sort: [] },
          mapping,
          resource.fields,
        );
        if (named !== undefined) params.set(mapping.sort.param, named);
        return withoutPaging(params, mapping, resource.listing);
      }
      const params = custom instanceof URLSearchParams ? custom : new URLSearchParams();
      if (!(custom instanceof URLSearchParams))
        for (const [key, value] of Object.entries(custom)) {
          for (const item of typeof value === "string" ? [value] : value) params.append(key, item);
        }
      checkSort(resource, query, params);
      return params;
    });
  }
  return queryFor;
}

function recordCodec({ mappingFor, hooksFor }: Lookup) {
  function decodeRecord(
    resource: ResourceDef,
    raw: unknown,
    parent?: ParentPart,
  ): Record<string, unknown> {
    try {
      const decode = hooksFor(resource)?.decode;
      const decoded = decode === undefined ? raw : decode(raw);
      if (isPromise(decoded)) {
        void decoded.catch(() => undefined);
        throw new Error("Resource decoders must be synchronous");
      }
      if (!isRecord(decoded)) throw new Error("Decoded record must be an object");
      return withSyntheticKey(resource, decoded, parent);
    } catch (cause) {
      throw new AdminError("server", `Failed to decode a record for "${resource.name}"`, {
        cause,
        delivery: "sent",
      });
    }
  }

  const item = (resource: ResourceDef, raw: unknown) =>
    decodeRecord(
      resource,
      unwrapItem(
        raw,
        mappingFor(resource).response.itemEnvelope,
        hooksFor(resource)?.decode !== undefined,
      ),
    );

  function encodedData(
    resource: ResourceDef,
    data: Record<string, unknown>,
    mode: "create" | "update",
  ): unknown {
    const encode = hooksFor(resource)?.encode;
    return beforeSending(() => {
      const value = encode === undefined ? data : encode(data, mode);
      if (isPromise(value)) {
        void value.catch(() => undefined);
        throw new AdminError("server", "Resource encoders must be synchronous");
      }
      return value;
    });
  }

  const encodeRecord = (
    resource: ResourceDef,
    data: Record<string, unknown>,
    mode: "create" | "update",
    method: string = WRITE_METHODS[mode],
  ) =>
    beforeSending(() =>
      encodeWrite(method, encodedData(resource, data, mode), writeSettings(mappingFor(resource))),
    );
  return { decodeRecord, item, encodedData, encodeRecord };
}

type Codec = ReturnType<typeof recordCodec>;

function restSender(
  transport: ReturnType<typeof createHttpTransport>,
  errorFormat: ErrorFormatOverrides,
  { mappingFor }: Lookup,
  { encodeRecord }: Codec,
) {
  function sendResponse(req: OutgoingRequest): Promise<{ body: unknown; headers: Headers }> {
    return transport.execute(req, async (res) => {
      if (!res.ok) throw await failure(res, req.signal, req.errorFormat ?? errorFormat);
      return { body: await responseBody(res), headers: res.headers };
    });
  }

  async function send(req: OutgoingRequest): Promise<unknown> {
    return (await sendResponse(req)).body;
  }

  function sendUnsaved(req: OutgoingRequest, settings: RestValidateOnly): Promise<void> {
    return transport.execute(req, async (res) => {
      if (!res.ok) throw await failure(res, req.signal, req.errorFormat ?? errorFormat);
      await res.body?.cancel().catch(() => undefined);
      if (!isConfirmed(settings, res.headers)) throw unconfirmedValidation(res.status);
    });
  }

  const sendWrite = (write: WriteRequest): Promise<unknown> => {
    const encoded = encodeRecord(write.resource, write.data, write.mode, write.method);
    return send({
      ...encoded,
      errorFormat: mappingFor(write.resource).errors ?? {},
      url: write.url,
      signal: write.signal,
      metaHeaders: write.metaHeaders,
      ...(write.onUploadProgress !== undefined && { onUploadProgress: write.onUploadProgress }),
    });
  };
  return { sendResponse, send, sendUnsaved, sendWrite };
}

type Sender = ReturnType<typeof restSender>;

function restRoutes(baseUrl: string, operations: Operations) {
  const collection = (r: ResourceDef) => baseUrl + r.path;
  const member = (r: ResourceDef, id: Id) =>
    beforeSending(() => {
      const nested = nestedMember(r.path, id);
      return nested === undefined
        ? `${collection(r)}/${encodeURIComponent(recordKey(id))}`
        : baseUrl + nested;
    });

  const updateRoute = (r: ResourceDef, id: Id): { url: string; method: string } => {
    const route = r.writes?.update;
    const op = route && operations.find((candidate) => candidate.id === route.operation);
    if (op === undefined) return { url: member(r, id), method: WRITE_METHODS.update };
    const path = Object.fromEntries(
      op.params.filter((param) => param.in === "path").map((param) => [param.name, id]),
    );
    return {
      url: beforeSending(() => baseUrl + buildInvokeUrl(op, { path })),
      method: op.method.toUpperCase(),
    };
  };

  const requiredUpdateRoute = (r: ResourceDef, id: Id | undefined) => {
    if (id !== undefined) return updateRoute(r, id);
    throw new AdminError("server", `Validating an update on "${r.name}" needs a record id`, {
      delivery: "notSent",
    });
  };
  return { collection, member, updateRoute, requiredUpdateRoute };
}

function listReader(
  { mappingFor, hooksFor }: Lookup,
  { sendResponse }: Sender,
  { decodeRecord }: Codec,
) {
  return async function readList(
    r: ResourceDef,
    request: OutgoingRequest,
    page: Page,
    parent?: ParentPart,
  ) {
    const { body, headers } = await sendResponse({
      ...request,
      errorFormat: mappingFor(r).errors ?? {},
    });
    try {
      const list = hooksFor(r)?.list;
      const result =
        list !== undefined
          ? parseResourceList(list(body, headers))
          : r.listing?.items === ROOT_ITEMS
            ? parseResourceList({ items: r.listing.entries === true ? keyedRows(body) : body })
            : {
                ...parseListResponse(body, mappingFor(r)),
                ...headerPagination(headers, mappingFor(r), page),
              };
      const tree = r.listing?.tree;
      const raws = tree === undefined ? result.items : flattenTree(result.items, tree, r.idField);
      const whole =
        list === undefined && r.listing?.paginated === false && result.total === undefined;
      const meta = list === undefined ? listMeta(body, r.listing) : undefined;
      return {
        ...result,
        ...(whole && { total: raws.length }),
        ...(tree !== undefined && result.total !== undefined && { total: raws.length }),
        ...(meta !== undefined && { meta }),
        items: raws.map((raw) => decodeRecord(r, raw, parent)),
      };
    } catch (cause) {
      if (cause instanceof AdminError) throw copyAdminError(cause, { delivery: "sent" });
      throw new AdminError("server", "Failed to read list response", { cause, delivery: "sent" });
    }
  };
}

interface RestParts {
  readonly lookup: Lookup;
  readonly codec: Codec;
  readonly sender: Sender;
  readonly routes: ReturnType<typeof restRoutes>;
  readonly queryFor: (resource: ResourceDef, query: Query) => URLSearchParams;
  readonly readList: ReturnType<typeof listReader>;
  readonly transport: ReturnType<typeof createHttpTransport>;
  readonly operations: Operations;
  readonly baseUrl: string;
  readonly validateOnly: ReturnType<typeof resolveValidateOnly>;
  readonly bulkContext: (resource: ResourceDef) => BulkContext;
  readonly self: () => Adapter;
}

function readMethods(
  parts: RestParts,
): Pick<
  Adapter,
  "diagnostics" | "capabilities" | "list" | "get" | "getMany" | "aggregate" | "listRelated"
> {
  const { lookup, codec, sender, routes, queryFor, readList, operations, baseUrl } = parts;
  const { mappingFor, hooksFor, fanoutFor } = lookup;
  const { validateOnly, self } = parts;
  const { item } = codec;
  const { send } = sender;
  const { collection, member } = routes;
  return {
    diagnostics: (r) =>
      hooksFor(r)?.listParams === undefined
        ? mappingDiagnostics(r, operations, mappingFor(r), validateOnly)
        : [],
    capabilities: (r) => {
      const settings = hooksFor(r);
      const custom = settings?.listParams !== undefined;
      const inferred = capabilitiesFor(
        mappingFor(r),
        bulkMode(r, operations),
        validateOnly !== undefined,
      );
      return {
        ...inferred,
        search: settings?.search ?? (custom ? false : inferred.search),
        cursor:
          settings?.cursor ?? (custom || r.listing?.paginated === false ? false : inferred.cursor),
        total:
          settings?.total ??
          (custom ? false : r.listing?.paginated === false ? true : inferred.total),
        filterOps: settings?.filterOps ?? (custom ? [] : withDeclaredOps(r, inferred.filterOps)),
        ...(fanoutFor(r) && { getMany: "fanout" }),
        ...(custom && { selectAllMatching: false }),
        ...aggregateCapabilities(aggregateOperation(r, operations)),
      };
    },
    async list(r, q, call) {
      const params = queryFor(r, q).toString();
      const url = params === "" ? collection(r) : `${collection(r)}?${params}`;
      return readList(r, { method: "GET", ...targetFor(url, call) }, q.page);
    },
    async get(r, id, call) {
      const body = await send({
        method: "GET",
        errorFormat: mappingFor(r).errors ?? {},
        ...targetFor(member(r, id), call),
      });
      if (body === undefined) throw new AdminError("server", "Response body is empty");
      return item(r, body);
    },
    getMany: (r, ids, call) =>
      getMany({ reader: self(), mapping: mappingFor(r), fanout: fanoutFor(r) }, r, ids, call),
    async aggregate(r, request, call) {
      const url = beforeSending(() => {
        const op = aggregateOperation(r, operations);
        if (op === undefined) {
          throw new AdminError("unsupported", `"${r.name}" has no aggregate endpoint`);
        }
        return baseUrl + aggregateUrl(op, request, mappingFor(r), r.fields);
      });
      const body = await send({
        method: "GET",
        errorFormat: mappingFor(r).errors ?? {},
        ...targetFor(url, call),
      });
      return parseBuckets(body, mappingFor(r));
    },
    listRelated: (request) =>
      listRelatedRest(
        {
          adapter: self(),
          mapping: mappingFor(request.child),
          operations,
          query: (query) => queryFor(request.child, query),
          read: (operation, input, call) => {
            beforeSending(() => assertRequiredParams(operation, input));
            return readList(
              request.child,
              { method: "GET", ...targetFor(baseUrl + buildInvokeUrl(operation, input), call) },
              request.query.page,
              request.parent.path.includes("{")
                ? undefined
                : { path: request.relation.foreignKey, id: request.parentId },
            );
          },
        },
        request,
      ),
  };
}

function writeMethods(
  parts: RestParts,
): Pick<
  Adapter,
  "create" | "update" | "delete" | "updateMany" | "deleteMany" | "invoke" | "validate"
> {
  const { lookup, codec, sender, routes, transport, baseUrl, validateOnly, bulkContext } = parts;
  const { mapping, mappingFor, resourceMappings } = lookup;
  const { item, encodeRecord } = codec;
  const { send, sendUnsaved, sendWrite } = sender;
  const { collection, member, updateRoute, requiredUpdateRoute } = routes;
  return {
    async create(r, data, call) {
      const target = targetFor(collection(r), call);
      const body = await sendWrite({ resource: r, mode: "create", data, ...target });
      return body === undefined ? data : item(r, body);
    },
    async update(r, id, data, call) {
      const route = updateRoute(r, id);
      const target = targetFor(route.url, call);
      const body = await sendWrite({
        resource: r,
        mode: "update",
        method: route.method,
        data,
        ...target,
      });
      return body === undefined ? { ...data, [r.idField]: id } : item(r, body);
    },
    async delete(r, id, call) {
      const target = targetFor(member(r, id), call);
      await transport.execute({ method: "DELETE", ...target }, async (res) => {
        if (!DELETE_OK.has(res.status))
          throw await failure(res, call?.signal, mappingFor(r).errors ?? {});
        await res.body?.cancel().catch(() => undefined);
      });
    },
    updateMany: (r, selection, data, call) => updateMany(bulkContext(r), r, selection, data, call),
    deleteMany: (r, selection, call) => deleteMany(bulkContext(r), r, selection, call),
    async invoke(op, input = {}, call) {
      const operationMapping =
        (op.resource === undefined ? undefined : resourceMappings.get(op.resource)) ?? mapping;
      const method = op.method.toUpperCase();
      const target = beforeSending(() => {
        if (input.body !== undefined && (method === "GET" || method === "DELETE")) {
          throw new AdminError("server", `${method} operations cannot have a body`);
        }
        assertRequiredParams(op, input);
        return {
          ...targetFor(baseUrl + buildInvokeUrl(op, input, operationMapping.filter), call),
          headers: input.headers,
          errorFormat: operationMapping.errors ?? {},
        };
      });
      if (input.body === undefined) return send({ ...target, method });
      const encoded = beforeSending(() =>
        encodeInvokeBody(op, input.body, writeSettings(operationMapping)),
      );
      return send({ ...target, ...encoded, headers: { ...target.headers, ...encoded.headers } });
    },
    async validate(r, { mode, id, data, fields }, call) {
      if (validateOnly === undefined) {
        throw new AdminError("unsupported", `Validate-only on "${r.name}" is not configured`, {
          delivery: "notSent",
        });
      }
      const parts = validateOnlyParts(validateOnly, fields);
      const route =
        mode === "create"
          ? { url: collection(r), method: WRITE_METHODS.create }
          : requiredUpdateRoute(r, id);
      const target = targetFor(route.url, call);
      const encoded = encodeRecord(r, data, mode, route.method);
      await sendUnsaved(
        {
          ...target,
          ...encoded,
          url: replaceQuery(target.url, parts.query),
          markerHeaders: parts.headers,
          errorFormat: mappingFor(r).errors ?? {},
        },
        validateOnly,
      );
    },
  };
}

export function createRestAdapter<N extends string>(
  config: RestAdapterConfig<N>,
  opts: RestAdapterOptions<NoInfer<N>> = {},
): Required<Omit<DataAdapter, "permissions">> {
  const mapping = resolveMapping(opts.mapping ?? "generic");
  const transport = createHttpTransport(opts);
  const { operations } = config;
  const baseUrl = config.dataSource.baseUrl.replace(/\/+$/, "");
  const validateOnly = resolveValidateOnly(opts.validateOnly);
  const resourceSettings: Readonly<Partial<Record<string, ResourceOptions>>> = opts.resources ?? {};
  const lookup = resourceLookup(
    config.resources.map((resource) => resource.name),
    mapping,
    resourceSettings,
  );
  const codec = recordCodec(lookup);
  const sender = restSender(transport, mapping.errors ?? {}, lookup, codec);
  const parts: RestParts = {
    lookup,
    codec,
    sender,
    routes: restRoutes(baseUrl, operations),
    queryFor: listQueries(lookup, opts.warn),
    readList: listReader(lookup, sender, codec),
    transport,
    operations,
    baseUrl,
    validateOnly,
    bulkContext: (r) => ({
      adapter,
      mapping: lookup.mappingFor(r),
      operations,
      encodeUpdate: (data) => codec.encodedData(r, data, "update"),
      selectAllMatching: lookup.hooksFor(r)?.listParams === undefined,
    }),
    self: () => adapter,
  };
  const adapter: Adapter = { ...readMethods(parts), ...writeMethods(parts) };
  return adapter;
}
