import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import { createAdmin } from "../../src/admin/create-admin.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import type { Route } from "../fake-fetch.js";
import { makeField, makeResource } from "../factories.js";
import { presets } from "../../src/openapi/presets.js";
import catalogSpec from "../fixtures/scramble-catalog.openapi.json" with { type: "json" };
import operationsSpec from "../fixtures/scramble-operations.openapi.json" with { type: "json" };

const BASE = "http://127.0.0.1:8000/admin-api";

function setup(spec: unknown, routes: Record<string, Route>) {
  const config = resolveConfig(
    introspectOpenApi(spec, { specUrl: `${BASE}/openapi.json`, baseUrl: BASE, mapping: "laravel" }),
  );
  const fake = fakeFetch(routes);
  const adapter = createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch });
  const resource = (name: string) => {
    const found = config.resources.find((r) => r.name === name);
    if (found === undefined) throw new Error(`missing resource ${name}`);
    return found;
  };
  return { adapter, requests: fake.requests, resource };
}

const page = (data: unknown[], total = data.length) => ({
  data,
  links: {},
  meta: { current_page: 1, last_page: 1, per_page: 50, total },
});

describe("list shapes at runtime", () => {
  it("should_read_a_whole_unpaginated_list_without_sending_page_params", async () => {
    const rows = [{ provider: "llm", name: "LLM", low: false }];
    const { adapter, requests, resource } = setup(catalogSpec, {
      [`GET ${BASE}/balances`]: () => jsonResponse({ data: rows }),
    });

    const result = await adapter.list(resource("balances"), createQuery());

    expect(requests[0]?.url).toBe(`${BASE}/balances`);
    expect(result).toEqual({ items: rows, total: 1 });
    expect(adapter.capabilities(resource("balances")).total).toBe(true);
  });

  it("should_read_a_bare_array_list", async () => {
    const rows = [{ id: 1 }, { id: 2 }];
    const { adapter, resource } = setup(operationsSpec, {
      [`GET ${BASE}/scan-logs`]: () => jsonResponse(rows),
    });

    const result = await adapter.list(resource("scan-logs"), createQuery());

    expect(result).toEqual({ items: rows, total: 2 });
  });

  it("should_send_the_declared_search_param", async () => {
    const url = `${BASE}/users?search=ann&page=1&per_page=25`;
    const { adapter, requests, resource } = setup(catalogSpec, {
      [`GET ${url}`]: () => jsonResponse(page([{ id: 1, name: "Ann" }])),
    });

    await adapter.list(resource("users"), createQuery({ search: "ann" }));

    expect(requests[0]?.url).toBe(url);
    expect(adapter.capabilities(resource("users")).search).toBe(true);
  });

  it("should_not_send_a_page_size_the_server_does_not_accept", async () => {
    const url = `${BASE}/parcels?page=2`;
    const { adapter, requests, resource } = setup(operationsSpec, {
      [`GET ${url}`]: () => jsonResponse(page([{ id: 1, key: "a-1" }], 120)),
    });

    const result = await adapter.list(
      resource("parcels"),
      createQuery({ page: { kind: "offset", page: 2, perPage: 50 } }),
    );

    expect(requests[0]?.url).toBe(url);
    expect(result.total).toBe(120);
  });

  it("should_key_rows_without_an_id_by_their_identifying_fields", async () => {
    const row = { product_slug: "shelf", kind: "rules", locale: "en", pending_count: 2 };
    const { adapter, resource } = setup(catalogSpec, {
      [`GET ${BASE}/product-content-requests?page=1&per_page=25`]: () => jsonResponse(page([row])),
    });

    const result = await adapter.list(resource("product-content-requests"), createQuery());

    expect(result.items[0]).toMatchObject({ _key: JSON.stringify(["shelf", "rules", "en"]) });
  });
});

