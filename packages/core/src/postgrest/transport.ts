import type { AdapterRequestOptions } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { abortError } from "../internal/abort-error.js";
import { notSent } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import type { ResourceDef } from "../model/index.js";
import { cancellable, createHttpTransport, resolveUrl, responseBody } from "../transport/http.js";
import { knowsTenantField, scopeField } from "./scope.js";
import type { TenantJoin } from "./scope.js";
import { responseError } from "./errors.js";
import { identifier, totalFrom } from "./keys.js";
import type { PostgrestAdapterOptions } from "./types.js";
import { unsupported } from "../internal/unsupported.js";

export interface Outgoing {
  readonly path: string;
  readonly scopeValue?: string;
  readonly method: "GET" | "POST" | "PATCH" | "DELETE";
  readonly params?: URLSearchParams;
  readonly body?: unknown;
  readonly resource?: ResourceDef;
  readonly keyLookup?: boolean;
  readonly rpc?: string;
  readonly prefer?: string;
  readonly range?: boolean;
  readonly headers?: Readonly<Record<string, string>>;
  readonly call?: AdapterRequestOptions;
  readonly joined?: boolean;
}

export interface Answer {
  readonly body: unknown;
  readonly headers: Headers;
}

function scopeBody(body: unknown, field: string, value: string): unknown {
  if (!isRecord(body)) unsupported("Scoped writes require an object body");
  if (body[field] !== undefined && body[field] !== value)
    throw new AdminError("forbidden", "Write conflicts with the configured tenant scope", {
      delivery: "notSent",
    });
  return { ...body, [field]: value };
}

const WRITE_ONLY = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);

function withoutJoin(body: unknown, alias: string): unknown {
  if (!Array.isArray(body)) return body;
  return body.map((row: unknown) => {
    if (!isRecord(row) || !(alias in row)) return row;
    const copy = { ...row };
    delete copy[alias];
    return copy;
  });
}

