import { isObjectType } from "graphql";
import type { RelatedListRequest } from "../adapter/types.js";
import type { ListResult } from "../model/index.js";
import { beforeSending } from "../internal/delivery.js";
import { recordKey } from "../internal/record-key.js";
import { isRecord } from "../primitives/value.js";
import { unsupported } from "../internal/unsupported.js";
import { connectionSelection, document } from "./documents.js";
import { responseError } from "./errors.js";
import { queryArguments } from "./query.js";
import { connection, record } from "./responses.js";
import { connectionNode } from "./schema.js";
import { notFound } from "./client.js";
import type { GraphqlClient } from "./client.js";

export async function listRelated(
  client: GraphqlClient,
  { parent, parentId, relation, child, query, ...call }: RelatedListRequest,
): Promise<ListResult> {
  const { schema, conventions } = client;
  const b = client.binding(parent);
  const type = schema.getType(b.type);
  const nested = type && isObjectType(type) && type.getFields()[relation.name];
  if (!nested || connectionNode(nested.type, conventions)?.name !== client.binding(child).type)
    unsupported("Relation is not a declared connection");
  const field = client.lookup(b.get ?? conventions.node);
  const childDoc = beforeSending(() =>
    document(schema, false, [
      {
        field: nested,
        values: queryArguments(nested, query, child, client.binding(child), conventions),
        selection: connectionSelection(schema, nested, client.target(child), conventions),
        parent: { field, values: { id: recordKey(parentId) }, type: b.type },
      },
    ]),
  );
  const body = await client.send(childDoc, call);
  const value = body.data["r0"];
  if (
    value === null ||
    (isRecord(value) && value["__typename"] !== undefined && value["__typename"] !== b.type)
  )
    throw notFound();
  if (!isRecord(value)) throw responseError("Malformed relation parent");
  return connection(
    value[relation.name],
    (v) => record(v, child),
    client.totalMode(nested),
    conventions,
  );
}
