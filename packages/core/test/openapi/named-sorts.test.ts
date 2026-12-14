import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import { parseQuery } from "../../src/query/url.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createRestAdapter } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "./../fake-fetch.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const BASE = "https://api.example.com";
const OPTIONS = [
  { value: "demand", label: "Most requested", default: true },
  { value: "recent", label: "Most recent" },
] as const;
const requests = makeResource({
  name: "requests",
  path: "/api/requests",
  listing: { sort: { param: "sort" }, sortOptions: OPTIONS },
  fields: [makeField({ name: "id", type: "integer" }), makeField({ name: "title" })],
});

describe("named sort options", () => {
  it("should_send_a_named_option_as_the_bare_sort_value", async () => {
    const url = `${BASE}/api/requests?page=1&per_page=25&sort=recent`;
    const fake = fakeFetch({
      [`GET ${url}`]: () => jsonResponse({ data: [], meta: { total: 0 } }),
    });
    const config = resolveConfig(makeGenerated({ resources: [requests] }));
    const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });

    await adapter.list(requests, createQuery({ sort: [{ field: "recent", dir: "desc" }] }));

    expect(fake.requests[0]?.url).toBe(url);
  });

  it("should_read_a_named_option_from_the_url_as_the_sort", () => {
    const parsed = parseQuery(new URLSearchParams("s=recent"), requests);

    expect(parsed.query.sort).toEqual([{ field: "recent", dir: "asc" }]);
    expect(parsed.dropped).toEqual([]);
  });

  it("should_accept_sort_options_in_resource_overrides", () => {
    const config = resolveConfig(
      makeGenerated({ resources: [makeResource({ name: "requests" })] }),
      {
        resources: {
          requests: { listing: { sortOptions: [{ value: "demand", label: "Most requested" }] } },
        },
      },
    );

    expect(config.resources[0]?.listing?.sortOptions?.[0]?.label).toBe("Most requested");
  });
});