describe("update routes at runtime", () => {
  it("should_update_through_the_member_post_operation", async () => {
    const saved = { id: 5, name: "box", delivery_size: "box" };
    const { adapter, requests, resource } = setup(operationsSpec, {
      [`POST ${BASE}/package-types/5`]: () => jsonResponse({ data: saved }),
    });

    const result = await adapter.update(resource("package-types"), 5, { delivery_size: "box" });

    expect(requests[0]?.method).toBe("POST");
    expect(JSON.parse(requests[0]?.body ?? "")).toEqual({ delivery_size: "box" });
    expect(result).toEqual(saved);
  });

  it("should_update_through_the_patch_operation_by_route_key", async () => {
    const { adapter, requests, resource } = setup(catalogSpec, {
      [`PATCH ${BASE}/products/shelf`]: () => jsonResponse({ data: { id: 1, slug: "shelf" } }),
    });

    await adapter.update(resource("products"), "shelf", { name: "Shelf" });

    expect(requests[0]?.method).toBe("PATCH");
  });
});

describe("declared filters at runtime", () => {
  it("should_send_flat_filter_params_with_numeric_booleans", async () => {
    const url = `${BASE}/products?is_accessory=1&page=1&per_page=25`;
    const { adapter, requests, resource } = setup(catalogSpec, {
      [`GET ${url}`]: () => jsonResponse(page([])),
    });

    await adapter.list(
      resource("products"),
      createQuery({ filters: [{ field: "is_accessory", op: "eq", value: true }] }),
    );

    expect(requests[0]?.url).toBe(url);
  });

  it("should_send_mapped_booleans_through_the_filter_template", async () => {
    const mapping = {
      ...presets["laravel"],
      filter: {
        param: "{field}",
        ops: { eq: "", in: "" },
        opStyle: "suffix" as const,
        arraySeparator: ",",
        booleans: { true: "1", false: "0" },
      },
    };
    const url = `${BASE}/products?is_accessory=0&page=1&per_page=25`;
    const fake = fakeFetch({ [`GET ${url}`]: () => jsonResponse(page([])) });
    const adapter = createRestAdapter(
      resolveConfig(
        introspectOpenApi(catalogSpec, { specUrl: `${BASE}/openapi.json`, baseUrl: BASE, mapping }),
      ),
      { mapping, fetch: fake.fetch },
    );
    const products = makeResource({
      name: "products",
      path: "/products",
      fields: [makeField({ name: "is_accessory", type: "boolean", filterOps: ["eq"] })],
    });

    await adapter.list(
      products,
      createQuery({ filters: [{ field: "is_accessory", op: "eq", value: false }] }),
    );

    expect(fake.requests[0]?.url).toBe(url);
  });

  it("should_send_filter_only_params", async () => {
    const url = `${BASE}/assistant/attempts?feedback=down&page=1&per_page=25`;
    const { adapter, requests, resource } = setup(catalogSpec, {
      [`GET ${url}`]: () => jsonResponse(page([])),
    });

    await adapter.list(
      resource("assistant-attempts"),
      createQuery({ filters: [{ field: "feedback", op: "eq", value: "down" }] }),
    );

    expect(requests[0]?.url).toBe(url);
  });
});

describe("declared filter capabilities", () => {
  it("should_report_operators_of_declared_filter_params", () => {
    const { adapter, resource } = setup(operationsSpec, {});
    expect(adapter.capabilities(resource("irrelevant-parcels")).filterOps).toContain("eq");
    const { adapter: catalog, resource: catalogResource } = setup(catalogSpec, {});
    expect(catalog.capabilities(catalogResource("products")).filterOps).toEqual(
      expect.arrayContaining(["eq", "in"]),
    );
  });
});

