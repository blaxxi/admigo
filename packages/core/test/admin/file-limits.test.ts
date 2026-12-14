import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import type { FormIssue } from "../../src/forms/types.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const BASE = "https://api.test";
const PDF = "application/pdf";
const LIMIT_BYTES = 1024;
const SOURCES = makeResource({
  name: "sources",
  path: "/sources",
  fields: [
    makeField({ name: "title" }),
    makeField({
      name: "file",
      type: "file",
      writeOnly: true,
      file: { accept: [PDF, ".epub"], maxBytes: LIMIT_BYTES },
    }),
  ],
});

function fileSchema() {
  const issues: FormIssue[] = [];
  const admin = createAdmin(resolveConfig(makeGenerated({ resources: [SOURCES] })), {
    adapter: fakeAdapter().adapter,
    formatIssue: (issue) => {
      issues.push(issue);
      return issue.code;
    },
  });
  const schema = admin.resource("sources").form("create").fieldSchemas["file"];
  if (schema === undefined) throw new Error("no file schema");
  return { schema, issues };
}

function upload(bytes: number, name: string, type: string): File {
  return new File(["x".repeat(bytes)], name, { type });
}

describe("file limits", () => {
  it("should_accept_a_file_of_an_accepted_type_within_the_limit", async () => {
    const { schema } = fileSchema();

    const pdf = await schema["~standard"].validate(upload(LIMIT_BYTES, "rules.pdf", PDF));
    const book = await schema["~standard"].validate(upload(1, "rules.epub", ""));

    expect(pdf.issues).toBeUndefined();
    expect(book.issues).toBeUndefined();
  });

  it("should_reject_a_file_over_the_size_limit", async () => {
    const { schema, issues } = fileSchema();

    const result = await schema["~standard"].validate(upload(LIMIT_BYTES + 1, "big.pdf", PDF));

    expect(result.issues?.[0]?.message).toBe("maxBytes");
    expect(issues).toContainEqual(
      expect.objectContaining({ code: "maxBytes", params: { limit: LIMIT_BYTES } }),
    );
  });

  it("should_reject_a_file_of_another_type", async () => {
    const { schema, issues } = fileSchema();

    const result = await schema["~standard"].validate(upload(1, "photo.png", "image/png"));

    expect(result.issues?.[0]?.message).toBe("fileType");
    expect(issues).toContainEqual(
      expect.objectContaining({ code: "fileType", params: { types: `${PDF}, .epub` } }),
    );
  });

  it("should_read_accepted_types_from_the_spec", () => {
    const spec = {
      openapi: "3.1.0",
      info: { title: "t", version: "1" },
      paths: {
        "/sources": {
          post: {
            operationId: "sources.store",
            requestBody: {
              content: {
                "multipart/form-data": {
                  schema: {
                    type: "object",
                    properties: {
                      file: { type: "string", format: "binary", contentMediaType: PDF },
                      cover: { type: "string", format: "binary" },
                      blob: {
                        type: "string",
                        format: "binary",
                        contentMediaType: "application/octet-stream",
                      },
                    },
                  },
                  encoding: { cover: { contentType: "image/png, image/jpeg" } },
                },
              },
            },
            responses: { "201": { description: "Created" } },
          },
        },
      },
    };

    const generated = introspectOpenApi(spec, { specUrl: `${BASE}/spec.json`, baseUrl: BASE });
    const fields = generated.operations?.[0]?.body?.fields ?? [];
    const byName = (name: string) => fields.find((field) => field.name === name);

    expect(byName("file")?.file).toEqual({ accept: [PDF] });
    expect(byName("cover")?.file).toEqual({ accept: ["image/png", "image/jpeg"] });
    expect(byName("blob")?.file).toBeUndefined();
  });
});
