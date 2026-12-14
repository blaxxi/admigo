import { afterEach, expect, it, vi } from "vitest";
import { transport } from "../../src/graphql/transport.js";
import { httpContract } from "../transport/http-contract.js";

afterEach(() => vi.unstubAllGlobals());

httpContract("GraphQL", (options) => {
  const request = transport("https://example.test/graphql", {
    ...options,
    fetch: async (...args) => {
      const response = await (options.fetch ?? globalThis.fetch)(...args);
      return response.ok ? Response.json({ data: await response.json() }) : response;
    },
  });
  return (signal) => request({ query: "query { id }", variables: {} }, { signal });
});

it.each([
  ["https://example.test/graphql#docs", null],
  ["https://example.test/graphql?locale=en#docs", "en"],
  ["/graphql#docs", null],
  ["/graphql?locale=en#docs", "en"],
] as const)("should_send_query_auth_when_endpoint_has_a_fragment_%s", async (endpoint, locale) => {
  vi.stubGlobal("location", new URL("https://example.test/admin/products"));
  const urls: URL[] = [];
  const request = transport(endpoint, {
    auth: { kind: "apiKey", in: "query", name: "api_key", value: "fixture-key" },
    fetch: async (input) => {
      urls.push(new URL(String(input)));
      return Response.json({ data: { id: 1 } });
    },
  });
  await request({ query: "query { id }", variables: {} });
  expect(urls).toHaveLength(1);
  expect(urls[0]?.searchParams.get("api_key")).toBe("fixture-key");
  expect(urls[0]?.searchParams.get("locale")).toBe(locale);
  expect(urls[0]?.hash).toBe("");
});
