import { relay } from "./conventions.js";
import type { GraphqlConventions } from "./conventions.js";
import { getNamedType, isEnumType, isInputObjectType } from "graphql";
import type { GraphQLField, GraphQLObjectType } from "graphql";
import type { Filter, Query, ResourceDef } from "../model/index.js";
import type { ResourceBinding } from "./types.js";
import { enumFilterCompatible, orderDirections, orderValues } from "./list-metadata.js";
import { connectionNode, isList } from "./schema.js";
import { unsupported } from "../internal/unsupported.js";

export function filterInput(
  field: GraphQLField<unknown, unknown>,
  filters: readonly Filter[],
  argument = relay.filter,
  mapping?: ResourceBinding["filterValues"],
  output?: GraphQLObjectType,
): Record<string, unknown> {
  const arg = field.args.find((a) => a.name === argument);
  const type = arg && getNamedType(arg.type);
  const inputs = type && isInputObjectType(type) ? type.getFields() : {};
  const result = new Map<string, Record<string, unknown>>();
  for (const filter of filters) {
    const input = inputs[filter.field];
    const ops = input && getNamedType(input.type);
    if (!ops || !isInputObjectType(ops) || !Object.hasOwn(ops.getFields(), filter.op))
      unsupported(`Unsupported filter ${filter.field}.${filter.op}`);
    const outputField = output?.getFields()[filter.field];
    const outputType = outputField && getNamedType(outputField.type);
    const operator = ops.getFields()[filter.op];
    if (
      outputType &&
      isEnumType(outputType) &&
      (!operator ||
        !["eq", "neq", "in"].includes(filter.op) ||
        !enumFilterCompatible(outputType, operator.type, mapping?.[filter.field]))
    )
      unsupported(`Enum filter ${filter.field}.${filter.op} has no compatible wire mapping`);
    const values = result.get(filter.field) ?? {};
    result.set(filter.field, values);
    if (Object.hasOwn(values, filter.op))
      unsupported(`Repeated filter ${filter.field}.${filter.op}`);
    const encode = (value: unknown) => {
      const values = mapping?.[filter.field];
      if (!values) return value;
      if (typeof value !== "string" || !Object.hasOwn(values, value))
        unsupported(`No filter wire value for ${filter.field}.${String(value)}`);
      return values[value];
    };
    values[filter.op] = Array.isArray(filter.value)
      ? filter.value.map(encode)
      : encode(filter.value);
  }
  return Object.fromEntries(result);
}

export function queryArguments(
  field: GraphQLField<unknown, unknown>,
  query: Query,
  resource?: ResourceDef,
  binding?: ResourceBinding,
  conventions: GraphqlConventions = relay,
): Record<string, unknown> {
  if (query.search !== undefined) unsupported("GraphQL search is not declared");
  const { page } = query;
  if (page.kind === "offset" && page.page !== 1)
    unsupported("Relay lists require cursor pagination after the first page");
  const first = page.kind === "cursor" ? page.first : page.perPage;
  if (!Number.isSafeInteger(first) || first < 1)
    unsupported("Page size must be a positive integer");
  if (binding?.maxPageSize !== undefined && first > binding.maxPageSize)
    unsupported(`Page size exceeds ${binding.maxPageSize}`);
  const args: Record<string, unknown> = { [conventions.first]: first };
  if (page.kind === "cursor" && page.after !== undefined) args[conventions.after] = page.after;
  if (query.filters.length) {
    if (
      resource &&
      query.filters.some(
        (f) =>
          !resource.fields.some(
            (field) => field.name === f.field && field.filterOps?.includes(f.op),
          ),
      )
    )
      unsupported("Filter is disabled by resource metadata");
    args[conventions.filter] = filterInput(
      field,
      query.filters,
      conventions.filter,
      binding?.filterValues,
      connectionNode(field.type, conventions),
    );
  }
  if (query.sort.length) {
    const values = orderValues(
      field,
      query.sort.map((s) => s.field),
      conventions,
    );
    const order = field.args.find((a) => a.name === conventions.order);
    if (!order || (query.sort.length > 1 && !isList(order.type)))
      unsupported("Multiple sort fields are not declared");
    const directions = orderDirections(field, conventions);
    if (!directions) unsupported("Order direction must declare ascending and descending values");
    const items = query.sort.map((s) => {
      if (!values[s.field] || resource?.fields.find((f) => f.name === s.field)?.sortable === false)
        unsupported(`Unsupported sort ${s.field}`);
      return { field: values[s.field], direction: directions[s.dir] };
    });
    args[conventions.order] = isList(order.type) ? items : items[0];
  }
  return args;
}
