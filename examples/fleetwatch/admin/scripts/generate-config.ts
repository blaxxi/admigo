import { readFileSync } from "node:fs";
import { introspectGraphql } from "@admigo/core/graphql";
import { buildSchema, isEnumType } from "graphql";
import type { AggregateRequest } from "@admigo/core";
import { graphqlBindings } from "../src/admin.config.ts";

const FIXTURE = new URL(
  "../../../../packages/core/test/fixtures/fleetwatch.graphql",
  import.meta.url,
);
const ENDPOINT = "/graphql";

const sdl = readFileSync(FIXTURE, "utf8");
const schema = buildSchema(sdl);

function lowercaseWire(typeName: string): Readonly<Record<string, string>> {
  const type = schema.getType(typeName);
  if (!isEnumType(type)) throw new Error(`${typeName} is not an enum in the Fleetwatch schema.`);
  return Object.fromEntries(type.getValues().map(({ name }) => [name, name.toLowerCase()]));
}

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

const resources = Object.fromEntries(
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

const introspection = introspectGraphql(sdl, { endpoint: ENDPOINT, resources });

process.stdout.write(
  [
    'import type { GraphqlIntrospection } from "@admigo/core/graphql";',
    "",
    `export const generated = ${JSON.stringify(introspection)} as const satisfies GraphqlIntrospection;`,
    "",
  ].join("\n"),
);
