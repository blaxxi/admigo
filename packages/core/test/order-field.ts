import { introspectOpenApi } from "../src/openapi/index.js";
import type { FieldDef } from "../src/model/index.js";
import lumenSpec from "./fixtures/lumen.openapi.json" with { type: "json" };

interface MutableSpec {
  components: { schemas: Record<string, unknown> };
}

function isSchemaWithProperties(value: unknown): value is { properties: Record<string, unknown> } {
  return typeof value === "object" && value !== null && "properties" in value;
}

const options = {
  specUrl: "https://api.example.com/openapi.json",
  baseUrl: "https://api.example.com",
};

export function introspectedOrderField(
  name: string,
  schema: unknown,
  extraSchemas: Record<string, unknown> = {},
): FieldDef {
  const spec = structuredClone(lumenSpec) as unknown as MutableSpec;
  const order = spec.components.schemas["Order"];
  if (!isSchemaWithProperties(order)) throw new Error("fixture has no Order schema");
  Object.assign(spec.components.schemas, extraSchemas);
  order.properties[name] = schema;
  const field = introspectOpenApi(spec, options)
    .resources.find((r) => r.name === "orders")
    ?.fields.find((f) => f.name === name);
  if (field === undefined) throw new Error(`missing field ${name}`);
  return field;
}
