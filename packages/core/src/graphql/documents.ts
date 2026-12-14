import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import {
  Kind,
  getVariableValues,
  OperationTypeNode,
  getNamedType,
  isAbstractType,
  isLeafType,
  isNonNullType,
  isObjectType,
  parseType,
  print,
  validate,
} from "graphql";
import type {
  ArgumentNode,
  DocumentNode,
  FragmentDefinitionNode,
  FieldNode,
  GraphQLField,
  GraphQLSchema,
  GraphQLType,
  SelectionNode,
  SelectionSetNode,
  VariableDefinitionNode,
} from "graphql";
import type { FieldDef, ResourceDef } from "../model/index.js";
import { AdminError } from "../errors.js";
import { connectionNode } from "./schema.js";

const MAX_SELECTION_DEPTH = 6;

const name = (value: string) => ({ kind: Kind.NAME, value }) as const;
export const selections = (nodes: readonly SelectionNode[]): SelectionSetNode => ({
  kind: Kind.SELECTION_SET,
  selections: nodes,
});
export const fieldNode = (value: string, children?: SelectionSetNode): FieldNode => ({
  kind: Kind.FIELD,
  name: name(value),
  ...(children && { selectionSet: children }),
});

export interface Target {
  readonly type: string;
  readonly resource: ResourceDef;
  readonly related: ReadonlyMap<
    string,
    { readonly resource: ResourceDef; readonly displayFields?: readonly string[] }
  >;
}

export function selection(
  schema: GraphQLSchema,
  type: GraphQLType,
  target?: Target,
  conventions: GraphqlConventions = relay,
  seen: readonly string[] = [],
  selectedFields?: readonly FieldDef[],
): SelectionSetNode | undefined {
  const named = getNamedType(type);
  if (isLeafType(named)) return;
  if (seen.includes(named.name) || seen.length > MAX_SELECTION_DEPTH)
    return selections([fieldNode("__typename")]);
  const next = [...seen, named.name];
  if (isAbstractType(named)) {
    if (!target)
      return selections([
        fieldNode("__typename"),
        ...("getFields" in named && named.getFields()["id"] ? [fieldNode("id")] : []),
      ]);
    const types = schema.getPossibleTypes(named).filter((t) => !target || t.name === target.type);
    return selections([
      fieldNode("__typename"),
      ...types.map((t): SelectionNode => ({
        kind: Kind.INLINE_FRAGMENT,
        typeCondition: { kind: Kind.NAMED_TYPE, name: name(t.name) },
        selectionSet:
          selection(schema, t, target, conventions, next) ?? selections([fieldNode("__typename")]),
      })),
    ]);
  }
  if (!isObjectType(named)) return selections([fieldNode("__typename")]);
  const related = seen.length > 0 && target?.related.get(named.name);
  const display =
    related &&
    new Set([
      related.resource.idField,
      ...(related.displayFields ?? ["name", "title", "label", "code"]),
    ]);
  const metadata =
    related && named.name !== target?.type
      ? related.resource.fields.filter((f) => display && display.has(f.name))
      : (selectedFields ?? (target?.type === named.name ? target.resource.fields : undefined));
  const wanted = metadata && new Set(metadata.filter((f) => !f.writeOnly).map((f) => f.name));
  if (wanted && target?.type === named.name) wanted.add(target.resource.idField);
  const fields = Object.values(named.getFields()).filter(
    (f) =>
      (!wanted || wanted.has(f.name)) &&
      !connectionNode(f.type, conventions) &&
      !f.args.some((a) => isNonNullType(a.type) && a.defaultValue === undefined),
  );
  return selections(
    fields.length
      ? fields.map((f) => {
          const definition = metadata?.find((item) => item.name === f.name);
          const children = definition?.fields ?? definition?.items?.fields;
          return fieldNode(f.name, selection(schema, f.type, target, conventions, next, children));
        })
      : [fieldNode("__typename")],
  );
}

