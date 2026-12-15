import { readFileSync } from "node:fs";
import { introspectOpenApi } from "@admigo/core/openapi";
import { describe, expect, it } from "vitest";
import { safetyOverrides, sensitiveMatches } from "../src/generation/render.js";
import { defaults } from "../src/interview/state.js";
import type { Metadata } from "../src/sources/load.js";

const BASE = "http://127.0.0.1:8000/admin-api";

function metadata(fixture: string): Metadata {
  const spec: unknown = JSON.parse(
    readFileSync(new URL(`../../core/test/fixtures/${fixture}`, import.meta.url), "utf8"),
  );
  const config = introspectOpenApi(spec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" });
  return {
    ...config,
    resources: config.resources.map((resource) => ({ ...resource, source: "openapi" as const })),
  };
}

const catalog = metadata("scramble-catalog.openapi.json");
const operations = metadata("scramble-operations.openapi.json");

function state(
  sensitiveFields: readonly string[],
  dangerousActions: "confirm" | "disabled" = "confirm",
) {
  return { ...defaults("admin", BASE), sensitiveFields: [...sensitiveFields], dangerousActions };
}

function hidden(generated: Metadata, sensitive: readonly string[], resource: string) {
  const entry = safetyOverrides(state(sensitive), generated).resources?.[resource];
  return entry !== undefined && "hiddenFields" in entry ? entry.hiddenFields : undefined;
}

describe("sensitive fields", () => {
  it("should_hide_suffixed_and_nested_matches_of_a_sensitive_name", () => {
    expect(hidden(catalog, ["email"], "sources")).toEqual(["user_email", "owner.email"]);
  });

  it("should_never_hide_a_resource_identity_by_a_bare_name", () => {
    expect(hidden(operations, ["key"], "parcels")).toEqual([]);
    expect(hidden(operations, ["parcels.key"], "parcels")).toEqual(["key"]);
  });

  it("should_list_every_field_it_will_hide", () => {
    expect(sensitiveMatches(state(["email"]), catalog)).toEqual(
      expect.arrayContaining(["sources.user_email", "sources.owner.email", "users.email"]),
    );
  });
});

describe("dangerous actions", () => {
  it("should_confirm_rollback_revoke_and_reject_operations", () => {
    const confirmed = Object.keys(safetyOverrides(state([]), catalog).operations ?? {});

    expect(confirmed).toEqual(
      expect.arrayContaining([
        "admin-api.sources.rollback",
        "admin-api.users.grants.revoke",
        "admin-api.revisions.reject",
      ]),
    );
  });
});

describe("lumen store actions", () => {
  it("should_confirm_a_refund_but_never_the_read_beside_it", () => {
    const policy =
      safetyOverrides(state([]), metadata("lumen-store.openapi.json")).operations ?? {};

    expect(Object.keys(policy)).toContain("orders.refund");
    expect(policy).not.toHaveProperty(["orders.refundRules"]);
  });
});

const MONEY_SPEC = {
  openapi: "3.1.0",
  info: { title: "Accounts", version: "1" },
  paths: {
    "/accounts": {
      get: {
        operationId: "listAccounts",
        responses: {
          "200": {
            description: "ok",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Account" } },
              },
            },
          },
        },
      },
    },
    "/accounts/{id}": {
      get: {
        operationId: "getAccount",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "200": {
            description: "ok",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Account" } },
            },
          },
        },
      },
    },
    "/accounts/{id}/adjustments": {
      post: {
        operationId: "adjustAccount",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["deltaMicros", "note"],
                properties: {
                  deltaMicros: { type: "string", pattern: "^-?[1-9][0-9]{0,14}$" },
                  note: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "ok" } },
      },
    },
    "/accounts/{id}/invite": {
      post: {
        operationId: "inviteAccount",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "204": { description: "ok" } },
      },
    },
  },
  components: {
    schemas: {
      Account: {
        type: "object",
        properties: {
          id: { type: "string" },
          creditMicros: { type: "string", pattern: "^-?\\d+$" },
        },
      },
    },
  },
};

function moneyMetadata(): Metadata {
  const config = introspectOpenApi(MONEY_SPEC, { specUrl: BASE, baseUrl: BASE });
  return {
    ...config,
    resources: config.resources.map((resource) => ({ ...resource, source: "openapi" as const })),
  };
}

describe("money actions", () => {
  it("should_confirm_an_operation_that_moves_money", () => {
    const policy = safetyOverrides(state([]), moneyMetadata()).operations ?? {};

    expect(Object.keys(policy)).toEqual(["adjustAccount"]);
  });

  it("should_hide_an_operation_that_moves_money_when_dangerous_actions_are_off", () => {
    const policy = safetyOverrides(state([], "disabled"), moneyMetadata()).operations ?? {};

    expect(policy).toEqual({ adjustAccount: { hidden: true } });
  });
});
