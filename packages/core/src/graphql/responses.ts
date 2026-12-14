import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import type { BulkResult, Id, ListResult, PlainRecord, ResourceDef } from "../model/index.js";
import { AdminError } from "../errors.js";
import type { MutationPayload } from "./types.js";
import { isRecord } from "../primitives/value.js";
import { payloadError, responseError } from "./errors.js";

function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (!isRecord(value)) return value;
  return cleanRecord(value);
}

function cleanRecord(value: PlainRecord): PlainRecord {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "__typename")
      .map(([key, child]) => [key, clean(child)]),
  );
}

export function record(value: unknown, resource: ResourceDef): PlainRecord {
  if (!isRecord(value) || !["string", "number"].includes(typeof value[resource.idField]))
    throw responseError(`Malformed ${resource.name} record`);
  return cleanRecord(value);
}

export function connection(
  value: unknown,
  decode: (value: unknown) => PlainRecord,
  total: "required" | "optional" | "absent",
  conventions: GraphqlConventions = relay,
): ListResult {
  if (!isRecord(value)) throw responseError("Malformed connection");
  const edges = value[conventions.edges];
  const nodes = value[conventions.nodes];
  const page = value[conventions.pageInfo];
  if ((!Array.isArray(edges) && !Array.isArray(nodes)) || !isRecord(page))
    throw responseError("Malformed Relay connection");
  if (
    typeof page[conventions.hasNextPage] !== "boolean" ||
    (page[conventions.hasNextPage] && typeof page[conventions.endCursor] !== "string")
  )
    throw responseError("Malformed Relay pageInfo");
  const count = value[conventions.totalCount];
  const cursor = page[conventions.endCursor];
  const hasTotal = total !== "absent" && !(total === "optional" && count === null);
  if (hasTotal && (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0))
    throw responseError("Malformed totalCount");
  return {
    items: Array.isArray(edges)
      ? edges.map((edge) => {
          if (!isRecord(edge)) throw responseError("Malformed Relay edge");
          if (edge[conventions.node] === null)
            throw new AdminError("server", "Null Relay edge node: the server omitted a record", {
              delivery: "answered",
            });
          return decode(edge[conventions.node]);
        })
      : Array.isArray(nodes)
        ? nodes.map(decode)
        : [],
    ...(hasTotal && typeof count === "number" && { total: count }),
    ...(page[conventions.hasNextPage] === true &&
      typeof cursor === "string" && { nextCursor: cursor }),
  };
}

export function bulkResponse(
  value: unknown,
  ids: readonly Id[],
  payload: MutationPayload,
): BulkResult {
  const result: {
    succeeded: Id[];
    failed: BulkResult["failed"][number][];
    unconfirmed: BulkResult["unconfirmed"][number][];
  } = { succeeded: [], failed: [], unconfirmed: [] };
  const rows = isRecord(value) && Array.isArray(value["results"]) ? value["results"] : [];
  const chunkError = payloadError(value, payload.errors, payload.inputArguments);
  if (chunkError && rows.length === 0)
    return {
      succeeded: [],
      failed: chunkError.delivery === "sent" ? [] : ids.map((id) => ({ id, error: chunkError })),
      unconfirmed:
        chunkError.delivery === "sent" ? ids.map((id) => ({ id, error: chunkError })) : [],
    };
  for (const id of ids) {
    const found = rows.filter((row) => isRecord(row) && String(row["id"]) === String(id));
    const row = found[0];
    if (
      found.length !== 1 ||
      !isRecord(row) ||
      !payload.rowErrors.some((field) => Array.isArray(row[field]))
    ) {
      result.unconfirmed.push({
        id,
        error: responseError("Bulk item outcome is missing or ambiguous"),
      });
      continue;
    }
    const error = payloadError(row, payload.rowErrors, payload.inputArguments);
    if (error) (error.delivery === "sent" ? result.unconfirmed : result.failed).push({ id, error });
    else if (chunkError)
      result.unconfirmed.push({
        id,
        error: responseError(`Contradictory bulk outcome: ${chunkError.message}`),
      });
    else result.succeeded.push(id);
  }
  return result;
}

export function plain(value: unknown): PlainRecord {
  if (!isRecord(value)) throw responseError("Expected an object");
  return cleanRecord(value);
}