export function connectionSelection(
  schema: GraphQLSchema,
  field: GraphQLField<unknown, unknown>,
  target?: Target,
  conventions: GraphqlConventions = relay,
): SelectionSetNode {
  const type = getNamedType(field.type);
  const node = connectionNode(field.type, conventions);
  if (!node || !isObjectType(type))
    throw new AdminError("unsupported", "Expected a Relay connection", { delivery: "notSent" });
  return selections([
    ...(type.getFields()[conventions.edges]
      ? [
          fieldNode(
            conventions.edges,
            selections([fieldNode(conventions.node, selection(schema, node, target, conventions))]),
          ),
        ]
      : [fieldNode(conventions.nodes, selection(schema, node, target, conventions))]),
    fieldNode(
      conventions.pageInfo,
      selections([fieldNode(conventions.hasNextPage), fieldNode(conventions.endCursor)]),
    ),
    ...(type.getFields()[conventions.totalCount] ? [fieldNode(conventions.totalCount)] : []),
  ]);
}

export interface CallField {
  readonly field: GraphQLField<unknown, unknown>;
  readonly values: Readonly<Record<string, unknown>>;
  readonly selection?: SelectionSetNode;
  readonly parent?: {
    readonly field: GraphQLField<unknown, unknown>;
    readonly values: Readonly<Record<string, unknown>>;
    readonly type: string;
  };
}

export function document(schema: GraphQLSchema, mutation: boolean, calls: readonly CallField[]) {
  const definitions: VariableDefinitionNode[] = [];
  const variables: Record<string, unknown> = {};
  function argumentsFor(
    field: GraphQLField<unknown, unknown>,
    values: Readonly<Record<string, unknown>>,
    prefix: string,
  ): ArgumentNode[] {
    return Object.entries(values).flatMap(([key, value]) => {
      if (value === undefined) return [];
      const arg = field.args.find((a) => a.name === key);
      if (!arg)
        throw new AdminError("unsupported", `Unknown argument ${field.name}.${key}`, {
          delivery: "notSent",
        });
      const variable = { kind: Kind.VARIABLE, name: name(`${prefix}_${arg.name}`) } as const;
      definitions.push({
        kind: Kind.VARIABLE_DEFINITION,
        variable,
        type: parseType(String(arg.type)),
      });
      variables[variable.name.value] = value;
      return [{ kind: Kind.ARGUMENT, name: name(arg.name), value: variable }];
    });
  }
  const fragments: FragmentDefinitionNode[] = [];
  const shared = new Map<string, string>();
  function sharedSelection(call: CallField): SelectionSetNode | undefined {
    if (mutation || calls.length < 2 || !call.selection || call.parent) return call.selection;
    const type = getNamedType(call.field.type);
    const key = `${type.name}:${print(call.selection)}`;
    let fragment = shared.get(key);
    if (!fragment) {
      fragment = `Fields${fragments.length}`;
      shared.set(key, fragment);
      fragments.push({
        kind: Kind.FRAGMENT_DEFINITION,
        name: name(fragment),
        typeCondition: { kind: Kind.NAMED_TYPE, name: name(type.name) },
        selectionSet: call.selection,
      });
    }
    return selections([{ kind: Kind.FRAGMENT_SPREAD, name: name(fragment) }]);
  }
  const fields = calls.map((call, index): FieldNode => {
    const child = {
      ...fieldNode(call.field.name, sharedSelection(call)),
      arguments: argumentsFor(call.field, call.values, `v${index}`),
    };
    if (!call.parent) return { ...child, alias: name(`r${index}`) };
    const parent = call.parent;
    return {
      ...fieldNode(
        parent.field.name,
        selections([
          fieldNode("__typename"),
          {
            kind: Kind.INLINE_FRAGMENT,
            typeCondition: { kind: Kind.NAMED_TYPE, name: name(parent.type) },
            selectionSet: selections([child]),
          },
        ]),
      ),
      alias: name(`r${index}`),
      arguments: argumentsFor(parent.field, parent.values, `p${index}`),
    };
  });
  const doc: DocumentNode = {
    kind: Kind.DOCUMENT,
    definitions: [
      {
        kind: Kind.OPERATION_DEFINITION,
        operation: mutation ? OperationTypeNode.MUTATION : OperationTypeNode.QUERY,
        name: name("Admigo"),
        variableDefinitions: definitions,
        selectionSet: selections(fields),
      },
      ...fragments,
    ],
  };
  const errors = validate(schema, doc);
  if (errors.length)
    throw new AdminError("unsupported", errors.map((e) => e.message).join("; "), {
      delivery: "notSent",
    });
  const coerced = getVariableValues(schema, definitions, variables);
  if (coerced.errors)
    throw new AdminError("validation", coerced.errors.map((e) => e.message).join("; "), {
      delivery: "notSent",
    });
  return { query: print(doc), variables, mutation };
}
