import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { resolveConfig } from "../../src/config/index.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const options: Parameters<typeof introspectOpenApi>[1] = {
  specUrl: "https://api.example.com/openapi.json",
  baseUrl: "https://api.example.com",
};

const PLANS = ["basic", "plus", "pro"];

const plan = {
  type: "object",
  required: ["plan", "seats"],
  properties: {
    plan: { type: "string", enum: PLANS },
    seats: { type: "integer", nullable: true },
    feeMicros: { type: "string" },
  },
};

const idParam = { name: "id", in: "path", required: true, schema: { type: "string" } };
const planParam = {
  name: "plan",
  in: "path",
  required: true,
  schema: { type: "string", enum: PLANS },
};

function json(schema: unknown) {
  return { content: { "application/json": { schema } } };
}

const account = {
  type: "object",
  required: ["id", "name", "plans"],
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    plans: { type: "array", items: plan },
  },
};

function spec(planPath: string = "/accounts/{id}/plans/{plan}") {
  return {
    openapi: "3.0.3",
    paths: {
      "/accounts": {
        get: {
          operationId: "listAccounts",
          responses: { "200": { description: "OK", ...json({ type: "array", items: account }) } },
        },
      },
      "/accounts/{id}": {
        get: {
          operationId: "getAccount",
          parameters: [idParam],
          responses: { "200": { description: "OK", ...json(account) } },
        },
      },
      [planPath]: {
        put: {
          operationId: "setAccountPlan",
          parameters: [idParam, planParam],
          requestBody: json({
            type: "object",
            properties: { seats: { type: "integer" }, feeMicros: { type: "string" } },
          }),
          responses: { "200": { description: "OK", ...json(plan) } },
        },
        delete: {
          operationId: "removeAccountPlan",
          parameters: [idParam, planParam],
          responses: { "204": { description: "Removed" } },
        },
      },
    },
  };
}

function plansField(source: unknown, warn?: (message: string) => void) {
  const generated = introspectOpenApi(source, { ...options, ...(warn && { onWarning: warn }) });
  const accounts = generated.resources.find((resource) => resource.name === "accounts");
  return { generated, field: accounts?.fields.find((field) => field.name === "plans") };
}

describe("item operations keyed by a nested list item", () => {
  it("should_attach_the_put_and_delete_of_an_item_path_to_the_nested_list", () => {
    const { field } = plansField(spec());

    expect(field?.itemOperations).toEqual({
      update: "setAccountPlan",
      delete: "removeAccountPlan",
      key: "plan",
    });
  });

  it("should_list_every_enum_value_of_the_item_key_as_a_catalog_row", () => {
    const { field } = plansField(spec());

    expect(field?.catalog).toEqual({ key: "plan" });
  });

  it("should_not_warn_about_an_item_param_the_nested_list_carries", () => {
    const warnings: string[] = [];

    plansField(spec(), (message) => warnings.push(message));

    expect(warnings.filter((message) => message.includes("{plan}"))).toEqual([]);
  });

  it("should_keep_item_operations_off_the_record_actions", () => {
    const { generated } = plansField(spec());

    const config = resolveConfig(generated, {});
    const placed = config.actions.filter((action) =>
      ["setAccountPlan", "removeAccountPlan"].includes(action.operationId),
    );

    expect(placed.flatMap((action) => action.placement)).toEqual([]);
  });

  it("should_leave_the_list_alone_when_the_path_segment_names_another_field", () => {
    const { field } = plansField(spec("/accounts/{id}/tiers/{plan}"));

    expect(field?.itemOperations).toBeUndefined();
    expect(field?.catalog).toBeUndefined();
  });
});

describe("item operations on the exported Lumen Store spec", () => {
  const lumen = introspectOpenApi(lumenStoreSpec, options);

  function productList(name: string) {
    return lumen.resources
      .find((resource) => resource.name === "products")
      ?.fields.find((field) => field.name === name);
  }

  it("should_key_an_item_delete_by_the_item_id_when_the_path_param_names_the_item", () => {
    expect(productList("images")?.itemOperations).toMatchObject({
      delete: "products.images.destroy",
      key: "id",
    });
    expect(productList("tags")?.itemOperations).toMatchObject({
      delete: "products.tags.destroy",
      key: "id",
    });
  });

  it("should_wire_the_list_post_as_the_item_create_when_the_parent_takes_one", () => {
    expect(productList("images")?.itemOperations?.create).toBe("products.images.store");
    expect(productList("tags")?.itemOperations?.create).toBe("products.tags.store");
  });

  it("should_keep_wired_item_operations_off_the_record_actions", () => {
    const config = resolveConfig(lumen, {});
    const wired = ["products.images.store", "products.tags.store", "products.images.destroy"];

    expect(config.actions.filter((action) => wired.includes(action.operationId))).toEqual([]);
  });

  it("should_place_a_wired_item_operation_when_an_override_places_it", () => {
    const config = resolveConfig(lumen, {
      operations: { "products.images.store": { placement: ["detail"] } },
    });

    const placed = config.actions.find((action) => action.operationId === "products.images.store");

    expect(placed?.placement).toEqual(["detail"]);
  });
});
