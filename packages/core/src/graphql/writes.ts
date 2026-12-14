import type { AdapterRequestOptions } from "../adapter/types.js";
import type { BulkResult, BulkSelection, Id, ResourceDef } from "../model/index.js";
import { AdminError } from "../errors.js";
import { beforeSending } from "../internal/delivery.js";
import { MAX_IDS_PER_REQUEST } from "../internal/limits.js";
import { recordKey } from "../internal/record-key.js";
import { isRecord } from "../primitives/value.js";
import { unsupported } from "../internal/unsupported.js";
import { payloadError, responseError } from "./errors.js";
import { bulkResponse, record } from "./responses.js";
import type { GraphqlClient } from "./client.js";

export async function write(
  client: GraphqlClient,
  r: ResourceDef,
  kind: "create" | "update" | "delete",
  id: Id | undefined,
  input: unknown,
  call?: AdapterRequestOptions,
) {
  if (!r.operations[kind]) unsupported(`${kind} is disabled for ${r.name}`);
  const { conventions } = client;
  const field = client.lookup(client.binding(r)[kind], true);
  const values = {
    ...(id !== undefined && { id: beforeSending(() => recordKey(id)) }),
    ...(input !== undefined && { [conventions.input]: input }),
  };
  const result = await client.one(field, values, true, client.selectionFor(field, r), call);
  const payload = client.payload(field);
  const error = payloadError(result, payload.errors, payload.inputArguments);
  if (error) throw error;
  if (kind === "delete") {
    if (
      result === true ||
      (isRecord(result) &&
        result[conventions.deletedId] != null &&
        String(result[conventions.deletedId]) === String(id))
    )
      return;
    throw responseError("Delete was not confirmed by a deletedId or true result");
  }
  const value = isRecord(result) && payload.node ? result[payload.node] : result;
  return record(value, r);
}

export async function bulk(
  client: GraphqlClient,
  r: ResourceDef,
  kind: "update" | "delete",
  selection: BulkSelection,
  data: unknown,
  call?: AdapterRequestOptions,
): Promise<BulkResult> {
  if (!r.operations[kind]) unsupported(`${kind} is disabled for ${r.name}`);
  if (selection.kind !== "ids") unsupported("GraphQL bulk mutations require explicit IDs");
  const ids = beforeSending(() => [
    ...new Map(selection.ids.map((id) => [recordKey(id), id])).values(),
  ]);
  const binding = client.binding(r);
  const field = client.lookup(kind === "update" ? binding.bulkUpdate : binding.bulkDelete, true);
  const withInput = client.hasInput(field);
  const result: {
    succeeded: Id[];
    failed: BulkResult["failed"][number][];
    unconfirmed: BulkResult["unconfirmed"][number][];
  } = { succeeded: [], failed: [], unconfirmed: [] };
  if (
    kind === "update" &&
    (!isRecord(data) || Object.values(data).every((value) => value === undefined) || !withInput)
  )
    unsupported("Bulk updates require a nonempty input; invoke actions as operations");
  for (let start = 0; start < ids.length; start += MAX_IDS_PER_REQUEST) {
    const chunk = ids.slice(start, start + MAX_IDS_PER_REQUEST);
    try {
      const value = await client.one(
        field,
        { ids: chunk, ...(withInput && { [client.conventions.input]: data }) },
        true,
        client.selectionFor(field, r),
        call,
      );
      const partial = bulkResponse(value, chunk, client.payload(field));
      result.succeeded.push(...partial.succeeded);
      result.failed.push(...partial.failed);
      result.unconfirmed.push(...partial.unconfirmed);
    } catch (cause) {
      const error = cause instanceof AdminError ? cause : responseError("Bulk response failed");
      (error.delivery === "sent" ? result.unconfirmed : result.failed).push(
        ...chunk.map((id) => ({ id, error })),
      );
    }
  }
  return result;
}
