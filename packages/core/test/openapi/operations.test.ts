import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import type { OperationDef } from "../../src/model/index.js";
import lumenSpec from "../fixtures/lumen.openapi.json" with { type: "json" };

const options: Parameters<typeof introspectOpenApi>[1] = {
  specUrl: "https://api.example.com/openapi.json",
  baseUrl: "https://api.example.com",
};

const OK_RESPONSES = { "200": { description: "OK" } };

interface MutableSpec {
  paths: Record<string, Record<string, unknown>>;
  components: Record<string, Record<string, unknown>>;
}

function freshSpec(): MutableSpec {
  return structuredClone(lumenSpec) as unknown as MutableSpec;
}

function operationsOf(spec: unknown = lumenSpec): readonly OperationDef[] {
  return introspectOpenApi(spec, options).operations;
}

function operationById(id: string, spec: unknown = lumenSpec): OperationDef {
  const found = operationsOf(spec).find((o) => o.id === id);
  if (found === undefined) throw new Error(`missing operation ${id}`);
  return found;
}

function jsonBody(schema: unknown) {
  return { content: { "application/json": { schema } } };
}

describe("collectOperations", () => {
  it("should_find_collection_operation_when_path_extends_resource_with_static_segment", () => {
    const operation = operationById("products.bulkArchive");

    expect(operation).toMatchObject({
      method: "post",
      path: "/api/products/bulk-archive",
      resource: "products",
      scope: "collection",
      tags: ["Products"],
      summary: "Archive many products",
      label: "Bulk archive",
    });
    expect(operation.crud).toBeUndefined();
    expect(operation.body?.required).toBe(true);
    expect(operation.body?.contentTypes).toEqual(["application/json"]);
    expect(operation.body?.fields[0]).toMatchObject({
      name: "ids",
      required: true,
      items: { type: "integer" },
    });
  });

  it("should_mark_a_get_that_answers_with_a_file_as_a_download", () => {
    const spec = freshSpec();
    spec.paths["/api/products/export"] = {
      get: {
        operationId: "products.export",
        parameters: [{ name: "status", in: "query", schema: { type: "string" } }],
        responses: {
          "200": {
            description: "CSV",
            content: { "text/csv": { schema: { type: "string", format: "binary" } } },
          },
        },
      },
    };

    expect(operationById("products.export", spec)).toMatchObject({
      method: "get",
      scope: "collection",
      download: true,
    });
    expect(operationById("products.bulkArchive", spec).download).toBeUndefined();
  });

  it("should_find_member_operation_when_path_continues_with_parameter", () => {
    const operation = operationById("orders.refund");

    expect(operation).toMatchObject({ resource: "orders", scope: "member", label: "Refund" });
    expect(operation.params).toHaveLength(1);
    expect(operation.params[0]).toMatchObject({ name: "order", in: "path", required: true });
    expect(operation.params[0]?.field).toMatchObject({ name: "order", type: "integer" });
    expect(operation.body?.fields.map((f) => f.name)).toEqual(["amount", "reason"]);
  });

  it("should_mark_scope_other_when_no_resource_matches", () => {
    const operation = operationById("me");

    expect(operation.scope).toBe("other");
    expect(operation.resource).toBeUndefined();
    expect(operation.body).toBeUndefined();
    expect(operation.label).toBe("Me");
  });

  it("should_not_turn_non_crud_get_into_resource_when_introspecting", () => {
    const names = introspectOpenApi(lumenSpec, options).resources.map((r) => r.name);

    expect(names).not.toContain("me");
  });

  it("should_flag_crud_when_operation_is_standard_resource_action", () => {
    const crud = new Map(
      operationsOf()
        .filter((o) => o.resource === "products" && o.crud !== undefined)
        .map((o) => [o.id, o.crud]),
    );

    expect(crud.get("get /api/products")).toBe("list");
    expect(crud.get("post /api/products")).toBe("create");
    expect(crud.get("get /api/products/{product}")).toBe("get");
    expect(crud.get("put /api/products/{product}")).toBe("update");
    expect(crud.get("delete /api/products/{product}")).toBe("delete");
  });

  it("should_generate_id_and_label_when_operation_id_absent", () => {
    const operation = operationById("get /api/products");

    expect(operation.label).toBe("GET /api/products");
    expect(operation.scope).toBe("collection");
  });

  it("should_use_summary_for_label_when_operation_id_absent", () => {
    const spec = freshSpec();
    spec.paths["/api/ping"] = { get: { summary: "Ping the server", responses: OK_RESPONSES } };

    expect(operationById("get /api/ping", spec).label).toBe("Ping the server");
  });

  it.each([
    ["products.bulkArchive", "Bulk archive"],
    ["orders.refund", "Refund"],
    ["export_all-rows", "Export all rows"],
    ["listAllItems", "List all items"],
  ])("should_build_label_when_operation_id_is_%s", (operationId, label) => {
    const spec = freshSpec();
    spec.paths["/api/x"] = { post: { operationId, responses: OK_RESPONSES } };

    expect(operationById(operationId, spec).label).toBe(label);
  });

  it("should_union_fields_across_content_types_when_json_and_multipart_present", () => {
    const body = operationById("put /api/products/{product}").body;

    expect(body?.contentTypes).toEqual(["application/json", "multipart/form-data"]);
    expect(body?.fields.map((f) => f.name)).toEqual(["title", "image"]);
    expect(body?.fields.find((f) => f.name === "image")?.type).toBe("image");
    expect(body?.fieldsByContentType["multipart/form-data"]?.map((f) => f.name)).toContain("image");
    expect(body?.fieldsByContentType["application/json"]?.map((f) => f.name)).not.toContain(
      "image",
    );
  });

  it("should_prefer_json_definition_when_field_name_conflicts_across_content_types", () => {
    const spec = freshSpec();
    spec.paths["/api/conflict"] = {
      post: {
        requestBody: {
          content: {
            "multipart/form-data": {
              schema: { type: "object", properties: { size: { type: "string" } } },
            },
            "application/json": {
              schema: { type: "object", properties: { size: { type: "integer" } } },
            },
          },
        },
        responses: OK_RESPONSES,
      },
    };

    const body = operationById("post /api/conflict", spec).body;

    expect(body?.fields).toHaveLength(1);
    expect(body?.fields[0]?.type).toBe("integer");
  });

  it("should_build_fields_when_body_is_urlencoded_only", () => {
    const spec = freshSpec();
    spec.paths["/api/login"] = {
      post: {
        requestBody: {
          content: {
            "application/x-www-form-urlencoded": {
              schema: { type: "object", properties: { email: { type: "string" } } },
            },
          },
        },
        responses: OK_RESPONSES,
      },
    };

    const body = operationById("post /api/login", spec).body;

    expect(body?.fields.map((f) => f.name)).toEqual(["email"]);
    expect(body?.fieldsByContentType["application/x-www-form-urlencoded"]).toHaveLength(1);
  });

  it("should_build_file_fields_from_multipart_when_json_absent", () => {
    const spec = freshSpec();
    spec.paths["/api/products/{product}"] = {
      ...spec.paths["/api/products/{product}"],
      put: {
        requestBody: {
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: { image: { type: "string", format: "binary" } },
              },
            },
          },
        },
        responses: OK_RESPONSES,
      },
    };

    const body = operationById("put /api/products/{product}", spec).body;

    expect(body?.contentTypes).toEqual(["multipart/form-data"]);
    expect(body?.fields[0]).toMatchObject({ name: "image", type: "image" });
  });

  it("should_merge_path_item_and_operation_params_when_operation_overrides_by_name_and_in", () => {
    const spec = freshSpec();
    spec.paths["/api/things"] = {
      parameters: [
        { name: "q", in: "query", schema: { type: "string" } },
        { name: "session", in: "cookie", schema: { type: "string" } },
        { name: "limit", in: "query", schema: { type: "integer" } },
      ],
      get: {
        operationId: "things.search",
        parameters: [
          { name: "limit", in: "query", required: true, schema: { type: "string" } },
          { $ref: "#/components/parameters/Trace" },
        ],
        responses: OK_RESPONSES,
      },
    };
    spec.components["parameters"] = {
      Trace: { name: "X-Trace", in: "header", schema: { type: "string" } },
    };

    const params = operationById("things.search", spec).params;

    expect(params.map((p) => `${p.in}:${p.name}`)).toEqual([
      "query:q",
      "query:limit",
      "header:X-Trace",
    ]);
    expect(params[1]).toMatchObject({ required: true });
    expect(params[1]?.field.type).toBe("string");
    expect(params[0]?.required).toBe(false);
  });

  it("should_keep_first_operation_when_operation_ids_duplicate", () => {
    const spec = freshSpec();
    spec.paths["/api/a"] = { post: { operationId: "dup", summary: "A", responses: OK_RESPONSES } };
    spec.paths["/api/b"] = { post: { operationId: "dup", summary: "B", responses: OK_RESPONSES } };

    const matches = operationsOf(spec).filter((o) => o.id === "dup");

    expect(matches).toHaveLength(1);
    expect(matches[0]?.summary).toBe("A");
  });

  it("should_mark_body_not_required_when_request_body_optional", () => {
    const spec = freshSpec();
    spec.paths["/api/opt"] = {
      post: { requestBody: jsonBody({ type: "object" }), responses: OK_RESPONSES },
    };

    expect(operationById("post /api/opt", spec).body).toEqual({
      contentTypes: ["application/json"],
      fields: [],
      fieldsByContentType: { "application/json": [] },
      required: false,
    });
  });

  it("should_not_match_resource_when_path_only_shares_a_text_prefix", () => {
    const spec = freshSpec();
    spec.paths["/api/productsx"] = { get: { responses: OK_RESPONSES } };

    expect(operationById("get /api/productsx", spec).resource).toBeUndefined();
  });
});

