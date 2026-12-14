import { describe, expect, it } from "vitest";
import { AdminError, resolveConfig } from "../../src/index.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { makeGenerated, makeOperation } from "../factories.js";

const OPTIONS = {
  specUrl: "https://api.example.com/openapi.json",
  baseUrl: "https://api.example.com",
  mapping: "laravel",
} as const;

const ok = (schema: unknown) => ({
  "200": { description: "OK", content: { "application/json": { schema } } },
});
const body = (schema: unknown) => ({ content: { "application/json": { schema } } });

const MAINTENANCE = {
  type: "object",
  properties: { enabled: { type: "boolean" }, message: { type: "string" } },
};
const SYNC = {
  type: "object",
  properties: { last_run_at: { type: "string", format: "date-time" } },
};
const FLOW = {
  type: "object",
  properties: {
    title: { type: "string" },
    agencies: { type: "array", items: { type: "string" } },
  },
};
const ITEM = {
  type: "object",
  properties: { id: { type: "integer" }, name: { type: "string" } },
};

function spec() {
  return {
    openapi: "3.1.0",
    info: { title: "Docs", version: "1" },
    paths: {
      "/api/items": {
        get: { operationId: "items.index", responses: ok({ type: "array", items: ITEM }) },
      },
      "/api/maintenance": {
        get: {
          operationId: "maintenance.show",
          responses: ok({ type: "object", properties: { data: MAINTENANCE } }),
        },
        put: {
          operationId: "maintenance.update",
          requestBody: body(MAINTENANCE),
          responses: ok(MAINTENANCE),
        },
      },
      "/api/system/tax-sync": {
        get: { operationId: "tax.status", responses: ok(SYNC) },
      },
      "/api/system/tax-sync/run": {
        post: { operationId: "tax.run", responses: ok(SYNC) },
      },
      "/api/flow/settings": {
        get: { operationId: "flow.settings", responses: ok(FLOW) },
        patch: {
          operationId: "flow.settingsUpdate",
          requestBody: body(FLOW),
          responses: ok(FLOW),
        },
      },
      "/api/me": {
        get: { operationId: "me", responses: ok(ITEM) },
      },
    },
  };
}

describe("settings documents from OpenAPI", () => {
  it("should_import_an_id_less_get_with_a_put_as_a_document", () => {
    const generated = introspectOpenApi(spec(), OPTIONS);

    expect(generated.documents).toContainEqual({
      name: "maintenance",
      label: "Maintenance",
      read: "maintenance.show",
      write: "maintenance.update",
      actions: [],
      itemPath: "data",
    });
  });

  it("should_attach_post_triggers_below_the_document_as_its_actions", () => {
    const generated = introspectOpenApi(spec(), OPTIONS);

    expect(generated.documents).toContainEqual({
      name: "system-tax-sync",
      label: "System tax sync",
      read: "tax.status",
      actions: ["tax.run"],
    });
  });

  it("should_keep_a_writable_document_with_an_array_out_of_the_resources", () => {
    const generated = introspectOpenApi(spec(), OPTIONS);

    expect(generated.resources.map((resource) => resource.name)).toEqual(["items"]);
    expect(generated.documents?.find((doc) => doc.name === "flow-settings")).toMatchObject({
      read: "flow.settings",
      write: "flow.settingsUpdate",
    });
  });

  it("should_import_a_paged_envelope_with_untyped_rows_as_a_list", () => {
    const warnings: string[] = [];
    const paged = spec();
    const generated = introspectOpenApi(
      {
        ...paged,
        paths: {
          ...paged.paths,
          "/api/held-lots": {
            get: {
              operationId: "heldLots.index",
              parameters: [
                { name: "page", in: "query", schema: { type: "integer" } },
                { name: "per_page", in: "query", schema: { type: "integer" } },
              ],
              responses: ok({
                type: "object",
                properties: {
                  data: { type: "string" },
                  meta: { type: "object", properties: { total: { type: "string" } } },
                },
              }),
            },
          },
          "/api/held-lots/map": { post: { operationId: "heldLots.map", responses: ok(SYNC) } },
        },
      },
      { ...OPTIONS, onWarning: (message) => warnings.push(message) },
    );

    expect(generated.documents?.map((doc) => doc.name)).not.toContain("held-lots");
    expect(generated.resources.find((resource) => resource.name === "held-lots")).toMatchObject({
      path: "/api/held-lots",
      operations: { list: true },
    });
    expect(warnings).toContainEqual(expect.stringContaining('fields of "held-lots"'));
  });

  it("should_keep_an_unpaged_envelope_with_untyped_data_as_a_document", () => {
    const unpaged = spec();
    const generated = introspectOpenApi(
      {
        ...unpaged,
        paths: {
          ...unpaged.paths,
          "/api/banner": {
            get: {
              operationId: "banner.show",
              responses: ok({ type: "object", properties: { data: { type: "string" } } }),
            },
            put: { operationId: "banner.update", requestBody: body(SYNC), responses: ok(SYNC) },
          },
        },
      },
      OPTIONS,
    );

    expect(generated.documents?.map((doc) => doc.name)).toContain("banner");
  });

  it("should_not_import_a_read_only_endpoint_without_triggers", () => {
    const generated = introspectOpenApi(spec(), OPTIONS);

    expect(generated.documents?.map((doc) => doc.name)).not.toContain("me");
  });
});

describe("settings documents in the resolved config", () => {
  const read = makeOperation({
    id: "banner.show",
    method: "get",
    path: "/banner",
    scope: "other",
    resource: undefined,
  });
  const write = makeOperation({
    id: "banner.update",
    method: "put",
    path: "/banner",
    scope: "other",
    resource: undefined,
  });
  const generated = makeGenerated({
    operations: [read, write],
    documents: [{ name: "banner", label: "Banner", read: read.id, write: write.id, actions: [] }],
  });

  it("should_default_to_no_documents", () => {
    expect(resolveConfig(makeGenerated()).documents).toEqual([]);
  });

  it("should_rename_a_document_through_an_override", () => {
    const resolved = resolveConfig(generated, { documents: { banner: { label: "Live banner" } } });

    expect(resolved.documents).toEqual([
      { name: "banner", label: "Live banner", read: read.id, write: write.id, actions: [] },
    ]);
  });

  it("should_declare_a_document_over_existing_operations", () => {
    const resolved = resolveConfig(makeGenerated({ operations: [read, write] }), {
      documents: { live: { label: "Live", read: read.id, write: write.id } },
    });

    expect(resolved.documents).toEqual([
      { name: "live", label: "Live", read: read.id, write: write.id, actions: [] },
    ]);
  });

  it("should_drop_an_excluded_document_and_one_whose_read_is_hidden", () => {
    expect(resolveConfig(generated, { exclude: ["banner"] }).documents).toEqual([]);
    expect(
      resolveConfig(generated, { operations: { [read.id]: { hidden: true } } }).documents,
    ).toEqual([]);
  });

  it("should_leave_out_a_hidden_write_of_a_document", () => {
    const resolved = resolveConfig(generated, { operations: { [write.id]: { hidden: true } } });

    expect(resolved.documents).toEqual([
      { name: "banner", label: "Banner", read: read.id, actions: [] },
    ]);
  });

  it("should_reject_a_declared_document_with_an_unknown_read", () => {
    expect(() =>
      resolveConfig(makeGenerated(), { documents: { ghost: { label: "Ghost", read: "nope" } } }),
    ).toThrow(AdminError);
  });
});
