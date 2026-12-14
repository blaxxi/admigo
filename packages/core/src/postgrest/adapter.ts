import type { AdapterRequestOptions, DataAdapter, RelatedListRequest } from "../adapter/types.js";
import type { GeneratedConfig } from "../config/types.js";
import { AdminError } from "../errors.js";
import { beforeSending } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import { MAX_IDS_PER_REQUEST } from "../internal/limits.js";
import type { Id, PlainRecord, Query, ResourceDef, OperationDef } from "../model/index.js";
import { aggregateRows } from "./aggregate.js";
import { bulkWrite } from "./bulk.js";
import {
  decodeRows,
  identifier,
  identity,
  idValue,
  keyFilter,
  primaryKey,
  totalFrom,
} from "./keys.js";
import { MEMBERSHIP_OPS } from "../model/index.js";
import { canJoin, isMembership, withSelect } from "./membership.js";
import type { Joins } from "./membership.js";
import { queryParams } from "./query.js";
import { validateScope } from "./scope.js";
import { createTransport } from "./transport.js";
import type { PostgrestAdapterOptions, ResourceOptions } from "./types.js";
import { unsupported } from "../internal/unsupported.js";

const AGGREGATES_DISABLED = "PGRST123";
const JOIN_SCOPE = "_scope";

function refusesAggregates(error: unknown): boolean {
  return (
    error instanceof AdminError &&
    isRecord(error.cause) &&
    error.cause["code"] === AGGREGATES_DISABLED
  );
}

interface ReadRequest {
  readonly call?: AdapterRequestOptions;
  readonly exact?: boolean;
  readonly range?: boolean;
  readonly scopeValue?: string;
}

type Config<N extends string, O extends string> = Pick<GeneratedConfig, "dataSource"> & {
  readonly operations: readonly (OperationDef & { readonly id: O })[];
  readonly resources: readonly (ResourceDef & { readonly name: N })[];
};
type PostgrestAdapter = Required<
  Pick<
    DataAdapter,
    | "capabilities"
    | "list"
    | "get"
    | "getMany"
    | "create"
    | "update"
    | "delete"
    | "updateMany"
    | "deleteMany"
    | "invoke"
    | "listRelated"
    | "aggregate"
  >
>;

function pgContext<N extends string, O extends string>(
  config: Config<N, O>,
  opts: PostgrestAdapterOptions<NoInfer<N>, NoInfer<O>>,
) {
  const options: PostgrestAdapterOptions = opts;
  const { send, captureScope, scopeField } = createTransport(
    config.dataSource.baseUrl,
    options,
    validateScope(config, options),
  );
  const size = opts.maxIdsPerRequest ?? MAX_IDS_PER_REQUEST;
  if (!Number.isInteger(size) || size < 1 || size > MAX_IDS_PER_REQUEST)
    unsupported("maxIdsPerRequest must be between 1 and 100");
  const resources = new Map(config.resources.map((r) => [r.name as string, r]));
  for (const name of Object.keys(options.resources ?? {}))
    if (!resources.has(name)) unsupported(`Unknown resource ${name}`);
  for (const resource of config.resources)
    if (resource.operations.get || resource.operations.update || resource.operations.delete)
      primaryKey(resource, options.resources?.[resource.name] ?? {});
  const settingsFor = (r: ResourceDef): ResourceOptions => options.resources?.[r.name] ?? {};
  const lookup = (name: string): ResourceDef | undefined => resources.get(name);
  const all: readonly ResourceDef[] = config.resources;
  async function joinsFor(
    filters: Query["filters"],
    { signal, columns = false }: { readonly signal?: AbortSignal; readonly columns?: boolean } = {},
  ): Promise<{ readonly joins: Joins; readonly scopeValue?: string }> {
    if (!filters.some(isMembership)) return { joins: { lookup, resources: all, columns } };
    const scopeValue = await captureScope(signal);
    const tenant = (junction: ResourceDef): readonly [string, string] | undefined => {
      const field = scopeField(junction);
      if (field === undefined) return undefined;
      if (scopeValue === undefined) unsupported("Tenant scope must be nonempty");
      return [field, scopeValue];
    };
    return {
      joins: { lookup, resources: all, tenant, columns },
      ...(scopeValue !== undefined && { scopeValue }),
    };
  }
  let aggregatesRefused = false;
  const aggregates = (r: ResourceDef): boolean =>
    !aggregatesRefused && (settingsFor(r).aggregates ?? opts.aggregates ?? false);
  function allowed(r: ResourceDef, method: keyof ResourceDef["operations"]): ResourceOptions {
    if (!resources.has(r.name) || resources.get(r.name)?.path !== r.path || !r.operations[method])
      unsupported(`Unsupported ${method} for ${r.name}`);
    return settingsFor(r);
  }
  async function read(r: ResourceDef, params: URLSearchParams, request: ReadRequest = {}) {
    const { call, exact = false, range = false, scopeValue } = request;
    const settings = settingsFor(r);
    const result = await send({
      path: r.path,
      method: "GET",
      resource: r,
      params: beforeSending(() => selected(r, settings, params)),
      call,
      range,
      keyLookup: exact,
      scopeValue,
      prefer: `count=${exact ? "exact" : (settings.count ?? opts.count ?? "exact")}`,
    });
    const total = totalFrom(result.headers);
    return { items: decodeRows(result.body, r, settings), ...(total !== undefined && { total }) };
  }
  return {
    send,
    captureScope,
    scopeField,
    size,
    resources,
    lookup,
    all,
    options,
    settingsFor,
    joinsFor,
    aggregates,
    refuseAggregates: () => {
      aggregatesRefused = true;
    },
    allowed,
    read,
  };
}

