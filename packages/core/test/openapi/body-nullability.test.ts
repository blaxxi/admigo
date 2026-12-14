import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { fakeAdapter } from "../fake-adapter.js";

const BASE = "https://api.test";
const ENDPOINTS = { specUrl: `${BASE}/openapi.json`, baseUrl: BASE };
const CODE = { type: "string", pattern: "^[A-Z]{2}$" };

function json(schema: unknown) {
  return { description: "OK", content: { "application/json": { schema } } };
}

const member = {
  type: "object",
  required: ["id", "email", "region", "note"],
  properties: {
    id: { type: "integer" },
    email: { type: "string" },
    region: { type: "string", nullable: true },
    note: { type: "string", nullable: true },
  },
};

const spec = {
  openapi: "3.0.3",
  paths: {
    "/members": {
      get: { responses: { "200": json({ type: "array", items: member }) } },
      post: {
        requestBody: json({
          type: "object",
          required: ["email"],
          properties: { email: { type: "string" }, region: CODE, note: { type: "string" } },
        }),
        responses: { "201": json(member) },
      },
    },
    "/members/{id}": {
      get: { responses: { "200": json(member) } },
      patch: {
        requestBody: json({
          type: "object",
          properties: { region: { ...CODE, nullable: true }, note: { type: "string" } },
        }),
        responses: { "200": json(member) },
      },
    },
  },
};

function members() {
  const config = resolveConfig(introspectOpenApi(spec, { ...ENDPOINTS, mapping: "laravel" }));
  return createAdmin(config, { adapter: fakeAdapter().adapter }).resource("members");
}

function formField(mode: "create" | "update", name: string) {
  const field = members()
    .form(mode)
    .fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`missing ${mode} field ${name}`);
  return field;
}

describe("request body nullability", () => {
  it("should_keep_the_response_nullability_on_the_field", () => {
    const region = members().def.fields.find((field) => field.name === "region");

    expect(region).toMatchObject({ nullable: true, nullableIn: ["update"] });
  });

  it("should_refuse_null_in_a_create_form_when_the_create_body_is_not_nullable", () => {
    expect(formField("create", "region").nullable).toBe(false);
    expect(formField("create", "note").nullable).toBe(false);
  });

  it("should_accept_null_in_an_update_form_when_the_update_body_is_nullable", () => {
    expect(formField("update", "region").nullable).toBe(true);
    expect(formField("update", "note").nullable).toBe(false);
  });

  it("should_accept_a_blank_optional_field_with_a_pattern_in_the_create_form", () => {
    const form = members().form("create");

    const result = form.schema["~standard"].validate({ email: "a@b.test", region: "" });

    expect(result).not.toHaveProperty("issues");
  });
});
