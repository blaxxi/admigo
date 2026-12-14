import type { DataAdapter } from "../adapter/types.js";
import type { GeneratedConfig } from "../config/types.js";
import { unsupported } from "../internal/unsupported.js";
import { connectionSelection } from "./documents.js";
import { queryArguments } from "./query.js";
import { connection, record } from "./responses.js";
import { createGraphqlClient, notFound } from "./client.js";
import { getMany } from "./get-many.js";
import { bulk, write } from "./writes.js";
import { listRelated } from "./related.js";
import { invoke } from "./invoke.js";
import { aggregate } from "./aggregate.js";
import type { GraphqlAdapterOptions } from "./types.js";

export function createGraphqlAdapter(
  config: Pick<GeneratedConfig, "dataSource" | "resources" | "operations">,
  options: GraphqlAdapterOptions,
): Required<Omit<DataAdapter, "validate" | "permissions">> {
  const client = createGraphqlClient(config, options);
  const { schema, conventions, queries } = client;
  return {
    diagnostics: (r) => (options.issues ?? []).filter((i) => i.resource === r.name),
    capabilities(r) {
      const b = client.binding(r);
      const list = b.list && queries[b.list];
      const total = !!list && client.totalMode(list) === "required";
      return {
        getMany: r.operations.get ? "native" : "none",
        bulk:
          (!r.operations.update || !!b.bulkUpdate) &&
          (!r.operations.delete || !!b.bulkDelete) &&
          !!(b.bulkUpdate || b.bulkDelete)
            ? "native"
            : "none",
        selectAllMatching: false,
        search: false,
        cursor: !!list,
        total,
        writes: r.operations.create || r.operations.update || r.operations.delete,
        validateOnly: false,
        filterOps: [...new Set(r.fields.flatMap((f) => f.filterOps ?? []))],
        aggregate: b.aggregates?.length ? "native" : total ? "counts" : "none",
        hourBuckets: b.aggregates?.some((item) => item.groupBy?.bucket === "hour") === true,
      };
    },
    async list(r, q, call) {
      if (!r.operations.list) unsupported(`List is disabled for ${r.name}`);
      const b = client.binding(r);
      const field = client.lookup(b.list);
      const value = await client.one(
        field,
        queryArguments(field, q, r, b, conventions),
        false,
        connectionSelection(schema, field, client.target(r), conventions),
        call,
      );
      return connection(value, (v) => record(v, r), client.totalMode(field), conventions);
    },
    async get(r, id, call) {
      const value = (await getMany(client, r, [id], call)).records[0];
      if (!value) throw notFound();
      return value;
    },
    getMany: (r, ids, call) => getMany(client, r, ids, call),
    create: async (r, data, call) =>
      record(await write(client, r, "create", undefined, data, call), r),
    update: async (r, id, data, call) =>
      record(await write(client, r, "update", id, data, call), r),
    delete: async (r, id, call) => {
      await write(client, r, "delete", id, undefined, call);
    },
    updateMany: (r, selection, data, call) => bulk(client, r, "update", selection, data, call),
    deleteMany: (r, selection, call) => bulk(client, r, "delete", selection, undefined, call),
    listRelated: (request) => listRelated(client, request),
    invoke: (op, input, call) => invoke(client, config, op, input, call),
    aggregate: (r, request, call) => aggregate(client, r, request, call),
  };
}
