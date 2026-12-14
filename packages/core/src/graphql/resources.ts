import { getNamedType, isEnumType, isInputObjectType, isNonNullType, isObjectType } from "graphql";
import type { GraphQLField, GraphQLObjectType, GraphQLSchema } from "graphql";
import type { ResourceDef } from "../model/index.js";
import { labelFromName } from "../primitives/name.js";
import { buildField, issue } from "./fields.js";
import type { FieldContext } from "./fields.js";
import { listFields } from "./list-metadata.js";
import { mutationPayload } from "./payload.js";
import { belongsTo, hasMany } from "./relations.js";
import { connectionNode, nodeObject } from "./schema.js";
import { inputFields } from "./operations.js";
import type { Association, Usage } from "./operations.js";
import type { ResourceBinding } from "./types.js";

type Field = GraphQLField<unknown, unknown>;
type Fields = Readonly<Record<string, Field>>;

const OPERATION_KEYS = [
  "list",
  "get",
  "create",
  "update",
  "delete",
  "bulkUpdate",
  "bulkDelete",
] as const;
const CRUD = ["create", "update", "delete"] as const;

interface Scope {
  readonly ctx: FieldContext;
  readonly queries: Fields;
  readonly mutations: Fields;
  readonly associated: Map<string, Association>;
  readonly declaredQueries: Set<string>;
}

export function graphqlResources(
  ctx: FieldContext,
  schema: GraphQLSchema,
  bindings: Record<string, ResourceBinding>,
): { readonly resources: ResourceDef[]; readonly usage: Usage } {
  const scope: Scope = {
    ctx,
    queries: schema.getQueryType()?.getFields() ?? {},
    mutations: schema.getMutationType()?.getFields() ?? {},
    associated: new Map(),
    declaredQueries: new Set([ctx.conventions.node, ctx.conventions.nodes]),
  };
  const resources: ResourceDef[] = [];
  for (const [name, original] of Object.entries(bindings)) {
    const type = schema.getType(original.type);
    if (!type || !isObjectType(type)) {
      issue(ctx, `resources.${name}.type`, "Resource type is not an object", name);
      delete bindings[name];
      continue;
    }
    const binding = linkedBinding(scope, name, type, original);
    bindings[name] = binding;
    checkBinding(scope, name, binding);
    resources.push(resourceDef(scope, name, type, binding));
  }
  return {
    resources,
    usage: { associated: scope.associated, declaredQueries: scope.declaredQueries },
  };
}

function linkedBinding(
  { ctx, queries, mutations, associated, declaredQueries }: Scope,
  name: string,
  type: GraphQLObjectType,
  original: ResourceBinding,
): ResourceBinding {
  const binding = { ...original };
  for (const kind of CRUD) {
    const inferred = `${kind}${type.name}`;
    if (binding[kind] === undefined && mutations[inferred]) binding[kind] = inferred;
  }
  for (const key of OPERATION_KEYS) {
    const target = binding[key];
    if (!target) continue;
    const field = (key === "list" || key === "get" ? queries : mutations)[target];
    if (!field) {
      issue(ctx, `resources.${name}.${key}`, `Unknown GraphQL field ${target}`, name);
      delete binding[key];
    } else if (
      key === "bulkUpdate" &&
      !field.args.some(
        (a) => a.name === ctx.conventions.input && isInputObjectType(getNamedType(a.type)),
      )
    ) {
      issue(
        ctx,
        `resources.${name}.${key}`,
        "bulkUpdate requires an input object; invoke actions as operations",
        name,
      );
      delete binding[key];
    } else if (key === "list" || key === "get") {
      declaredQueries.add(target);
      associated.set(target, { resource: name, crud: key });
    } else {
      associated.set(target, {
        resource: name,
        ...((key === "create" || key === "update" || key === "delete") && { crud: key }),
      });
    }
  }
  return binding;
}

function checkBinding(
  { ctx, queries, mutations, declaredQueries }: Scope,
  name: string,
  binding: ResourceBinding,
) {
  const { conventions } = ctx;
  const list = binding.list && queries[binding.list];
  if (list)
    for (const arg of list.args)
      if (
        isNonNullType(arg.type) &&
        arg.defaultValue === undefined &&
        ![conventions.first, conventions.after, conventions.filter, conventions.order].includes(
          arg.name,
        )
      )
        issue(
          ctx,
          `Query.${list.name}.${arg.name}`,
          "Required list argument cannot be inferred from Query",
          name,
        );
  for (const kind of CRUD) {
    const mutationName = binding[kind];
    const mutation = mutationName && mutations[mutationName];
    if (!mutation) continue;
    const payload = getNamedType(mutation.type);
    const payloadFields = isObjectType(payload) ? payload.getFields() : {};
    const supported =
      kind === "delete"
        ? !!payloadFields[conventions.deletedId] || payload.name === "Boolean"
        : payload.name === binding.type ||
          !!mutationPayload(mutation, binding.type, conventions).node;
    if (!supported)
      issue(
        ctx,
        `Mutation.${mutation.name}`,
        "CRUD result must be a node, a payload with node/deletedId, or a delete Boolean",
        name,
      );
    if (
      isObjectType(payload) &&
      payload.name !== binding.type &&
      !payloadFields["errors"] &&
      !payloadFields[conventions.userErrors]
    )
      issue(
        ctx,
        `Mutation.${mutation.name}`,
        "Mutation payload does not declare errors or userErrors",
        name,
      );
  }
  for (const aggregate of binding.aggregates ?? []) {
    if (queries[aggregate.query]) declaredQueries.add(aggregate.query);
    else
      issue(
        ctx,
        `resources.${name}.aggregates`,
        `Unknown aggregate query ${aggregate.query}`,
        name,
      );
  }
}

function resourceDef(
  { ctx, queries, mutations }: Scope,
  name: string,
  type: GraphQLObjectType,
  binding: ResourceBinding,
): ResourceDef {
  const { conventions } = ctx;
  const create = binding.create && mutations[binding.create];
  const update = binding.update && mutations[binding.update];
  const createFields = create ? inputFields(ctx, create) : [];
  const writable = [...createFields, ...(update ? inputFields(ctx, update) : [])];
  const fields = Object.values(type.getFields())
    .filter((f) => !connectionNode(f.type, conventions))
    .map((f) => {
      const built = buildField(ctx, f.name, f.type, `${type.name}.${f.name}`, [type.name]);
      const named = getNamedType(f.type);
      if (isEnumType(named) && named.name.endsWith("Status"))
        issue(
          ctx,
          `${type.name}.${f.name}`,
          "Status values are known; allowed lifecycle transitions and terminal states are not",
          name,
          f.name,
        );
      return {
        ...belongsTo(ctx, type, built, binding, name),
        readOnly: !writable.some((i) => i.name === f.name),
        required: createFields.find((i) => i.name === f.name)?.required ?? false,
      };
    });
  const relations = hasMany(ctx, type, binding, name);
  return {
    name,
    label: labelFromName(name),
    path: binding.list ?? type.name,
    idField: "id",
    search: false,
    fields: listFields(
      ctx,
      binding.list ? queries[binding.list] : undefined,
      fields,
      type,
      binding,
      name,
    ),
    ...(relations.length > 0 && { relations }),
    operations: {
      list: !!binding.list,
      get:
        !!binding.get ||
        ((!!queries[conventions.node] || !!queries[conventions.nodes]) && nodeObject(type)),
      create: !!binding.create,
      update: !!binding.update,
      delete: !!binding.delete,
    },
  };
}