function refresher(
  opts: PostgrestAdapterOptions,
  fetcher: NonNullable<PostgrestAdapterOptions["fetch"]>,
): (error: AdminError) => Promise<boolean> {
  return async function refresh(error: AdminError): Promise<boolean> {
    if (opts.recover) return opts.recover(error);
    const config = opts.gotrue;
    if (!config) return false;
    const session = await config.getSession();
    const response = await fetcher(
      `${config.url.replace(/\/+$/, "")}/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: { ...config.headers, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      },
    );
    const next = await responseBody(response);
    if (
      !response.ok ||
      !isRecord(next) ||
      typeof next["access_token"] !== "string" ||
      typeof next["refresh_token"] !== "string"
    )
      return false;
    await config.setSession({
      access_token: next["access_token"],
      refresh_token: next["refresh_token"],
    });
    return true;
  };
}

function scopeCapture(
  opts: PostgrestAdapterOptions,
): (signal?: AbortSignal) => Promise<string | undefined> {
  return async function captureScope(signal?: AbortSignal): Promise<string | undefined> {
    try {
      if (signal?.aborted) throw abortError(signal, "notSent");
      if (!opts.scope) return undefined;
      const value = await cancellable(
        Promise.resolve(
          typeof opts.scope.value === "function" ? opts.scope.value() : opts.scope.value,
        ),
        signal,
      );
      if (typeof value !== "string") unsupported("Tenant scope must be a string");
      return value === "" ? undefined : value;
    } catch (error) {
      throw notSent(error);
    }
  };
}

function outgoingHeaders(
  req: Outgoing,
  target: {
    readonly url: URL;
    readonly body: unknown;
    readonly scopeHeaders: Record<string, string>;
  },
) {
  const headers: Record<string, string> = { Accept: "application/json", ...target.scopeHeaders };
  let bodyText: string | undefined;
  let metaHeaders: Record<string, string> = {};
  try {
    const meta = req.call?.meta?.["headers"];
    if (meta !== undefined) {
      if (!isRecord(meta) || Object.values(meta).some((value) => typeof value !== "string"))
        unsupported("Request headers must be strings");
      metaHeaders = meta as Record<string, string>;
    }
    if (target.body !== undefined) {
      bodyText = JSON.stringify(target.body);
      headers["Content-Type"] = "application/json";
    }
    if (req.prefer) headers["Prefer"] = req.prefer;
    if (req.range) {
      const start = Number(target.url.searchParams.get("offset"));
      const size = Number(target.url.searchParams.get("limit"));
      headers["Range-Unit"] = "items";
      headers["Range"] = `${start}-${start + size - 1}`;
      target.url.searchParams.delete("offset");
      target.url.searchParams.delete("limit");
    }
  } catch (error) {
    throw notSent(error);
  }
  return { headers, bodyText, metaHeaders };
}

function rejectedWrite(status: number, body: unknown, req: Outgoing, sent: unknown): AdminError {
  const outgoing = isRecord(sent) ? sent : {};
  const fields = Object.keys(outgoing);
  const rejected =
    isRecord(body) && typeof body["message"] === "string"
      ? /invalid input syntax for type [^:]+: "([^"]*)"/.exec(body["message"])?.[1]
      : undefined;
  const matching =
    rejected === undefined ? [] : fields.filter((field) => String(outgoing[field]) === rejected);
  return responseError(status, body, req.resource, {
    method: req.method,
    keyLookup: req.keyLookup,
    fields: matching.length ? matching : req.keyLookup && rejected !== undefined ? [] : fields,
  });
}

export function createTransport(
  baseUrl: string,
  opts: PostgrestAdapterOptions,
  joins: ReadonlyMap<string, TenantJoin> = new Map(),
) {
  const fetcher = opts.fetch ?? ((...args) => globalThis.fetch(...args));
  const base = new URL(resolveUrl(baseUrl.replace(/\/+$/, "") + "/"));
  if (opts.gotrue && opts.recover)
    unsupported("Configure either GoTrue refresh or recover, not both");

  const refresh = refresher(opts, fetcher);

  const gotrue = opts.gotrue;
  const transport = createHttpTransport({
    ...opts,
    protectProtocolHeaders: true,
    ...(gotrue && {
      headers: async () => {
        const extra = opts.headers ? await opts.headers() : {};
        const session = await gotrue.getSession();
        return { ...extra, Authorization: `Bearer ${session.access_token}` };
      },
    }),
    ...((opts.recover || opts.gotrue) && { recover: refresh }),
  });

  const captureScope = scopeCapture(opts);

  async function scoped(
    req: Outgoing,
  ): Promise<{ url: URL; body: unknown; scopeHeaders: Record<string, string> }> {
    if (!/^\/(?:[a-zA-Z_][a-zA-Z0-9_]*|rpc\/[a-zA-Z_][a-zA-Z0-9_]*)$/.test(req.path))
      unsupported("Invalid PostgREST resource path");
    const url = new URL(req.path.slice(1), base);
    url.search = req.params?.toString() ?? "";
    let body = req.body;
    const scopeHeaders: Record<string, string> = {};
    const scope = opts.scope;
    if (scope) {
      const tenant = async (): Promise<string> => {
        const value = req.scopeValue ?? (await captureScope(req.call?.signal));
        if (value === undefined) unsupported("Tenant scope must be nonempty");
        return value;
      };
      if (scope.kind === "header") scopeHeaders[scope.name] = await tenant();
      else if (req.rpc) {
        const argument = scope.rpc?.[req.rpc];
        if (argument === undefined || argument === "")
          unsupported(`No tenant argument configured for RPC ${req.rpc}`);
        if (argument !== null) body = scopeBody(body, identifier(argument), await tenant());
      } else {
        if (!req.resource) unsupported("Scoped request requires a resource");
        const join = joins.get(req.resource.name);
        if (join !== undefined && req.method === "GET" && req.joined !== true) {
          const select = url.searchParams.get("select") ?? "*";
          url.searchParams.set(
            "select",
            `${select},${join.alias}:${join.embed}!inner(${join.field})`,
          );
          url.searchParams.append(`${join.alias}.${join.field}`, `eq.${await tenant()}`);
        }
        const field = scopeField(req.resource, opts);
        if (field !== undefined) {
          if (!knowsTenantField(req.resource, opts))
            unsupported(`Tenant field ${field} is missing`);
          const value = await tenant();
          url.searchParams.append(field, `eq.${value}`);
          if (req.method === "POST" || req.method === "PATCH") body = scopeBody(body, field, value);
        }
      }
    }
    return { url, body, scopeHeaders };
  }

  async function confirmTenant(req: Outgoing, join: TenantJoin): Promise<void> {
    const params = new URLSearchParams(
      [...(req.params ?? [])].filter(([name]) => !WRITE_ONLY.has(name)),
    );
    params.set("select", `${join.alias}:${join.embed}()`);
    params.append(`${join.alias}.${join.field}`, `eq.${req.scopeValue ?? ""}`);
    params.append(join.alias, "is.null");
    params.set("limit", "0");
    const answer = await send({
      ...req,
      method: "GET",
      params,
      body: undefined,
      prefer: "count=exact",
      joined: true,
    });
    if ((totalFrom(answer.headers) ?? 0) > 0)
      throw new AdminError("forbidden", "Write reaches records outside the tenant scope", {
        delivery: "notSent",
      });
  }

  async function send(req: Outgoing): Promise<Answer> {
    const join = req.resource === undefined ? undefined : joins.get(req.resource.name);
    if (join !== undefined && (req.method === "PATCH" || req.method === "DELETE")) {
      const scopeValue = req.scopeValue ?? (await captureScope(req.call?.signal));
      if (scopeValue === undefined) unsupported("Tenant scope must be nonempty");
      await confirmTenant({ ...req, scopeValue }, join);
    }
    const answer = await deliver(req);
    return join === undefined || req.method !== "GET"
      ? answer
      : { ...answer, body: withoutJoin(answer.body, join.alias) };
  }

  async function deliver(req: Outgoing): Promise<Answer> {
    const signal = req.call?.signal;
    let target: Awaited<ReturnType<typeof scoped>>;
    try {
      if (signal?.aborted) throw abortError(signal, "notSent");
      target = await cancellable(scoped(req), signal);
    } catch (error) {
      throw notSent(error);
    }
    const { headers, bodyText, metaHeaders } = outgoingHeaders(req, target);
    return transport.execute(
      {
        method: req.method,
        url: target.url.href,
        body: bodyText,
        ...(bodyText !== undefined && { contentType: "application/json" }),
        signal,
        headers: req.headers,
        metaHeaders,
        markerHeaders: headers,
      },
      async (response) => {
        const body = await responseBody(response);
        if (response.ok) return { body, headers: response.headers };
        if (
          response.status === 416 &&
          req.method === "GET" &&
          req.params?.has("offset") &&
          isRecord(body) &&
          body["code"] === "PGRST103" &&
          totalFrom(response.headers) !== undefined
        )
          return { body: [], headers: response.headers };
        throw rejectedWrite(response.status, body, req, target.body);
      },
    );
  }
  return { send, captureScope, scopeField: (resource: ResourceDef) => scopeField(resource, opts) };
}