type Context = ReturnType<typeof pgContext>;

interface SingleRequest {
  readonly method: "GET" | "PATCH" | "DELETE";
  readonly data?: PlainRecord;
  readonly call?: AdapterRequestOptions;
}

function onlyRow(rows: readonly PlainRecord[], message: string): PlainRecord {
  const [row] = rows;
  if (rows.length !== 1 || row === undefined)
    throw new AdminError("server", message, { delivery: "sent" });
  return row;
}

function selected(
  r: ResourceDef,
  settings: ResourceOptions,
  params: URLSearchParams,
): URLSearchParams {
  const select = settings.select ?? "*";
  return withSelect(
    params,
    select === "*" || select.startsWith("*,")
      ? select
      : `${select},${primaryKey(r, settings).join(",")}`,
  );
}

function writable(r: ResourceDef, settings: ResourceOptions, data: PlainRecord): PlainRecord {
  if (primaryKey(r, settings).length < 2) return data;
  const copy = { ...data };
  delete copy[r.idField];
  return copy;
}

async function single(
  ctx: Context,
  r: ResourceDef,
  id: Id,
  { method, data, call }: SingleRequest,
): Promise<PlainRecord> {
  const settings = beforeSending(() =>
    ctx.allowed(r, method === "GET" ? "get" : method === "PATCH" ? "update" : "delete"),
  );
  const params = beforeSending(() => selected(r, settings, keyFilter(r, settings, [id])));
  const answer = await ctx.send({
    path: r.path,
    method,
    resource: r,
    params,
    body: data === undefined ? undefined : writable(r, settings, data),
    call,
    keyLookup: true,
    prefer:
      method === "GET"
        ? "count=exact"
        : "return=representation,count=exact,handling=strict,max-affected=1",
  });
  const rows = decodeRows(answer.body, r, settings);
  const total = totalFrom(answer.headers);
  if (total !== undefined && total !== rows.length)
    throw new AdminError("server", "Response count does not match the representation", {
      delivery: "sent",
    });
  if (rows.length === 0)
    throw new AdminError("notFound", "Record not found or hidden by RLS", {
      delivery: "answered",
    });
  const unconfirmed = "Response does not confirm the requested record";
  const row = onlyRow(rows, unconfirmed);
  if (
    (total !== undefined && total !== 1) ||
    identity(r, settings, idValue(row[r.idField])) !== identity(r, settings, id)
  )
    throw new AdminError("server", unconfirmed, { delivery: "sent" });
  return row;
}

