import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";

const options: Parameters<typeof introspectOpenApi>[1] = {
  specUrl: "http://localhost:8080/docs/api.json",
  baseUrl: "http://localhost:8080/api",
};

function list(items: unknown, params: readonly unknown[] = []) {
  return {
    get: {
      operationId: "list",
      parameters: params,
      responses: {
        "200": {
          description: "OK",
          content: { "application/json": { schema: { type: "array", items } } },
        },
      },
    },
  };
}

function pathParam(name: string, description: string) {
  return { name, in: "path", required: true, description, schema: { type: "string" } };
}

const summary = {
  type: "object",
  required: ["id", "slug"],
  properties: { id: { type: "integer" }, slug: { type: "string" }, name: { type: "string" } },
};

function specWith(rowProperties: Record<string, unknown>, required: readonly string[]) {
  return {
    openapi: "3.1.0",
    paths: {
      "/groups": list({ type: "object", required: ["id"], properties: { id: { type: "string" } } }),
      "/groups/{group}/products": list({ type: "object", required, properties: rowProperties }, [
        pathParam("group", "The group UUID"),
      ]),
      "/groups/{group}/products/{product}/people": {
        get: {
          ...list({
            type: "object",
            required: ["member_id"],
            properties: { member_id: { type: "integer" } },
          }).get,
          operationId: "groups.products.people",
          parameters: [
            pathParam("group", "The group UUID"),
            pathParam("product", "The product slug"),
          ],
        },
      },
    },
  };
}

function peopleRelation(spec: unknown) {
  const products = introspectOpenApi(spec, options).resources.find(
    (resource) => resource.name === "groups-products",
  );
  return products?.relations?.find((relation) => relation.operationId === "groups.products.people");
}

describe("nested lists of sub-collection rows", () => {
  it("should_fill_the_row_param_from_an_embedded_record_named_after_it", () => {
    const relation = peopleRelation(
      specWith({ product_summary: summary, campaign: { type: ["object", "null"] } }, [
        "product_summary",
      ]),
    );

    expect(relation?.param).toBe("product_summary.slug");
  });

  it("should_leave_the_param_unset_when_the_row_key_already_fills_it", () => {
    const relation = peopleRelation(specWith({ slug: { type: "string" } }, ["slug"]));

    expect(relation).toBeDefined();
    expect(relation?.param).toBeUndefined();
  });
});

function threadSpec(message: Record<string, unknown>) {
  return {
    openapi: "3.1.0",
    paths: {
      "/chats": list({ type: "object", required: ["id"], properties: { id: { type: "string" } } }),
      "/chats/{id}/messages": list(
        { type: "object", required: Object.keys(message), properties: message },
        [pathParam("id", "The chat id")],
      ),
    },
  };
}

function messagesKey(spec: unknown): string | undefined {
  const chats = introspectOpenApi(spec, options).resources.find((r) => r.name === "chats");
  return chats?.relations?.find((relation) => relation.resource === "chats-messages")?.foreignKey;
}

describe("nested lists keyed by the parent id", () => {
  it("should_name_the_parent_key_after_the_parent_when_the_child_has_its_own_id", () => {
    const key = messagesKey(
      threadSpec({ id: { type: "integer" }, sentAt: { type: "string" }, text: { type: "string" } }),
    );

    expect(key).toBe("chatId");
  });

  it("should_follow_snake_case_when_the_child_fields_use_it", () => {
    const key = messagesKey(
      threadSpec({
        id: { type: "integer" },
        sent_at: { type: "string" },
        text: { type: "string" },
      }),
    );

    expect(key).toBe("chat_id");
  });

  it("should_keep_the_child_field_that_holds_the_parent_id", () => {
    const key = messagesKey(threadSpec({ id: { type: "integer" }, chatId: { type: "string" } }));

    expect(key).toBe("chatId");
  });
});
