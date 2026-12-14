import { isObjectType } from "graphql";
import type { AdapterRequestOptions } from "../adapter/types.js";
import type { AggregateBucket, AggregateRequest, ResourceDef } from "../model/index.js";
import { unsupported } from "../internal/unsupported.js";
import { connectionSelection, selection } from "./documents.js";
import { responseError } from "./errors.js";
import { filterInput } from "./query.js";
import { connection, plain } from "./responses.js";
import { connectionNode } from "./schema.js";
import type { Field, GraphqlClient } from "./client.js";
import type { ResourceBinding } from "./types.js";

type AggregateBinding = NonNullable<ResourceBinding["aggregates"]>[number];

export async function aggregate(
  client: GraphqlClient,
  r: ResourceDef,
  request: AggregateRequest,
  call?: AdapterRequestOptions,
): Promise<readonly AggregateBucket[]> {
  const declared = client
    .binding(r)
    .aggregates?.find(
      (a) =>
        a.metric.fn === request.metric.fn &&
        a.metric.field === request.metric.field &&
        a.groupBy?.field === request.groupBy?.field &&
        a.groupBy?.bucket === request.groupBy?.bucket,
    );
  if (!declared) unsupported("No declared query matches this aggregate");
  const field = client.lookup(declared.query);
  const args = filteredArguments(client, r, declared, field, request);
  const enumKey = keyReader(client, r, request);
  const { conventions, schema } = client;
  const buckets = new Map<string | null, number>();
  const relay = !!connectionNode(field.type, conventions);
  let after: string | undefined;
  const seen = new Set<string>();
  do {
    const value = await client.one(
      field,
      {
        ...args,
        ...(relay && { [conventions.first]: conventions.pageSize, [conventions.after]: after }),
      },
      false,
      relay
        ? connectionSelection(schema, field, undefined, conventions)
        : selection(schema, field.type, undefined, conventions),
      call,
    );
    const page = relay
      ? connection(value, plain, client.totalMode(field), conventions)
      : { items: Array.isArray(value) ? value.map(plain) : [plain(value)] };
    for (const row of page.items) {
      const key = declared.key ? row[declared.key] : null;
      const amount = row[declared.value];
      if (
        (key !== null && typeof key !== "string" && typeof key !== "number") ||
        typeof amount !== "number" ||
        !Number.isFinite(amount)
      )
        throw responseError("Malformed aggregate bucket");
      const normalized = key === null ? null : enumKey(String(key));
      if (buckets.has(normalized) && !["count", "sum"].includes(request.metric.fn))
        throw responseError("Duplicate non-additive aggregate bucket");
      buckets.set(normalized, (buckets.get(normalized) ?? 0) + amount);
    }
    after = "nextCursor" in page ? page.nextCursor : undefined;
    if (after !== undefined && seen.has(after))
      throw responseError("Aggregate pagination repeated a cursor");
    if (after !== undefined) seen.add(after);
  } while (after !== undefined);
  return [...buckets].map(([key, value]) => ({ key, value }));
}

function filteredArguments(
  client: GraphqlClient,
  r: ResourceDef,
  declared: AggregateBinding,
  field: Field,
  request: AggregateRequest,
): Record<string, unknown> {
  const args: Record<string, unknown> = { ...declared.arguments };
  if (!request.filters?.length) return args;
  if (!declared.filterArgument) unsupported("This aggregate does not declare filters");
  const binding = client.binding(r);
  const output = client.schema.getType(binding.type);
  args[declared.filterArgument] = filterInput(
    field,
    request.filters,
    declared.filterArgument,
    binding.filterValues,
    output && isObjectType(output) ? output : undefined,
  );
  return args;
}

function keyReader(
  client: GraphqlClient,
  r: ResourceDef,
  request: AggregateRequest,
): (key: string) => string {
  const wire = request.groupBy && client.binding(r).filterValues?.[request.groupBy.field];
  return (key) => {
    if (!wire) return key;
    const value = Object.keys(wire).find((name) => String(wire[name]) === key);
    if (value === undefined) throw responseError("Aggregate key is not a declared enum value");
    return value;
  };
}