function capabilitiesOf(ctx: Context, r: ResourceDef) {
  const { settingsFor, options: opts, lookup, all, aggregates } = ctx;
  const settings = settingsFor(r);
  const exact = (settings.count ?? opts.count ?? "exact") === "exact";
  return {
    getMany: "filterIn",
    bulk: "native",
    selectAllMatching: true,
    search: settings.search !== undefined,
    cursor: false,
    total: exact,
    writes: r.operations.create || r.operations.update || r.operations.delete,
    validateOnly: false,
    filterOps: [
      ...new Set([
        ...r.fields.flatMap((field) => field.filterOps ?? []),
        ...(canJoin(r, { lookup, resources: all }) ? MEMBERSHIP_OPS : []),
      ]),
    ],
    aggregate: aggregates(r) ? "native" : exact ? "counts" : "none",
  };
}

async function readMany(
  ctx: Context,
  r: ResourceDef,
  ids: readonly Id[],
  call: AdapterRequestOptions | undefined,
) {
  const { allowed, captureScope, size, read } = ctx;
  const settings = beforeSending(() => allowed(r, "get"));
  const unique = beforeSending(() => [
    ...new Map(ids.map((id) => [identity(r, settings, idValue(id)), id])).values(),
  ]);
  const found = new Map<string, PlainRecord>();
  const scopeValue = unique.length ? await captureScope(call?.signal) : undefined;
  for (let start = 0; start < unique.length; start += size) {
    const chunk = unique.slice(start, start + size);
    let offset = 0;
    for (;;) {
      const params = beforeSending(() => keyFilter(r, settings, chunk));
      params.set("limit", String(chunk.length));
      params.set("offset", String(offset));
      params.set(
        "order",
        primaryKey(r, settings)
          .map((col) => `${col}.asc`)
          .join(","),
      );
      const page = await read(r, params, { call, exact: true, scopeValue });
      if (page.total === undefined)
        throw new AdminError("server", "Exact count is required to confirm missing ids", {
          delivery: "sent",
        });
      for (const row of page.items) {
        const id = identity(r, settings, idValue(row[r.idField]));
        if (!chunk.some((wanted) => identity(r, settings, wanted) === id) || found.has(id))
          throw new AdminError("server", "Unexpected or duplicate record in lookup", {
            delivery: "sent",
          });
        found.set(id, row);
      }
      offset += page.items.length;
      if (offset >= page.total) break;
      if (!page.items.length)
        throw new AdminError("server", "Lookup pagination made no progress", {
          delivery: "sent",
        });
    }
  }
  return {
    records: unique.flatMap((id) => {
      const row = found.get(identity(r, settings, id));
      return row ? [row] : [];
    }),
    missing: unique.filter((id) => !found.has(identity(r, settings, id))),
  };
}

async function readThrough(ctx: Context, request: RelatedListRequest) {
  const { allowed, resources, joinsFor, captureScope, scopeField, send, options: opts } = ctx;
  const { parentId, relation, child, query, signal, meta } = request;
  const settings = beforeSending(() => allowed(child, "list"));
  const junction = relation.through;
  const junctionDef = junction === undefined ? undefined : resources.get(junction);
  if (junction === undefined || junctionDef === undefined)
    unsupported("No junction metadata for relation");
  const { joins } = await joinsFor(query.filters, { signal });
  const params = beforeSending(() => queryParams(child, query, settings, { joins }));
  const scope = identifier(`${junction}${JOIN_SCOPE}`);
  withSelect(
    params,
    `${selected(child, settings, new URLSearchParams()).get("select")},${scope}:${identifier(junction)}!inner(${identifier(relation.foreignKey)})`,
  );
  params.append(`${scope}.${relation.foreignKey}`, `eq.${String(idValue(parentId))}`);
  const scopeValue = await captureScope(signal);
  const tenantField = scopeField(junctionDef);
  if (tenantField !== undefined) {
    if (scopeValue === undefined) unsupported("Tenant scope must be nonempty");
    params.append(`${scope}.${tenantField}`, `eq.${scopeValue}`);
  }
  const answer = await send({
    scopeValue,
    path: child.path,
    resource: child,
    method: "GET",
    params,
    call: { signal, meta },
    prefer: `count=${settings.count ?? opts.count ?? "exact"}`,
  });
  const total = totalFrom(answer.headers);
  return {
    items: decodeRows(answer.body, child, settings).map((row) => {
      const record = { ...row };
      delete record[scope];
      return record;
    }),
    ...(total !== undefined && { total }),
  };
}

