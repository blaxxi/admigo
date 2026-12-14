import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeResource, restConfig } from "../factories.js";

const BASE = "https://api.test";
const DOCUMENTS_URL = `${BASE}/api/documents?page=1&per_page=25`;
const TO_SEND = 4;
const SENT = 9;
const LISTING = { meta: { kpis: "kpis", gate: "meta.gate" } };

function adapterFor(body: unknown, listing: object = LISTING) {
  const documents = makeResource({ name: "documents", path: "/api/documents", listing });
  const fake = fakeFetch({ [`GET ${DOCUMENTS_URL}`]: () => jsonResponse(body) });
  const adapter = createRestAdapter(restConfig({ resources: [documents] }), {
    mapping: "laravel",
    fetch: fake.fetch,
  });
  return { adapter, documents };
}

describe("list response extras", () => {
  it("should_return_named_sibling_objects_when_listing_meta_names_their_paths", async () => {
    const { adapter, documents } = adapterFor({
      data: [{ id: 1 }],
      kpis: { to_send: TO_SEND, sent: SENT },
      meta: { total: 1, gate: { enabled: false, reason: "paused" } },
    });

    const result = await adapter.list(documents, createQuery());

    expect(result.meta).toEqual({
      kpis: { to_send: TO_SEND, sent: SENT },
      gate: { enabled: false, reason: "paused" },
    });
  });

  it("should_leave_a_missing_path_out_of_the_meta", async () => {
    const { adapter, documents } = adapterFor({ data: [], meta: { total: 0 } });

    const result = await adapter.list(documents, createQuery());

    expect(result.meta).toEqual({});
  });

  it("should_return_no_meta_when_the_listing_names_none", async () => {
    const { adapter, documents } = adapterFor({ data: [], kpis: { sent: SENT } }, {});

    const result = await adapter.list(documents, createQuery());

    expect(result).not.toHaveProperty("meta");
  });

  it("should_accept_listing_meta_in_resource_overrides", () => {
    const config = resolveConfig(
      { version: 1, dataSource: { kind: "rest", baseUrl: BASE }, resources: [makeResource()] },
      { resources: { products: { listing: { meta: { kpis: "kpis" } } } } },
    );

    expect(config.resources[0]?.listing?.meta).toEqual({ kpis: "kpis" });
  });

  it("should_reject_an_empty_meta_path", () => {
    expect(() =>
      resolveConfig(
        { version: 1, dataSource: { kind: "rest", baseUrl: BASE }, resources: [makeResource()] },
        { resources: { products: { listing: { meta: { kpis: "" } } } } },
      ),
    ).toThrow();
  });
});
