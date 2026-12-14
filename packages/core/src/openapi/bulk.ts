import { chunk, uniqBy } from "es-toolkit";
import type {
  Id,
  BulkFailure,
  BulkResult,
  BulkSelection,
  FieldDef,
  OperationDef,
  Query,
  ResourceDef,
} from "../model/index.js";
import type { AdapterRequestOptions, DataAdapter } from "../adapter/types.js";
import { beforeSending } from "../internal/delivery.js";
import { AdminError } from "../errors.js";
import { abortError } from "../internal/abort-error.js";
import { FANOUT_CONCURRENCY, MAX_IDS_PER_REQUEST } from "../internal/limits.js";
import { mapWithConcurrency } from "../internal/map-with-concurrency.js";
import { recordKey } from "../internal/record-key.js";
import { bulkOperation } from "../operations/native-bulk.js";
import type { BulkKind } from "../operations/native-bulk.js";
import { parseBulkResponse, reconcileSentIds } from "./bulk-response.js";
import { errorFormatOf } from "./errors.js";
import { firstPage } from "./first-page.js";
import type { RestQueryMapping } from "./mapping-types.js";
import { selectionFilter } from "./selection-filter.js";
import { mergeBulk } from "../internal/merge-bulk.js";
import { isRecord } from "../primitives/value.js";

const SELECT_ALL_REFUSAL = "Selecting all matching records is not supported by this API";
const UNCOUNTABLE_SELECTION = "Cannot count the matching records to enforce the selection limit";
const NOT_SENT = "Request was not sent";
const EMPTY_RESULT: BulkResult = { succeeded: [], failed: [], unconfirmed: [] };

export interface BulkContext {
  readonly selectAllMatching?: boolean;
  readonly encodeUpdate?: (data: Record<string, unknown>) => unknown;
  readonly adapter: Required<Pick<DataAdapter, "list" | "get" | "update" | "delete" | "invoke">>;
  readonly mapping: RestQueryMapping;
  readonly operations: readonly OperationDef[];
}

interface BulkRequest {
  readonly context: BulkContext;
  readonly resource: ResourceDef;
  readonly call: AdapterRequestOptions | undefined;
}

interface NativeRequest extends BulkRequest {
  readonly operation: OperationDef;
  readonly payload: Readonly<Record<string, unknown>>;
}

interface FanOutRequest extends BulkRequest {
  readonly apply: (id: Id) => Promise<unknown>;
}

type SelectionBody =
  | { readonly ids: readonly Id[] }
  | { readonly filter: Readonly<Record<string, unknown>>; readonly except: readonly Id[] };

interface BulkPlan {
  readonly kind: BulkKind;
  readonly payload: () => Readonly<Record<string, unknown>>;
  readonly apply: (id: Id) => Promise<unknown>;
}

interface Outcome {
  readonly id: Id;
  readonly error?: AdminError;
  readonly halts?: boolean;
}

function assertSelectable(r: ResourceDef, count: number): void {
  const max = r.bulk?.maxSelectable;
  if (max === undefined || count <= max) return;
  throw new AdminError("validation", `Select at most ${max} records`);
}

function selectedIds(r: ResourceDef, ids: readonly Id[]): Id[] {
  const unique = uniqBy(ids, recordKey);
  assertSelectable(r, unique.length);
  return unique;
}

function countQuery(query: Query, mapping: RestQueryMapping): Query {
  return {
    filters: query.filters,
    sort: [],
    page: firstPage(1, mapping),
    ...(query.search !== undefined && { search: query.search }),
  };
}

async function assertMatchingSelectable(
  request: BulkRequest,
  query: Query,
  except: readonly Id[],
): Promise<void> {
  const { context, resource, call } = request;
  if (resource.bulk?.maxSelectable === undefined) return;
  if (
    context.mapping.response.totalPath === undefined &&
    context.mapping.response.totalHeader === undefined
  ) {
    throw new AdminError("validation", UNCOUNTABLE_SELECTION);
  }
  const page = await context.adapter.list(resource, countQuery(query, context.mapping), call);
  if (page.total === undefined) throw new AdminError("validation", UNCOUNTABLE_SELECTION);
  assertSelectable(resource, Math.max(0, page.total - except.length));
}

async function post(request: NativeRequest, selection: SelectionBody): Promise<BulkResult> {
  const body = { selection, ...request.payload };
  const response = await request.context.adapter.invoke(request.operation, { body }, request.call);
  const result = parseBulkResponse(response, errorFormatOf(request.context.mapping.errors));
  return "ids" in selection ? reconcileSentIds(result, selection.ids) : result;
}

function asAdminError(error: unknown): AdminError {
  if (error instanceof AdminError) return error;
  return new AdminError("server", "Bulk request failed unexpectedly", { cause: error });
}

function notSentError(cause: AdminError): AdminError {
  return new AdminError("network", NOT_SENT, { cause, delivery: "notSent" });
}

function classified(outcomes: readonly Outcome[]): BulkResult {
  const succeeded: Id[] = [];
  const failed: BulkFailure[] = [];
  const unconfirmed: BulkFailure[] = [];
  for (const { id, error } of outcomes) {
    if (error === undefined) succeeded.push(id);
    else if (error.delivery === "sent") unconfirmed.push({ id, error });
    else failed.push({ id, error });
  }
  return { succeeded, failed, unconfirmed };
}

