import { resolveConfig } from "@admigo/core";
import type { ResourceDef } from "@admigo/core";
import { createRestAdapter, presets } from "@admigo/core/openapi";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { expect, it } from "vitest";
import { loadSource } from "../src/sources/load.js";
import { input } from "./helpers.js";

const BASE = "http://localhost:8080/api";
const IDS = [3, 5];

async function lookup(mapping?: RestAdapterOptions["mapping"]) {
  const result = await loadSource(
    { kind: "openapi", input, baseUrl: BASE },
    { root: ".", ...(mapping !== undefined && { mapping }) },
  );
  const config = resolveConfig({
    ...result.generated,
    resources: result.generated.resources.map(({ source, ...resource }): ResourceDef => {
      expect(source).toBe("openapi");
      return resource;
    }),
  });
  const urls: string[] = [];
  const adapter = createRestAdapter(config, {
    mapping: result.mapping,
    fetch: async (request) => {
      const url = new URL(String(request instanceof Request ? request.url : request));
      urls.push(decodeURIComponent(`${url.pathname}${url.search}`));
      const id = Number(url.pathname.split("/").at(-1));
      return Response.json(
        Number.isNaN(id)
          ? { data: IDS.map((value) => ({ id: value })), meta: { total: IDS.length } }
          : { data: { id } },
      );
    },
  });
  const customers = config.resources.find((resource) => resource.name === "customers");
  if (customers === undefined) throw new Error("Customers were not discovered");
  const found = await adapter.getMany(customers, IDS);
  return { found, urls, strategy: adapter.capabilities(customers).getMany };
}

it("should_read_each_record_when_the_spec_declares_no_id_in_filter", async () => {
  const { found, urls, strategy } = await lookup();

  expect(urls).toEqual(["/api/customers/3", "/api/customers/5"]);
  expect(strategy).toBe("fanout");
  expect(found).toEqual({ records: [{ id: 3 }, { id: 5 }], missing: [] });
});

it("should_filter_by_id_when_the_spec_declares_the_id_in_filter_in_the_mapping_style", async () => {
  const { found, urls, strategy } = await lookup({
    ...presets.laravel,
    filter: {
      ...presets.laravel.filter,
      param: "filter[{field}][{op}]",
      opStyle: "param-template",
      ops: { eq: "", in: "", gt: "gt", hasAny: "in" },
    },
  });

  expect(strategy).toBe("filterIn");
  expect(urls).toHaveLength(1);
  expect(urls[0]).toContain("filter[id]=3,5");
  expect(found).toEqual({ records: [{ id: 3 }, { id: 5 }], missing: [] });
});
