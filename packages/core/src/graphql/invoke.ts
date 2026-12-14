import type { AdapterRequestOptions, InvokeInput } from "../adapter/types.js";
import type { GeneratedConfig } from "../config/types.js";
import type { Id, OperationDef } from "../model/index.js";
import { AdminError } from "../errors.js";
import { beforeSending } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import { unsupported } from "../internal/unsupported.js";
import { connectionSelection, selection } from "./documents.js";
import { payloadError } from "./errors.js";
import { bulkResponse } from "./responses.js";
import { connectionNode, isList } from "./schema.js";
import type { Field, GraphqlClient } from "./client.js";

type Config = Pick<GeneratedConfig, "resources" | "operations">;

const isWireId = (id: unknown): id is Id => typeof id === "string" || typeof id === "number";

export async function invoke(
  client: GraphqlClient,
  config: Config,
  op: OperationDef,
  input: InvokeInput = {},
  call?: AdapterRequestOptions,
): Promise<unknown> {
  const mutation = op.method !== "get";
  const field = client.lookup(op.id, mutation);
  if (!config.operations.some((o) => o.id === op.id)) unsupported(`Unknown operation ${op.id}`);
  const body = beforeSending(() => {
    if (input.body === undefined) return {};
    if (!isRecord(input.body))
      throw new AdminError("validation", "Operation body must be an object");
    return input.body;
  });
  const values = {
    ...input.query,
    ...input.path,
    ...(client.hasInput(field) ? { [client.conventions.input]: body } : body),
  };
  const isBulk =
    mutation &&
    client.payload(field).rowErrors.length > 0 &&
    field.args.some((a) => a.name === "ids" && isList(a.type));
  if (isBulk) assertIds(values["ids"]);
  const result = await client.one(field, values, mutation, selected(client, config, op, field), {
    ...call,
    meta: {
      ...call?.meta,
      headers: {
        ...input.headers,
        ...(isRecord(call?.meta?.["headers"]) ? call.meta["headers"] : {}),
      },
    },
  });
  if (!mutation) return result;
  const meta = client.payload(field);
  const ids = values["ids"];
  if (isBulk && Array.isArray(ids) && ids.every(isWireId))
    return bulkResponse(result, [...new Set(ids)], meta);
  const error = payloadError(result, meta.errors, meta.inputArguments);
  if (error) throw error;
  return result;
}

function assertIds(ids: unknown): void {
  if (
    !Array.isArray(ids) ||
    !ids.every(
      (id: unknown) => typeof id === "string" || (typeof id === "number" && Number.isFinite(id)),
    )
  )
    throw new AdminError("validation", "Bulk operation ids must be an array of IDs", {
      delivery: "notSent",
    });
}

function selected(client: GraphqlClient, config: Config, op: OperationDef, field: Field) {
  const resource = config.resources.find((r) => r.name === op.resource);
  const target = resource ? client.target(resource) : undefined;
  return connectionNode(field.type, client.conventions)
    ? connectionSelection(client.schema, field, target, client.conventions)
    : selection(client.schema, field.type, target, client.conventions);
}
