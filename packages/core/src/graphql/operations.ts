import { getNamedType, isInputObjectType, isNonNullType } from "graphql";
import type { GraphQLField } from "graphql";
import type { FieldDef, OperationDef } from "../model/index.js";
import { labelFromName, splitWords } from "../primitives/name.js";
import { buildField, issue } from "./fields.js";
import type { FieldContext } from "./fields.js";
import { mutationPayload } from "./payload.js";
import type { MutationPayload, ResourceBinding } from "./types.js";

type Field = GraphQLField<unknown, unknown>;
type Fields = Readonly<Record<string, Field>>;

export interface Association {
  readonly resource: string;
  readonly crud?: OperationDef["crud"];
}

export interface Usage {
  readonly associated: ReadonlyMap<string, Association>;
  readonly declaredQueries: ReadonlySet<string>;
}

export function inputFields(ctx: FieldContext, field: Field): readonly FieldDef[] {
  const input = field.args.find((a) => a.name === ctx.conventions.input);
  const type = input && getNamedType(input.type);
  if (type && isInputObjectType(type)) {
    return Object.values(type.getFields()).map((f) => ({
      ...buildField(ctx, f.name, f.type, `${type.name}.${f.name}`),
      ...(f.defaultValue !== undefined && { default: f.defaultValue, required: false }),
    }));
  }
  return field.args
    .filter((a) => a.name !== "id")
    .map((a) => ({
      ...buildField(ctx, a.name, a.type, `${field.name}.${a.name}`),
      ...(a.defaultValue !== undefined && { default: a.defaultValue, required: false }),
    }));
}

function operation(
  ctx: FieldContext,
  field: Field,
  mutation: boolean,
  resource?: string,
  crud?: OperationDef["crud"],
): OperationDef {
  const fields = inputFields(ctx, field);
  const id = field.args.find((a) => a.name === "id");
  return {
    id: field.name,
    method: mutation ? "post" : "get",
    path: field.name,
    label: labelFromName(field.name),
    tags: [],
    ...(field.description && { summary: field.description }),
    ...(resource && { resource }),
    ...(crud && { crud }),
    scope: id ? "member" : resource ? "collection" : "other",
    params: id
      ? [
          {
            name: "id",
            in: "path",
            required: isNonNullType(id.type),
            field: buildField(ctx, "id", id.type, `${field.name}.id`),
          },
        ]
      : [],
    ...(fields.length > 0 && {
      body: {
        contentTypes: ["application/json"],
        fields,
        fieldsByContentType: { "application/json": fields },
        required: fields.some((f) => f.required),
      },
    }),
  };
}

export function graphqlOperations(
  ctx: FieldContext,
  queries: Fields,
  mutations: Fields,
  usage: Usage,
): OperationDef[] {
  const operations: OperationDef[] = [];
  for (const field of Object.values(mutations)) {
    const match = usage.associated.get(field.name);
    const resource =
      match?.resource ??
      [...ctx.resources].find(
        ([type]) =>
          splitWords(field.name).slice(1).join("").toLowerCase() ===
          splitWords(type).join("").toLowerCase(),
      )?.[1];
    if (!resource)
      issue(ctx, `Mutation.${field.name}`, "Mutation resource and intent require a declaration");
    operations.push(operation(ctx, field, true, resource, match?.crud));
  }
  for (const field of Object.values(queries)) {
    if (!usage.declaredQueries.has(field.name))
      issue(
        ctx,
        `Query.${field.name}`,
        "Query semantics require an explicit resource or aggregate declaration",
      );
    if (field.name === ctx.conventions.node || field.name === ctx.conventions.nodes) continue;
    const match = usage.associated.get(field.name);
    operations.push(operation(ctx, field, false, match?.resource, match?.crud));
  }
  return operations;
}

export function mutationPayloads(
  mutations: Fields,
  operations: readonly OperationDef[],
  bindings: Readonly<Record<string, ResourceBinding>>,
  ctx: Pick<FieldContext, "conventions">,
): Record<string, MutationPayload> {
  return Object.fromEntries(
    Object.values(mutations).map((field) => {
      const resource = operations.find(
        (op) => op.id === field.name && op.method === "post",
      )?.resource;
      return [
        field.name,
        mutationPayload(field, resource ? bindings[resource]?.type : undefined, ctx.conventions),
      ];
    }),
  );
}
