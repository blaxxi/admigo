import type { Page, ResourceDef } from "../model/index.js";
import type { AdapterCapabilities, DataAdapter } from "../adapter/types.js";
import type { ResolvedConfig } from "../config/types.js";
import { AdminError } from "../errors.js";
import type { AdminErrorDelivery } from "../errors.js";
import { abortError } from "../internal/abort-error.js";
import { isRecord } from "../primitives/value.js";
import { titleFilterOp } from "../internal/title-filter.js";
import {
  GLOBAL_SEARCH_DEADLINE_MS,
  GLOBAL_SEARCH_LIMIT,
  MAX_GLOBAL_SEARCH_LIMIT,
  MAX_TIMER_DELAY_MS,
  MIN_GLOBAL_SEARCH_LENGTH,
} from "../internal/limits.js";
import { createQuery } from "../query/create.js";
import type { GlobalSearchOptions, GlobalSearchResult } from "./types.js";
import { isId } from "../primitives/id.js";

export interface GlobalSearchEntry {
  readonly resource: ResourceDef;
  readonly title: string;
  readonly subtitle?: string;
  readonly limit: number;
}

type GlobalSearchHit = GlobalSearchResult["hits"][number];

type GlobalSearchFailure = GlobalSearchResult["failed"][number];

type ResourceOutcome =
  { readonly hits: readonly GlobalSearchHit[] } | { readonly failure: GlobalSearchFailure };

function firstPage(limit: number, cursor: boolean): Page {
  return cursor ? { kind: "cursor", first: limit } : { kind: "offset", page: 1, perPage: limit };
}

function pageSize(entry: GlobalSearchEntry): number {
  if (Number.isNaN(entry.limit)) return GLOBAL_SEARCH_LIMIT;
  return Math.min(Math.max(Math.trunc(entry.limit), 1), MAX_GLOBAL_SEARCH_LIMIT);
}

function deadlineOf(opts: GlobalSearchOptions): number {
  const deadline = opts.deadlineMs ?? GLOBAL_SEARCH_DEADLINE_MS;
  if (Number.isSafeInteger(deadline) && deadline >= 1 && deadline <= MAX_TIMER_DELAY_MS) {
    return deadline;
  }
  throw new AdminError(
    "validation",
    `deadlineMs must be an integer from 1 to ${MAX_TIMER_DELAY_MS}`,
    { delivery: "notSent" },
  );
}

function textOf(value: unknown): string {
  if (isRecord(value)) {
    const filled = Object.values(value)
      .map(textOf)
      .find((text) => text !== "");
    return filled ?? "";
  }
  return value === undefined || value === null ? "" : String(value).trim();
}

function toHit(
  entry: GlobalSearchEntry,
  record: Record<string, unknown>,
): GlobalSearchHit | undefined {
  const id = record[entry.resource.idField];
  if (!isId(id)) return undefined;
  const title = textOf(record[entry.title]);
  const subtitle = entry.subtitle === undefined ? "" : textOf(record[entry.subtitle]);
  return {
    resource: entry.resource.name,
    id,
    title: title === "" ? String(id) : title,
    ...(subtitle !== "" && { subtitle }),
  };
}

function toHits(entry: GlobalSearchEntry, records: readonly Record<string, unknown>[]) {
  return records
    .slice(0, pageSize(entry))
    .map((record) => toHit(entry, record))
    .filter((hit) => hit !== undefined);
}

function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

function asAdminError(error: unknown, delivery?: AdminErrorDelivery): AdminError {
  if (error instanceof AdminError) return error;
  return new AdminError("server", "Search failed", {
    cause: error,
    ...(delivery !== undefined && { delivery }),
  });
}

type CapabilityCheck =
  { readonly capabilities: AdapterCapabilities } | { readonly failure: GlobalSearchFailure };

function checkCapabilities(adapter: DataAdapter, entry: GlobalSearchEntry): CapabilityCheck {
  try {
    return { capabilities: adapter.capabilities(entry.resource) };
  } catch (error) {
    return { failure: { resource: entry.resource.name, error: asAdminError(error, "notSent") } };
  }
}

interface SearchRequest {
  readonly term: string;
  readonly deadlineMs: number;
  readonly signal: AbortSignal | undefined;
}

function searchQuery(entry: GlobalSearchEntry, term: string, cursor: boolean, search: boolean) {
  const page = firstPage(pageSize(entry), cursor);
  const op = titleFilterOp(entry.resource, entry.title);
  if (search || op === undefined) return createQuery({ search: term, page });
  return createQuery({ filters: [{ field: entry.title, op, value: term }], page });
}

async function searchCapable(
  adapter: DataAdapter,
  entry: GlobalSearchEntry,
  request: SearchRequest,
  capabilities: AdapterCapabilities,
): Promise<ResourceOutcome> {
  const { signal } = request;
  const scope = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    scope.abort();
  }, request.deadlineMs);
  const relayAbort = () => scope.abort(signal?.reason);
  signal?.addEventListener("abort", relayAbort, { once: true });
  try {
    const query = searchQuery(entry, request.term, capabilities.cursor, capabilities.search);
    const result = await Promise.race([
      adapter.list(entry.resource, query, { signal: scope.signal }),
      whenAborted(scope.signal),
    ]);
    return { hits: toHits(entry, result.items) };
  } catch (error) {
    if (signal?.aborted) throw abortError(signal, "sent");
    const failure = timedOut
      ? new AdminError("network", "Search timed out", { delivery: "sent" })
      : asAdminError(error);
    return { failure: { resource: entry.resource.name, error: failure } };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", relayAbort);
  }
}

async function searchResource(
  adapter: DataAdapter,
  entry: GlobalSearchEntry,
  request: SearchRequest,
): Promise<ResourceOutcome> {
  const checked = checkCapabilities(adapter, entry);
  if ("failure" in checked) return checked;
  const { capabilities } = checked;
  if (!capabilities.search && titleFilterOp(entry.resource, entry.title) === undefined)
    return { hits: [] };
  return searchCapable(adapter, entry, request, capabilities);
}

export async function globalSearch(
  adapter: DataAdapter,
  entries: readonly GlobalSearchEntry[],
  term: string,
  opts: GlobalSearchOptions = {},
): Promise<GlobalSearchResult> {
  const trimmed = term.trim();
  if (trimmed.length < MIN_GLOBAL_SEARCH_LENGTH) return { hits: [], failed: [] };
  if (opts.signal?.aborted) throw abortError(opts.signal, "notSent");
  const request: SearchRequest = {
    term: trimmed,
    deadlineMs: deadlineOf(opts),
    signal: opts.signal,
  };
  const outcomes = await Promise.all(
    entries.map((entry) => searchResource(adapter, entry, request)),
  );
  return {
    hits: outcomes.flatMap((outcome) => ("hits" in outcome ? outcome.hits : [])),
    failed: outcomes.flatMap((outcome) => ("failure" in outcome ? [outcome.failure] : [])),
  };
}

export function globalSearchEntries(config: ResolvedConfig): readonly GlobalSearchEntry[] {
  return config.resources.flatMap((resource) => {
    const settings = resource.globalSearch;
    if (settings === undefined) return [];
    if (resource.search === false && titleFilterOp(resource, settings.title) === undefined)
      return [];
    return [
      {
        resource,
        title: settings.title,
        limit: settings.limit ?? GLOBAL_SEARCH_LIMIT,
        ...(settings.subtitle !== undefined && { subtitle: settings.subtitle }),
      },
    ];
  });
}