describe("mapping diagnostics", () => {
  it("should_count_declared_filter_and_search_params_as_explained", () => {
    const config = resolveConfig(
      introspectOpenApi(catalogSpec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" }),
    );
    const adapter = createRestAdapter(config, { mapping: "laravel" });
    const products = config.resources.find((r) => r.name === "products");
    if (products === undefined) throw new Error("missing products");

    expect(adapter.diagnostics(products)).toEqual([]);
  });
});

describe("sub-collections at runtime", () => {
  it("should_read_a_member_list_through_its_own_operation", async () => {
    const url = `${BASE}/users/9/favorites?page=1&per_page=25`;
    const rows = [
      { product: { id: 1, slug: "shelf", name: "Shelf" }, added_at: "2026-11-01T10:00:00Z" },
    ];
    const config = resolveConfig(
      introspectOpenApi(catalogSpec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" }),
    );
    const fake = fakeFetch({ [`GET ${url}`]: () => jsonResponse(page(rows)) });
    const admin = createAdmin(config, {
      adapter: createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch }),
    });

    const result = await admin.resource("users").related("favorites", 9, createQuery());

    expect(fake.requests[0]?.url).toBe(url);
    expect(result.items).toHaveLength(1);
  });
});

describe("file responses", () => {
  it("should_answer_a_binary_response_as_a_blob", async () => {
    const { adapter } = setup(operationsSpec, {
      [`POST ${BASE}/parcels/watch/a-1`]: () =>
        new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { "Content-Type": "application/pdf" },
        }),
    });
    const config = resolveConfig(
      introspectOpenApi(operationsSpec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" }),
    );
    const watch = config.operations.find((op) => op.id === "admin-api.parcels.watch");
    if (watch === undefined) throw new Error("missing watch");

    const answer = await adapter.invoke(watch, { path: { parcel: "a-1" } });

    expect(answer).toBeInstanceOf(Blob);
    expect((answer as Blob).type).toBe("application/pdf");
  });

  it("should_name_the_file_after_the_content_disposition", async () => {
    const { adapter } = setup(operationsSpec, {
      [`POST ${BASE}/parcels/watch/a-1`]: () =>
        new Response("sku,email\n", {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="report-waitlist-2026-11-19.csv"',
          },
        }),
    });
    const config = resolveConfig(
      introspectOpenApi(operationsSpec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" }),
    );
    const watch = config.operations.find((op) => op.id === "admin-api.parcels.watch");
    if (watch === undefined) throw new Error("missing watch");

    const answer = await adapter.invoke(watch, { path: { parcel: "a-1" } });

    expect(answer).toBeInstanceOf(File);
    expect((answer as File).name).toBe("report-waitlist-2026-11-19.csv");
  });
});

describe("nested record pages", () => {
  it("should_open_a_nested_record_by_its_parent_and_own_ids", async () => {
    const url = `${BASE}/sources/12/revisions/5`;
    const { adapter, requests, resource } = setup(catalogSpec, {
      [`GET ${url}`]: () => jsonResponse({ data: { id: 5, source_id: 12, number: 2 } }),
    });
    const revisions = resource("sources-revisions");

    expect(revisions.operations.get).toBe(true);
    expect(revisions.key).toEqual(["source_id", "id"]);
    const record = await adapter.get(revisions, JSON.stringify([12, 5]));

    expect(requests[0]?.url).toBe(url);
    expect(record).toMatchObject({ id: 5, _key: "[12,5]" });
  });

  it("should_list_a_grandchild_collection_under_a_nested_record", async () => {
    const url = `${BASE}/sources/12/revisions/5/compiled-pages`;
    const config = resolveConfig(
      introspectOpenApi(catalogSpec, { specUrl: BASE, baseUrl: BASE, mapping: "laravel" }),
    );
    const fake = fakeFetch({ [`GET ${url}`]: () => jsonResponse({ data: [{ id: 1 }] }) });
    const admin = createAdmin(config, {
      adapter: createRestAdapter(config, { mapping: "laravel", fetch: fake.fetch }),
    });

    await admin
      .resource("sources-revisions")
      .related("compiled-pages", JSON.stringify([12, 5]), createQuery());

    expect(fake.requests[0]?.url).toBe(url);
  });
});