function failedFrom(parts: readonly Id[][], index: number, error: unknown): BulkResult {
  const failure = asAdminError(error);
  const unsent = notSentError(failure);
  return classified([
    ...(parts[index] ?? []).map((id) => ({ id, error: failure })),
    ...parts.slice(index + 1).flatMap((part) => part.map((id) => ({ id, error: unsent }))),
  ]);
}

async function postChunks(request: NativeRequest, parts: readonly Id[][]): Promise<BulkResult> {
  const results: BulkResult[] = [];
  for (const [index, part] of parts.entries()) {
    try {
      results.push(await post(request, { ids: part }));
    } catch (error) {
      if (index === 0) throw error;
      return mergeBulk([...results, failedFrom(parts, index, error)]);
    }
  }
  return mergeBulk(results);
}

async function nativeBulk(request: NativeRequest, selection: BulkSelection): Promise<BulkResult> {
  switch (selection.kind) {
    case "ids": {
      const ids = selectedIds(request.resource, selection.ids);
      return postChunks(request, chunk(ids, MAX_IDS_PER_REQUEST));
    }
    case "query": {
      const filter = selectionFilter(selection.query, request.context.mapping);
      const except = uniqBy(selection.except, recordKey);
      await assertMatchingSelectable(request, selection.query, except);
      return post(request, { filter, except });
    }
  }
}

async function attempt(request: FanOutRequest, id: Id): Promise<Outcome> {
  try {
    await request.apply(id);
    return { id };
  } catch (error) {
    const aborted = request.call?.signal?.aborted === true;
    return { id, error: asAdminError(error), halts: aborted || !(error instanceof AdminError) };
  }
}

async function fanOut(request: FanOutRequest, ids: readonly Id[]): Promise<Outcome[]> {
  let halted: AdminError | undefined;
  return mapWithConcurrency(ids, FANOUT_CONCURRENCY, async (id) => {
    if (halted !== undefined) return { id, error: notSentError(halted) };
    const outcome = await attempt(request, id);
    if (outcome.halts === true) halted ??= outcome.error;
    return outcome;
  });
}

async function fanOutBulk(request: FanOutRequest, selection: BulkSelection): Promise<BulkResult> {
  switch (selection.kind) {
    case "ids":
      return classified(await fanOut(request, selectedIds(request.resource, selection.ids)));
    case "query":
      throw new AdminError("server", SELECT_ALL_REFUSAL);
  }
}

async function runBulk(
  request: BulkRequest,
  plan: BulkPlan,
  selection: BulkSelection,
): Promise<BulkResult> {
  const signal = request.call?.signal;
  if (signal?.aborted === true) throw abortError(signal, "notSent");
  if (selection.kind === "query" && request.context.selectAllMatching === false)
    throw new AdminError("unsupported", SELECT_ALL_REFUSAL, { delivery: "notSent" });
  if (selection.kind === "ids" && selection.ids.length === 0) return EMPTY_RESULT;
  const operation = bulkOperation(request.resource, request.context.operations, plan.kind);
  if (operation === undefined) return fanOutBulk({ ...request, apply: plan.apply }, selection);
  return nativeBulk({ ...request, operation, payload: beforeSending(plan.payload) }, selection);
}

function replaces(resource: ResourceDef): boolean {
  const route = resource.writes?.update;
  return route !== undefined && route.partial !== true;
}

function resent(field: FieldDef, value: unknown): unknown {
  return field.type === "relation" && isRecord(value) ? (value["id"] ?? null) : value;
}

function replacement(
  resource: ResourceDef,
  stored: Readonly<Record<string, unknown>>,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const kept = resource.fields.flatMap((field) =>
    field.readOnly ||
    field.name === resource.idField ||
    field.derive !== undefined ||
    field.absentFrom?.includes("update") === true ||
    !Object.hasOwn(stored, field.name)
      ? []
      : [[field.name, resent(field, stored[field.name])] as const],
  );
  return { ...Object.fromEntries(kept), ...data };
}

function updater(
  context: BulkContext,
  resource: ResourceDef,
  data: Record<string, unknown>,
  call: AdapterRequestOptions | undefined,
): (id: Id) => Promise<unknown> {
  const { adapter } = context;
  if (!replaces(resource)) return (id) => adapter.update(resource, id, data, call);
  return async (id) =>
    adapter.update(
      resource,
      id,
      replacement(resource, await adapter.get(resource, id, call), data),
      call,
    );
}

export function updateMany(
  context: BulkContext,
  resource: ResourceDef,
  selection: BulkSelection,
  data: Record<string, unknown>,
  call: AdapterRequestOptions | undefined,
): Promise<BulkResult> {
  const plan: BulkPlan = {
    kind: "update",
    payload: () => ({
      data: context.encodeUpdate === undefined ? data : context.encodeUpdate(data),
    }),
    apply: updater(context, resource, data, call),
  };
  return runBulk({ context, resource, call }, plan, selection);
}

export function deleteMany(
  context: BulkContext,
  resource: ResourceDef,
  selection: BulkSelection,
  call: AdapterRequestOptions | undefined,
): Promise<BulkResult> {
  const plan: BulkPlan = {
    kind: "delete",
    payload: () => ({}),
    apply: (id) => context.adapter.delete(resource, id, call),
  };
  return runBulk({ context, resource, call }, plan, selection);
}
