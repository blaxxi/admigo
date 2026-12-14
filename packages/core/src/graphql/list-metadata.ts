import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import { getNamedType, isEnumType, isInputObjectType, coerceInputValue } from "graphql";
import type { GraphQLField, GraphQLObjectType, GraphQLEnumType, GraphQLInputType } from "graphql";
import { FILTER_OPS, isMembershipOp } from "../model/query.js";
import type { FieldDef } from "../model/index.js";
import { splitWords } from "../primitives/name.js";
import type { ResourceBinding } from "./types.js";
import { issue } from "./fields.js";
import type { FieldContext } from "./fields.js";

export function orderDirections(
  field: GraphQLField<unknown, unknown> | undefined,
  conventions: GraphqlConventions = relay,
) {
  const argument = field?.args.find((a) => a.name === conventions.order);
  const order = argument && getNamedType(argument.type);
  const direction = order && isInputObjectType(order) && order.getFields()["direction"];
  const type = direction && getNamedType(direction.type);
  if (!type || !isEnumType(type)) return;
  const names = type.getValues().map((v) => v.name);
  const asc = names.find((n) => ["asc", "ascending"].includes(n.toLowerCase()));
  const desc = names.find((n) => ["desc", "descending"].includes(n.toLowerCase()));
  return asc && desc ? { asc, desc } : undefined;
}

export function orderValues(
  field: GraphQLField<unknown, unknown> | undefined,
  names: readonly string[],
  conventions: GraphqlConventions = relay,
): Readonly<Record<string, string>> {
  if (!orderDirections(field, conventions)) return {};
  const argument = field?.args.find((a) => a.name === conventions.order);
  const order = argument && getNamedType(argument.type);
  const key = order && isInputObjectType(order) && order.getFields()["field"];
  const values = key && getNamedType(key.type);
  if (!values || !isEnumType(values)) return {};
  return Object.fromEntries(
    names.flatMap((name) => {
      const normalized = splitWords(name).join("_").toUpperCase();
      const value = values.getValues().find((v) => v.name === normalized || v.name === name);
      return value ? [[name, value.name]] : [];
    }),
  );
}

export function listFields(
  ctx: FieldContext,
  field: GraphQLField<unknown, unknown> | undefined,
  fields: readonly FieldDef[],
  output: GraphQLObjectType,
  binding: ResourceBinding,
  resource: string,
): FieldDef[] {
  const { conventions } = ctx;
  const argument = field?.args.find((a) => a.name === conventions.filter);
  const filter = argument && getNamedType(argument.type);
  const inputs = filter && isInputObjectType(filter) ? filter.getFields() : {};
  const order = orderValues(
    field,
    fields.map((f) => f.name),
    conventions,
  );
  for (const input of Object.values(inputs)) {
    const type = getNamedType(input.type);
    if (!fields.some((f) => f.name === input.name) || !isInputObjectType(type)) {
      issue(
        ctx,
        `${filter?.name ?? conventions.filter}.${input.name}`,
        "Filter cannot be expressed as per-field operators",
      );
    } else {
      for (const op of Object.keys(type.getFields())) {
        if (!FILTER_OPS.some((known) => known === op))
          issue(ctx, `${type.name}.${op}`, "Unknown filter operator");
      }
    }
  }
  return fields.map((f) => {
    const input = inputs[f.name];
    const type = input && getNamedType(input.type);
    let ops =
      type && isInputObjectType(type)
        ? FILTER_OPS.filter(
            (op) =>
              Object.hasOwn(type.getFields(), op) && (f.type === "list" || !isMembershipOp(op)),
          )
        : [];
    const outputField = output.getFields()[f.name];
    const enumType = outputField && getNamedType(outputField.type);
    if (enumType && isEnumType(enumType) && type && isInputObjectType(type)) {
      const mapping = binding.filterValues?.[f.name];
      const compatible = ops.filter((op) => {
        const operator = type.getFields()[op];
        if (!operator) return false;
        return enumFilterCompatible(enumType, operator.type, mapping);
      });
      if (compatible.length !== ops.length)
        issue(
          ctx,
          `${filter?.name ?? conventions.filter}.${f.name}`,
          "Enum values cannot be mapped to filter wire values; declare a complete filterValues mapping",
          resource,
          f.name,
        );
      ops = compatible.filter((op) => op === "eq" || op === "neq" || op === "in");
    }
    return {
      ...f,
      sortable: Object.hasOwn(order, f.name),
      filterOps: ops,
    };
  });
}

export function enumFilterCompatible(
  output: GraphQLEnumType,
  input: GraphQLInputType,
  mapping?: Readonly<Record<string, string | number | boolean>>,
): boolean {
  if (getNamedType(input) === output && !mapping) return true;
  return (
    !!mapping &&
    output.getValues().every(({ name }) => {
      if (!Object.hasOwn(mapping, name)) return false;
      let valid = true;
      coerceInputValue(mapping[name], getNamedType(input), () => {
        valid = false;
      });
      return valid;
    })
  );
}
