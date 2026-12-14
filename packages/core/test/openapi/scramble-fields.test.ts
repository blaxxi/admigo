import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { resolveConfig } from "../../src/config/resolve.js";
import catalogSpec from "../fixtures/scramble-catalog.openapi.json" with { type: "json" };
import operationsSpec from "../fixtures/scramble-operations.openapi.json" with { type: "json" };

const BASE = "http://127.0.0.1:8000/admin-api";
const options = { specUrl: BASE, baseUrl: BASE, mapping: "laravel" };
const catalog = introspectOpenApi(catalogSpec, options);
const operations = introspectOpenApi(operationsSpec, options);

function fieldOf(config: typeof catalog, resource: string, name: string) {
  const field = config.resources
    .find((r) => r.name === resource)
    ?.fields.find((f) => f.name === name);
  if (field === undefined) throw new Error(`missing ${resource}.${name}`);
  return field;
}

describe("field kinds from conventions", () => {
  it("should_read_untyped_timestamps_by_their_name", () => {
    expect(fieldOf(operations, "api-consumers", "last_used_at").type).toBe("datetime");
    expect(fieldOf(operations, "parcels", "dispatch_date").type).toBe("date");
  });

  it("should_take_enum_values_from_a_declared_filter_param", () => {
    expect(fieldOf(catalog, "assistant-attempts", "status")).toMatchObject({
      type: "enum",
      enumValues: ["pending", "answered", "failed"],
    });
  });

  it("should_read_locale_keyed_objects_as_translations", () => {
    expect(fieldOf(operations, "package-types", "label")).toMatchObject({
      type: "translatable",
      locales: ["en", "pl"],
    });
  });

  it("should_read_a_locale_map_as_translations", () => {
    expect(fieldOf(catalog, "products", "descriptions").type).toBe("translatable");
  });
});

describe("cautions from the spec", () => {
  it("should_confirm_paid_and_irreversible_operations", () => {
    const actions = resolveConfig(operations).actions;
    expect(actions.find((a) => a.operationId === "admin-api.parcels.watch")?.confirm).toBeDefined();
    const destroy = operations.operations.find((o) => o.id === "Admin Api Consumers Destroy");
    expect(destroy?.caution).toBe("destructive");
  });
});
