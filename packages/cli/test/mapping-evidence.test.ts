import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveConfig } from "@admigo/core";
import { createRestAdapter, introspectOpenApi, presets } from "@admigo/core/openapi";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { expect, it } from "vitest";
import { init } from "../src/commands/init.js";
import { loadApp } from "../src/config/load.js";
import { project, quiet } from "./helpers.js";

const BASE = "http://localhost:8000";
const RECORD = { data: { sku: "A-1" }, meta: { source: "import" } };
const PRODUCT = {
  type: "object",
  required: ["id", "name"],
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    active: { type: "boolean" },
    data: { type: "object" },
    meta: { type: "object" },
  },
};

const FORM = {
  name: { type: "string" },
  active: { type: "boolean" },
  photo: { type: "string", format: "binary" },
};

function spec(item: unknown, form: Record<string, unknown> = FORM) {
  return {
    openapi: "3.1.0",
    info: { title: "Catalog", version: "1" },
    paths: {
      "/products": {
        get: {
          parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
          responses: {
            "200": {
              description: "Products",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { type: "array", items: { $ref: "#/components/schemas/Product" } },
                      total: { type: "integer" },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          requestBody: {
            content: {
              "multipart/form-data": { schema: { type: "object", properties: form } },
            },
          },
          responses: { "201": { description: "Created" } },
        },
      },
      "/products/{product}": {
        parameters: [{ name: "product", in: "path", required: true, schema: { type: "integer" } }],
        get: {
          responses: {
            "200": { description: "Product", content: { "application/json": { schema: item } } },
          },
        },
      },
    },
    components: { schemas: { Product: PRODUCT } },
  };
}

async function mappingFor(document: unknown) {
  const cwd = await project();
  await writeFile(join(cwd, "openapi.json"), JSON.stringify(document));
  const result = await init(
    { cwd, source: "openapi", input: "openapi.json", yes: true, install: false },
    quiet,
  );
  const app = await loadApp(result.directory);
  return {
    mapping: "mapping" in app.restOptions ? app.restOptions.mapping : undefined,
    config: await readFile(join(result.directory, "src/admin.config.ts"), "utf8"),
  };
}

async function sentThrough(document: unknown, mapping: RestAdapterOptions["mapping"]) {
  const requests: Request[] = [];
  const config = resolveConfig(
    introspectOpenApi(document, { baseUrl: BASE, specUrl: "./openapi.json", mapping }),
  );
  const adapter = createRestAdapter(config, {
    mapping,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Response.json(RECORD);
    },
  });
  const products = config.resources.find((resource) => resource.name === "products");
  if (products === undefined) throw new Error("Products were not discovered");
  const record = await adapter.get(products, 7);
  await adapter.create(products, { name: "Desk", active: true, photo: new File(["x"], "a.png") });
  const form = await requests.at(-1)?.formData();
  return { record, active: form?.get("active") };
}

it("should_keep_neutral_defaults_when_item_responses_are_bare_records", async () => {
  const document = spec({ $ref: "#/components/schemas/Product" });

  const { mapping, config } = await mappingFor(document);
  const sent = await sentThrough(document, mapping);

  expect(mapping).toBe("generic");
  expect(config).toContain('mapping: "generic"');
  expect(sent).toEqual({ record: RECORD, active: "true" });
});

it("should_unwrap_items_when_item_responses_wrap_the_record_in_data", async () => {
  const { mapping } = await mappingFor(
    spec({
      type: "object",
      properties: {
        data: { $ref: "#/components/schemas/Product" },
        meta: { type: "object" },
      },
    }),
  );

  expect(mapping).toEqual({
    ...presets.generic,
    response: { ...presets.generic.response, itemEnvelope: { key: "data", siblings: ["meta"] } },
  });
});

it("should_encode_forms_with_brackets_when_the_spec_declares_bracket_keys", async () => {
  const { mapping } = await mappingFor(
    spec(
      { $ref: "#/components/schemas/Product" },
      {
        name: { type: "string" },
        "tags[]": { type: "string" },
        "dimensions[width]": { type: "number" },
      },
    ),
  );

  expect(mapping).toEqual({
    ...presets.generic,
    writes: {
      form: { trueValue: "1", falseValue: "0", nullValue: "", nestedKey: "{parent}[{key}]" },
    },
  });
});
