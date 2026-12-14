import type { AdapterCapabilities, AdapterRequestOptions, DataAdapter } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { abortError } from "../internal/abort-error.js";
import { mapWithConcurrency } from "../internal/map-with-concurrency.js";
import type {
  AggregateBucket,
  AggregateRequest,
  EnumValue,
  FieldDef,
  Page,
  Query,
  ResourceDef,
} from "../model/index.js";
import { notFound } from "./not-found.js";
import { conjoin } from "../query/conjoin.js";

type RequestOptions = Pick<AdapterRequestOptions, "signal" | "meta">;

const MAX_FALLBACK_GROUPS = 12;
const FALLBACK_CONCURRENCY = 4;
const TIME_FIELD_TYPES = new Set<FieldDef["type"]>(["date", "datetime"]);
const BOOLEAN_GROUPS: readonly EnumValue[] = [true, false];

export function aggregateMode(
  adapter: DataAdapter,
  reported: AdapterCapabilities,
): NonNullable<AdapterCapabilities["aggregate"]> {
  if (reported.aggregate === "none") return "none";
  if (adapter.aggregate !== undefined && reported.aggregate === "native") return "native";
  return reported.total ? "counts" : "none";
}

function fieldOf(def: ResourceDef, name: string): FieldDef {
  const field = def.fields.find((f) => f.name === name);
  if (field === undefined) throw notFound(`Field "${name}" is not in resource "${def.name}"`);
  return field;
}

function invalid(message: string): AdminError {
  return new AdminError("server", message, { delivery: "notSent" });
}

function assertValid(def: ResourceDef, request: AggregateRequest): void {
  const { metric, groupBy } = request;
  if (metric.field !== undefined) fieldOf(def, metric.field);
  if (metric.fn !== "count" && metric.field === undefined) {
    throw invalid(`Aggregate ${metric.fn} needs a field`);
  }
  if (groupBy === undefined) return;
  const group = fieldOf(def, groupBy.field);
  if (groupBy.bucket !== undefined && !TIME_FIELD_TYPES.has(group.type)) {
    throw invalid(`Field "${group.name}" is not a date and cannot be bucketed by time`);
  }
}

function cannotCount(def: ResourceDef, reason: string): AdminError {
  return new AdminError("unsupported", `Aggregates on "${def.name}" need an endpoint: ${reason}`, {
    delivery: "notSent",
  });
}

function groupValues(def: ResourceDef, field: FieldDef): readonly EnumValue[] {
  const values = field.type === "boolean" ? BOOLEAN_GROUPS : field.enumValues;
  if (values === undefined) throw cannotCount(def, `"${field.name}" has no known values`);
  if (values.length > MAX_FALLBACK_GROUPS) {
    throw cannotCount(def, `"${field.name}" has more than ${MAX_FALLBACK_GROUPS} values`);
  }
  return values;
}

function countPage(capabilities: AdapterCapabilities): Page {
  return capabilities.cursor
    ? { kind: "cursor", first: 1 }
    : { kind: "offset", page: 1, perPage: 1 };
}

function linkedController(signal: AbortSignal | undefined): AbortController {
  const controller = new AbortController();
  if (signal?.aborted) controller.abort(signal.reason);
  signal?.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  return controller;
}

interface CountContext {
  readonly adapter: DataAdapter;
  readonly def: ResourceDef;
  readonly page: Page;
  readonly opts: RequestOptions;
}

async function countMatching(context: CountContext, asked: Query["filters"]): Promise<number> {
  const { adapter, def, page, opts } = context;
  if (opts.signal?.aborted) throw abortError(opts.signal, "notSent");
  const filters = conjoin(asked);
  if (filters === undefined) return 0;
  const result = await adapter.list(def, { filters, sort: [], page }, opts);
  if (result.total === undefined) {
    throw new AdminError("server", `List of "${def.name}" answered without a total`, {
      delivery: "answered",
    });
  }
  return result.total;
}

function countGroups(
  context: CountContext,
  request: AggregateRequest,
  values: readonly EnumValue[],
  field: string,
): Promise<AggregateBucket[]> {
  const filters = request.filters ?? [];
  const controller = linkedController(context.opts.signal);
  const scoped = { ...context, opts: { ...context.opts, signal: controller.signal } };
  return mapWithConcurrency(values, FALLBACK_CONCURRENCY, async (value) => {
    try {
      const count = await countMatching(scoped, [...filters, { field, op: "eq", value }]);
      return { key: String(value), value: count };
    } catch (error) {
      controller.abort(error);
      throw error;
    }
  });
}

function countFallback(
  adapter: DataAdapter,
  def: ResourceDef,
  capabilities: AdapterCapabilities,
  request: AggregateRequest,
  opts: RequestOptions,
): Promise<readonly AggregateBucket[]> {
  const { metric, groupBy } = request;
  if (metric.fn !== "count") throw cannotCount(def, `${metric.fn} is not a count`);
  const context = { adapter, def, page: countPage(capabilities), opts };
  if (groupBy === undefined) {
    return countMatching(context, request.filters ?? []).then((value) => [{ key: null, value }]);
  }
  if (groupBy.bucket !== undefined) throw cannotCount(def, "time series are not counted by lists");
  const field = fieldOf(def, groupBy.field);
  const values = groupValues(def, field);
  if (capabilities.filterOps?.includes("eq") === false) {
    throw cannotCount(def, "lists cannot filter by equality");
  }
  const own = field.filterOps ?? (def.origin === "openapi" ? [] : undefined);
  if (own !== undefined && !own.includes("eq")) {
    throw cannotCount(def, `lists cannot filter by "${field.name}"`);
  }
  return countGroups(context, request, values, field.name);
}

export async function aggregate(
  adapter: DataAdapter,
  def: ResourceDef,
  capabilities: Required<AdapterCapabilities>,
  request: AggregateRequest,
  opts: RequestOptions = {},
): Promise<readonly AggregateBucket[]> {
  assertValid(def, request);
  const asked = request.filters ?? [];
  const filters = conjoin(asked);
  if (filters === undefined) return request.groupBy === undefined ? [{ key: null, value: 0 }] : [];
  return aggregateRouted(
    adapter,
    def,
    capabilities,
    filters === asked ? request : { ...request, filters },
    opts,
  );
}

async function aggregateRouted(
  adapter: DataAdapter,
  def: ResourceDef,
  capabilities: Required<AdapterCapabilities>,
  request: AggregateRequest,
  opts: RequestOptions,
): Promise<readonly AggregateBucket[]> {
  switch (capabilities.aggregate) {
    case "native":
      if (adapter.aggregate !== undefined) {
        try {
          return await adapter.aggregate(def, request, opts);
        } catch (error) {
          if (
            !(error instanceof AdminError) ||
            error.kind !== "unsupported" ||
            error.delivery !== "notSent" ||
            !capabilities.total ||
            request.metric.fn !== "count"
          )
            throw error;
          return countFallback(adapter, def, capabilities, request, opts);
        }
      }
      break;
    case "counts":
      return countFallback(adapter, def, capabilities, request, opts);
  }
  throw cannotCount(def, "the adapter reports no aggregates");
}