export function createPostgrestAdapter<N extends string, O extends string>(
  config: Config<N, O>,
  opts: PostgrestAdapterOptions<NoInfer<N>, NoInfer<O>> = {},
): PostgrestAdapter {
  const ctx = pgContext(config, opts);
  const adapter: PostgrestAdapter = {
    capabilities: (r) => capabilitiesOf(ctx, r),
    async list(r, q, call) {
      const settings = beforeSending(() => ctx.allowed(r, "list"));
      const { joins, scopeValue } = await ctx.joinsFor(q.filters, { signal: call?.signal });
      const params = beforeSending(() => queryParams(r, q, settings, { joins }));
      return ctx.read(r, params, { call, range: opts.pagination === "range", scopeValue });
    },
    async aggregate(r, request, call) {
      const settings = beforeSending(() => ctx.allowed(r, "list"));
      if (!ctx.aggregates(r)) unsupported(`Aggregates are not enabled for ${r.name}`);
      const { joins } = await ctx.joinsFor(request.filters ?? [], {
        signal: call?.signal,
        columns: true,
      });
      try {
        return await aggregateRows(ctx.send, r, settings, request, { call, joins });
      } catch (error) {
        if (!refusesAggregates(error)) throw error;
        ctx.refuseAggregates();
        return unsupported(`The server does not allow aggregates for ${r.name}`);
      }
    },
    get: (r, id, call) => single(ctx, r, id, { method: "GET", call }),
    getMany: (r, ids, call) => readMany(ctx, r, ids, call),
    async create(r, data, call) {
      const settings = beforeSending(() => ctx.allowed(r, "create"));
      const params = beforeSending(() => selected(r, settings, new URLSearchParams()));
      const answer = await ctx.send({
        path: r.path,
        resource: r,
        method: "POST",
        params,
        body: writable(r, settings, data),
        call,
        prefer: "return=representation,count=exact",
      });
      const rows = decodeRows(answer.body, r, settings);
      const total = totalFrom(answer.headers);
      const unreturned = "Create did not return one record";
      if (total !== undefined && total !== 1)
        throw new AdminError("server", unreturned, { delivery: "sent" });
      return onlyRow(rows, unreturned);
    },
    update: (r, id, data, call) => single(ctx, r, id, { method: "PATCH", data, call }),
    async delete(r, id, call) {
      await single(ctx, r, id, { method: "DELETE", call });
    },
    async updateMany(r, selection, data, call) {
      const settings = beforeSending(() => ctx.allowed(r, "update"));
      return bulkWrite(ctx.send, {
        resource: r,
        settings,
        size: ctx.size,
        method: "PATCH",
        selection,
        data: writable(r, settings, data),
        call,
        scopeValue: await ctx.captureScope(call?.signal),
      });
    },
    async deleteMany(r, selection, call) {
      const settings = beforeSending(() => ctx.allowed(r, "delete"));
      return bulkWrite(ctx.send, {
        resource: r,
        settings,
        size: ctx.size,
        method: "DELETE",
        selection,
        call,
        scopeValue: await ctx.captureScope(call?.signal),
      });
    },
    async invoke(op, input = {}, call) {
      if (
        !config.operations.some((known) => known.id === op.id && known.path === op.path) ||
        op.method !== "post" ||
        !op.path.startsWith("/rpc/")
      )
        unsupported("Only declared PostgREST RPC operations can be invoked");
      if (input.path || input.query) unsupported("PostgREST RPC arguments belong in the JSON body");
      const result = await ctx.send({
        path: op.path,
        method: "POST",
        rpc: op.id,
        body: input.body ?? {},
        headers: input.headers,
        call,
      });
      return result.body;
    },
    async listRelated(request) {
      const { parent, parentId, relation, child, query, signal, meta } = request;
      if (!parent.relations?.some((r) => r.name === relation.name && r.resource === child.name))
        unsupported("Unknown related resource");
      if (relation.kind === "hasMany")
        return adapter.list(
          child,
          {
            ...query,
            filters: [...query.filters, { field: relation.foreignKey, op: "eq", value: parentId }],
          },
          { signal, meta },
        );
      return readThrough(ctx, request);
    },
  };
  return adapter;
}
