import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { resolveConfig } from "../../src/config/index.js";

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
