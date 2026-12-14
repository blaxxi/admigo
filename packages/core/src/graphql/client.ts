import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import { getNamedType, isNonNullType, isObjectType } from "graphql";
import type { GraphQLField, GraphQLSchema } from "graphql";
import type { AdapterRequestOptions } from "../adapter/types.js";
import type { GeneratedConfig } from "../config/types.js";
import type { ResourceDef } from "../model/index.js";
import { AdminError } from "../errors.js";
import { beforeSending } from "../internal/delivery.js";
import { isRecord } from "../primitives/value.js";
import { unsupported } from "../internal/unsupported.js";
import { document, selection } from "./documents.js";
import type { CallField, Target } from "./documents.js";
import { record } from "./responses.js";
import { readSchema } from "./schema.js";
import { transport } from "./transport.js";
import type { GraphqlAdapterOptions, MutationPayload, ResourceBinding } from "./types.js";

export type Field = GraphQLField<unknown, unknown>;
type TotalMode = "absent" | "required" | "optional";
type Send = ReturnType<typeof transport>;
type Values = Readonly<Record<string, unknown>>;

export interface GraphqlClient {
  readonly schema: GraphQLSchema;
  readonly conventions: GraphqlConventions;
  readonly queries: Readonly<Record<string, Field>>;
  readonly send: Send;
  binding(resource: ResourceDef): ResourceBinding;
  target(resource: ResourceDef): Target;
  lookup(name: string | undefined, mutation?: boolean): Field;
  totalMode(field: Field): TotalMode;
  payload(field: Field): MutationPayload;
  run(
    mutation: boolean,
    calls: readonly CallField[],
    call?: AdapterRequestOptions,
    aliases?: boolean,
  ): ReturnType<Send>;
  one(
    field: Field,
    values: Values,
    mutation: boolean,
    selected?: ReturnType<typeof selection>,
    call?: AdapterRequestOptions,
  ): Promise<unknown>;
  selectionFor(field: Field, resource: ResourceDef): ReturnType<typeof selection>;
  hasInput(field: Field): boolean;
  decodeNode(value: unknown, resource: ResourceDef): ReturnType<typeof record> | undefined;
}

export function createGraphqlClient(
  config: Pick<GeneratedConfig, "dataSource" | "resources">,
  options: GraphqlAdapterOptions,
): GraphqlClient {
  const conventions = options.metadata.conventions ?? relay;
  const schema = readSchema(options.metadata.schema);
  const queries = schema.getQueryType()?.getFields() ?? {};
  const mutations = schema.getMutationType()?.getFields() ?? {};
  const send = transport(config.dataSource.baseUrl, options);
  const binding = (r: ResourceDef): ResourceBinding => {
    const result = options.metadata.resources[r.name];
    if (!result) return unsupported(`No GraphQL binding for ${r.name}`);
    return result;
  };
  const related = new Map(
    config.resources.map((r) => [
      binding(r).type,
      { resource: r, displayFields: binding(r).displayFields },
    ]),
  );
  const target = (r: ResourceDef): Target => ({ type: binding(r).type, resource: r, related });
  const run: GraphqlClient["run"] = (mutation, calls, call, aliases = false) => {
    const prepared = beforeSending(() => document(schema, mutation, calls));
    return send({ ...prepared, ...(aliases && { aliases: calls.map((_, i) => `r${i}`) }) }, call);
  };
  return {
    schema,
    conventions,
    queries,
    send,
    binding,
    target,
    run,
    lookup(name, mutation = false) {
      const field = name && (mutation ? mutations : queries)[name];
      if (!field) return unsupported(`GraphQL operation ${name ?? "(undeclared)"} is unavailable`);
      return field;
    },
    totalMode(field) {
      const type = getNamedType(field.type);
      const count = isObjectType(type) && type.getFields()[conventions.totalCount];
      return !count ? "absent" : isNonNullType(count.type) ? "required" : "optional";
    },
    payload: (field) =>
      options.metadata.mutations[field.name] ??
      unsupported(`No mutation payload metadata for ${field.name}`),
    async one(
      field,
      values,
      mutation,
      selected = selection(schema, field.type, undefined, conventions),
      call,
    ) {
      return (await run(mutation, [{ field, values, selection: selected }], call)).data["r0"];
    },
    selectionFor: (field, r) => selection(schema, field.type, target(r), conventions),
    hasInput: (field) => field.args.some((a) => a.name === conventions.input),
    decodeNode(value, r) {
      if (
        value === null ||
        (isRecord(value) &&
          value["__typename"] !== undefined &&
          value["__typename"] !== binding(r).type)
      )
        return undefined;
      return record(value, r);
    },
  };
}

export function notFound(): AdminError {
  return new AdminError("notFound", "GraphQL record was not found", {
    status: 404,
    delivery: "answered",
  });
}
