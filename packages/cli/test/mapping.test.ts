import { presets } from "@admigo/core/openapi";
import { describe, expect, it } from "vitest";
import { inferMapping } from "../src/sources/mapping.js";

const BRACKET_FORM = {
  trueValue: "1",
  falseValue: "0",
  nullValue: "",
  nestedKey: "{parent}[{key}]",
};

function swagger(parameters: readonly unknown[], extra: Record<string, unknown> = {}) {
  return {
    swagger: "2.0",
    paths: { "/products": { post: { parameters, responses: { "201": {} } } } },
    ...extra,
  };
}

function openapi(paths: Record<string, unknown>, schemas: Record<string, unknown> = {}) {
  return { openapi: "3.1.0", paths, components: { schemas } };
}

function itemPath(schema: unknown) {
  return {
    "/products/{id}": {
      get: { responses: { "200": { content: { "application/json": { schema } } } } },
    },
  };
}

describe("inferMapping", () => {
  it("should_keep_the_generic_mapping_when_nothing_in_the_spec_says_otherwise", () => {
    expect(inferMapping(openapi({}))).toBe("generic");
  });

  it("should_encode_forms_with_brackets_when_swagger_form_parameters_use_brackets", () => {
    const document = swagger([
      { name: "name", in: "formData", type: "string" },
      { name: "tags[]", in: "formData", type: "string" },
    ]);

    expect(inferMapping(document)).toEqual({ ...presets.generic, writes: { form: BRACKET_FORM } });
  });

  it("should_follow_a_referenced_form_parameter", () => {
    const document = swagger([{ $ref: "#/parameters/Size" }], {
      parameters: { Size: { name: "size[width]", in: "formData", type: "number" } },
    });

    expect(inferMapping(document)).toEqual({ ...presets.generic, writes: { form: BRACKET_FORM } });
  });

  it.each([
    ["a query parameter", { name: "page[size]", in: "query", type: "string" }],
    ["a plain form parameter", { name: "name", in: "formData", type: "string" }],
  ])("should_not_encode_brackets_for_%s", (_, parameter) => {
    expect(inferMapping(swagger([parameter]))).toBe("generic");
  });

  it("should_read_bracket_keys_from_an_urlencoded_body_built_from_all_of", () => {
    const document = openapi(
      {
        "/products": {
          post: {
            requestBody: {
              content: {
                "application/x-www-form-urlencoded": {
                  schema: { allOf: [{ $ref: "#/components/schemas/Dimensions" }] },
                },
              },
            },
          },
        },
      },
      { Dimensions: { type: "object", properties: { "dimensions[height]": { type: "number" } } } },
    );

    expect(inferMapping(document)).toEqual({ ...presets.generic, writes: { form: BRACKET_FORM } });
  });

  it("should_stop_at_a_reference_cycle", () => {
    const document = openapi(itemPath({ $ref: "#/components/schemas/Loop" }), {
      Loop: { $ref: "#/components/schemas/Loop" },
    });

    expect(inferMapping(document)).toBe("generic");
  });

  it("should_unwrap_items_only_when_every_item_response_wraps_the_record", () => {
    const wrapped = {
      type: "object",
      properties: { data: { type: "object", properties: { id: {} } }, links: {} },
    };
    const bare = { type: "object", properties: { id: { type: "integer" } } };
    const both = openapi({
      ...itemPath(wrapped),
      "/orders/{id}": {
        get: { responses: { "200": { content: { "application/json": { schema: bare } } } } },
      },
    });

    expect(inferMapping(openapi(itemPath(wrapped)))).toEqual({
      ...presets.generic,
      response: {
        ...presets.generic.response,
        itemEnvelope: { key: "data", siblings: ["links"] },
      },
    });
    expect(inferMapping(both)).toBe("generic");
  });

  it("should_not_unwrap_when_data_is_not_an_object", () => {
    const listed = { type: "object", properties: { data: { type: "string" } } };

    expect(inferMapping(openapi(itemPath(listed)))).toBe("generic");
  });
});
