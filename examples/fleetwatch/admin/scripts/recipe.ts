import { buildSchema, isEnumType } from "graphql";
import type { AggregateRequest } from "@admigo/core";
import { graphqlBindings } from "../src/admin.config.ts";

function constant(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase();
}

function aggregateBinding(resource: string, { metric, groupBy }: AggregateRequest) {
  return {
    query: `${resource}Aggregate`,
    metric,
    ...(groupBy === undefined ? {} : { groupBy }),
    arguments: {
      metric: metric.fn.toUpperCase(),
      ...(metric.field === undefined ? {} : { field: constant(metric.field) }),
      ...(groupBy === undefined ? {} : { groupBy: constant(groupBy.field) }),
      ...(groupBy?.bucket === undefined ? {} : { bucket: groupBy.bucket.toUpperCase() }),
    },
    filterArgument: "filter",
    key: "key",
    value: "value",
  };
}

function resourceHints(document: unknown) {
  if (typeof document !== "string") throw new Error("Fleetwatch hints read the SDL export.");
  const schema = buildSchema(document);
  const lowercaseWire = (typeName: string): Readonly<Record<string, string>> => {
    const type = schema.getType(typeName);
    if (!isEnumType(type)) throw new Error(`${typeName} is not an enum in the Fleetwatch schema.`);
    return Object.fromEntries(type.getValues().map(({ name }) => [name, name.toLowerCase()]));
  };
  return Object.fromEntries(
    Object.entries(graphqlBindings).map(([name, { enums = {}, aggregates = [] }]) => [
      name,
      {
        filterValues: Object.fromEntries(
          Object.entries(enums).map(([field, type]) => [field, lowercaseWire(type)]),
        ),
        aggregates: aggregates.map((spec) => aggregateBinding(name, spec)),
      },
    ]),
  );
}

export default { name: "fleetwatch", resourceHints };
