import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminError } from "../../src/errors.js";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import { createRestAdapter } from "../../src/openapi/rest-adapter.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { makeResource, restConfig } from "../factories.js";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { SDL, required } from "../graphql/fixture.js";

const graphql = introspectGraphql(SDL, { endpoint: "https://api.test/graphql" });
const regions = required(graphql.config.resources.find((r) => r.name === "regions"));
const postgrest = introspectPostgrest(spec, { baseUrl: "https://api.test/rest/v1" });
const tasks = required(postgrest.config.resources.find((r) => r.name === "tasks"));
const page = new URL("https://admin.test:8443/admin/products?view=list#details");

afterEach(() => vi.unstubAllGlobals());

describe.each([
  {
    name: "GraphQL",
    endpoint: "/graphql",
    path: "/graphql",
    response: { data: { r0: { __typename: "Region", id: "r1" } } },
    async read(baseUrl: string, fetch: typeof globalThis.fetch) {
      const config = {
        ...graphql.config,
        dataSource: { ...graphql.config.dataSource, baseUrl },
      };
      return createGraphqlAdapter(config, { metadata: graphql.metadata, fetch }).get(regions, "r1");
    },
  },
  {
    name: "PostgREST",
    endpoint: "/rest/v1",
    path: "/rest/v1/tasks?id=in.%28%22r1%22%29&select=*",
    response: [{ id: "r1" }],
    async read(baseUrl: string, fetch: typeof globalThis.fetch) {
      const config = {
        ...postgrest.config,
        dataSource: { ...postgrest.config.dataSource, baseUrl },
      };
      return createPostgrestAdapter(config, { resources: postgrest.resources, fetch }).get(
        tasks,
        "r1",
      );
    },
  },
  {
    name: "REST",
    endpoint: "/api",
    path: "/api/products/r1",
    response: { id: "r1" },
    async read(baseUrl: string, fetch: typeof globalThis.fetch) {
      return createRestAdapter(restConfig({ baseUrl }), { fetch }).get(makeResource(), "r1");
    },
  },
])("$name endpoint resolution", ({ endpoint, path, response, read }) => {
  it.each(["/", ""])(
    "should_resolve_relative_endpoint_from_origin_when_prefix_is_%s",
    async (prefix) => {
      vi.stubGlobal("location", page);
      const urls: string[] = [];
      const result = await read(prefix + endpoint.slice(1), async (input) => {
        urls.push(String(input));
        return Response.json(response);
      });
      expect(result).toEqual({ id: "r1" });
      expect(urls).toEqual([`https://admin.test:8443${path}`]);
    },
  );

  it.each([page, undefined])(
    "should_preserve_absolute_endpoint_when_location_is_%s",
    async (location) => {
      vi.stubGlobal("location", location);
      const urls: string[] = [];
      const result = await read(`https://api.test:9443${endpoint}`, async (input) => {
        urls.push(String(input));
        return Response.json(response);
      });
      expect(result).toEqual({ id: "r1" });
      expect(urls).toEqual([`https://api.test:9443${path}`]);
    },
  );

  it("should_report_configuration_error_when_relative_endpoint_has_no_location", async () => {
    vi.stubGlobal("location", undefined);
    const fetch = vi.fn(async () => Response.json(response));
    const pending = read(endpoint, fetch);
    await expect(pending).rejects.toBeInstanceOf(AdminError);
    await expect(pending).rejects.toMatchObject({
      kind: "server",
      delivery: "notSent",
      message: expect.stringMatching(/absolute URL/i),
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