describe("operation params and bodies", () => {
  function specWith(pathItem: Record<string, unknown>): MutableSpec {
    const spec = freshSpec();
    spec.paths["/api/things"] = pathItem;
    return spec;
  }

  it("should_drop_transport_header_params_when_named_accept_content_type_or_authorization", () => {
    const spec = specWith({
      get: {
        operationId: "things.list",
        parameters: [
          { name: "accept", in: "header", schema: { type: "string" } },
          { name: "Content-Type", in: "header", schema: { type: "string" } },
          { name: "AUTHORIZATION", in: "header", schema: { type: "string" } },
          { name: "X-Tenant", in: "header", schema: { type: "string" } },
        ],
        responses: OK_RESPONSES,
      },
    });

    const params = operationById("things.list", spec).params;

    expect(params.map((p) => p.name)).toEqual(["X-Tenant"]);
  });

  it("should_read_style_and_explode_when_query_param_declares_them", () => {
    const spec = specWith({
      get: {
        operationId: "things.list",
        parameters: [
          { name: "ids", in: "query", style: "pipeDelimited", explode: false, schema: {} },
          { name: "filter", in: "query", style: "deepObject", schema: { type: "object" } },
          { name: "tags", in: "query", schema: { type: "array" } },
          { name: "odd", in: "query", style: "matrix", explode: "yes", schema: {} },
        ],
        responses: OK_RESPONSES,
      },
    });

    const params = operationById("things.list", spec).params;

    expect(params[0]).toMatchObject({ style: "pipeDelimited", explode: false });
    expect(params[1]).toMatchObject({ style: "deepObject" });
    expect(params[1]?.explode).toBeUndefined();
    expect(params[2]?.style).toBeUndefined();
    expect(params[3]?.style).toBeUndefined();
    expect(params[3]?.explode).toBeUndefined();
  });

  it.each(["application/vnd.api+json", "application/json; charset=utf-8"])(
    "should_prefer_json_definition_when_conflicting_type_is_%s",
    (jsonType) => {
      const spec = specWith({
        post: {
          operationId: "things.create",
          requestBody: {
            content: {
              "multipart/form-data": {
                schema: { type: "object", properties: { size: { type: "string" } } },
              },
              [jsonType]: {
                schema: { type: "object", properties: { size: { type: "integer" } } },
              },
            },
          },
          responses: OK_RESPONSES,
        },
      });

      const body = operationById("things.create", spec).body;

      expect(body?.fields.map((f) => f.type)).toEqual(["integer"]);
    },
  );

  it("should_not_expose_collect_operations_when_importing_openapi_entry", async () => {
    const entry = await import("../../src/openapi/index.js");

    expect(Object.keys(entry)).not.toContain("collectOperations");
  });
});
