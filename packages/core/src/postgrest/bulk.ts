import type { AdapterRequestOptions } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { beforeSending, notSent } from "../internal/delivery.js";
import type {
  BulkFailure,
  BulkResult,
  BulkSelection,
  Id,
  PlainRecord,
  ResourceDef,
} from "../model/index.js";
import { decodeRows, identity, idValue, keyFilter, primaryKey, totalFrom } from "./keys.js";
import { queryParams } from "./query.js";
import type { Answer, Outgoing } from "./transport.js";
import type { ResourceOptions } from "./types.js";
import { unsupported } from "../internal/unsupported.js";

function assertNarrow(query: Extract<BulkSelection, { kind: "query" }>["query"]): void {
  if (!query.filters.length && !query.search?.trim())
    unsupported("Bulk selection requires a nonempty filter or search");
  for (const filter of query.filters) {
    if (filter.op !== "contains" && filter.op !== "startsWith") continue;
    const value = filter.value;
    if (
      value === "" ||
      (Array.isArray(value) && !value.length) ||
      (typeof value === "object" && value !== null && !Object.keys(value).length)
    )
      unsupported("Bulk patterns must narrow the selection");
  }
}

interface Reconcile {
  readonly size: number;
  readonly params: URLSearchParams;
  readonly expected: number;
  readonly returned: readonly Id[];
  readonly call: AdapterRequestOptions | undefined;
  readonly scopeValue: string | undefined;
}

async function unaffected(
  send: (request: Outgoing) => Promise<Answer>,
  r: ResourceDef,
  settings: ResourceOptions,
  { size, params, expected, returned, call, scopeValue }: Reconcile,
): Promise<Map<string, Id>> {
  const identify = (id: Id) => identity(r, settings, id);
  const remaining = new Map<string, Id>();
  let offset = 0;
  while (offset < expected) {
    const readable = new URLSearchParams(params);
    readable.set("limit", String(Math.min(size, expected - offset)));
    readable.set("offset", String(offset));
    readable.set(
      "order",
      primaryKey(r, settings)
        .map((key) => `${key}.asc`)
        .join(","),
    );
    const page = await send({
      path: r.path,
      resource: r,
      method: "GET",
      params: readable,
      call,
      scopeValue,
      prefer: "count=exact",
    });
    const total = totalFrom(page.headers);
    if (total === undefined || total > expected)
      throw new AdminError("server", "Selection changed while reconciling affected rows", {
        delivery: "sent",
      });
    const rows = decodeRows(page.body, r, settings);
    for (const row of rows) {
      const id = idValue(row[r.idField]);
      if (!returned.some((written) => identify(written) === identify(id)))
        remaining.set(identify(id), id);
    }
    offset += rows.length;
    if (offset >= total) break;
    if (!rows.length)
      throw new AdminError("server", "Lookup pagination made no progress", {
        delivery: "sent",
      });
  }
  return remaining;
}

export interface BulkWrite {
  readonly resource: ResourceDef;
  readonly settings: ResourceOptions;
  readonly size: number;
  readonly method: "PATCH" | "DELETE";
  readonly selection: BulkSelection;
  readonly data?: PlainRecord;
  readonly call?: AdapterRequestOptions;
  readonly scopeValue?: string;
}

export async function bulkWrite(
  send: (request: Outgoing) => Promise<Answer>,
  write: BulkWrite,
): Promise<BulkResult> {
  const { resource: r, settings, size, method, selection, data, call, scopeValue } = write;
  const unique = beforeSending(() =>
    selection.kind === "ids"
      ? [...new Map(selection.ids.map((id) => [identity(r, settings, idValue(id)), id])).values()]
      : undefined,
  );
  const identify = (id: Id) => identity(r, settings, id);
  const max = r.bulk?.maxSelectable;
  const assertSelectable = (count: number) => {
    if (max !== undefined && count > max)
      throw new AdminError("validation", `Select at most ${max} records`, { delivery: "notSent" });
  };
  if (unique) assertSelectable(unique.length);
  if (selection.kind === "query") assertNarrow(selection.query);
  const groups: (Id[] | undefined)[] = unique
    ? Array.from({ length: Math.ceil(unique.length / size) }, (_, i) =>
        unique.slice(i * size, (i + 1) * size),
      )
    : [undefined];
  const succeeded: Id[] = [],
    failed: BulkFailure[] = [],
    unconfirmed: BulkFailure[] = [];
  for (const ids of groups) {
    try {
      const params = beforeSending(() => {
        const params =
          ids !== undefined
            ? keyFilter(r, settings, ids)
            : selection.kind === "query"
              ? queryParams(r, selection.query, settings, { paginate: false })
              : unsupported("Bulk ids are missing");
        if (selection.kind === "query" && selection.except.length)
          for (const [name, value] of keyFilter(r, settings, selection.except, true))
            params.append(name, value);
        params.set("select", primaryKey(r, settings).join(","));
        return params;
      });
      let expected = ids?.length;
      if (expected === undefined) {
        const countParams = new URLSearchParams(params);
        countParams.set("limit", "0");
        const count = await send({
          path: r.path,
          resource: r,
          method: "GET",
          params: countParams,
          call,
          scopeValue,
          prefer: "count=exact",
        });
        expected = totalFrom(count.headers);
        if (expected === undefined)
          throw new AdminError(
            "validation",
            "Cannot count the matching records to enforce the selection limit",
            { delivery: "notSent" },
          );
        assertSelectable(expected);
        if (expected === 0) continue;
      }
      const result = await send({
        path: r.path,
        resource: r,
        method,
        params,
        body: data,
        call,
        scopeValue,
        prefer: `return=representation,count=exact,handling=strict,max-affected=${expected}`,
      });
      const rows = decodeRows(result.body, r, settings);
      const total = totalFrom(result.headers);
      const returned = rows.map((row) => idValue(row[r.idField]));
      if (
        total === undefined ||
        total !== rows.length ||
        total > expected ||
        new Set(returned.map(identify)).size !== returned.length ||
        (ids && returned.some((id) => !ids.some((wanted) => identify(wanted) === identify(id))))
      )
        throw new AdminError("server", "Bulk affected count does not match returned identifiers", {
          delivery: "sent",
        });
      if (ids) {
        const found = new Set(returned.map(identify));
        succeeded.push(...ids.filter((id) => found.has(identify(id))));
        failed.push(
          ...ids
            .filter((id) => !found.has(identify(id)))
            .map((id) => ({
              id,
              error: new AdminError("notFound", "Record was not affected or is hidden by RLS", {
                delivery: "answered",
              }),
            })),
        );
      } else {
        if (returned.length < expected) {
          const denied = new AdminError("forbidden", "Visible but not writable (RLS)", {
            delivery: "answered",
          });
          if (!returned.length) throw denied;
          const remaining = await unaffected(send, r, settings, {
            size,
            params,
            expected,
            returned,
            call,
            scopeValue,
          });
          if (remaining.size !== expected - returned.length)
            throw new AdminError("server", "Cannot identify every unaffected record", {
              delivery: "sent",
            });
          failed.push(...[...remaining.values()].map((id) => ({ id, error: denied })));
        }
        succeeded.push(...returned);
      }
    } catch (cause) {
      const error = cause instanceof AdminError ? cause : notSent(cause);
      if (!ids) throw error;
      (error.delivery === "sent" ? unconfirmed : failed).push(...ids.map((id) => ({ id, error })));
    }
  }
  return { succeeded, failed, unconfirmed };
}
