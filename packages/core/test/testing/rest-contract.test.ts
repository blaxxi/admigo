import { afterEach, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { createRestAdapter, introspectOpenApi, presets } from "../../src/openapi/index.js";
import type { RestAdapterOptions } from "../../src/openapi/index.js";
import type { PlainRecord, Query } from "../../src/model/index.js";
import { assertAdapterContract } from "../../src/testing/index.js";
import { checkBulk } from "../../src/testing/writes.js";
import { checkFailures } from "../../src/testing/failures.js";
import { buildFormSchema } from "../../src/forms/schema.js";
import type { AdapterContractHarness } from "../../src/testing/index.js";
import lumenSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };
import irregular from "../fixtures/irregular-rest.json" with { type: "json" };
import shapes from "../fixtures/shape-heavy.records.json" with { type: "json" };
import { makeField, makeResource } from "../factories.js";
import { fixtureFetch, restFixture } from "./fixture-server.js";
import { shapeDecode, shapeEncode, shapeList, shapeMapping } from "./shape-codec.js";
import { MAX_IDS_PER_REQUEST } from "../../src/internal/limits.js";

const BASE = "https://contract.example.test";
const QUERY: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 10 } };
const server = setupServer();
const fetch = fixtureFetch(() => server.listHandlers());

afterEach(() => server.resetHandlers());

const LUMEN_RECORDS = [
  {
    id: 1,
    name: { en: "Amber lamp" },
    display_name: "Amber lamp",
    description: { en: "Amber glass" },
    price: 12.99,
    units_sold: 1,
    revenue: 12.99,
    status: "active",
    rating: 4,
    category_id: 1,
    category: { id: 1, name: "Lighting", parent_id: null },
    image_url: null,
    images: [],
    tags: [],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    meta: { rules: { status: { enumValues: ["draft", "active", "archived"] } } },
  },
  {
    id: 2,
    name: { en: "Birch lamp" },
    display_name: "Birch lamp",
    description: { en: "Birch wood" },
    price: 29.5,
    units_sold: 2,
    revenue: 59,
    status: "draft",
    rating: null,
    category_id: 1,
    category: { id: 1, name: "Lighting", parent_id: null },
    image_url: "https://images.example.test/birch.jpg",
    images: [],
    tags: [{ id: 7, name: "New arrival" }],
    created_at: "2026-01-02T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    meta: { rules: { status: { enumValues: ["draft", "active", "archived"] } } },
  },
  {
    id: 3,
    name: { en: "Cobalt lamp" },
    display_name: "Cobalt lamp",
    description: { en: "Blue glass" },
    price: 40,
    units_sold: 5,
    revenue: 200,
    status: "active",
    rating: 5,
    category_id: 2,
    category: { id: 2, name: "Decorative lighting", parent_id: 1 },
    image_url: null,
    images: [],
    tags: [],
    created_at: "2026-01-03T00:00:00Z",
    updated_at: "2026-01-03T00:00:00Z",
    meta: { rules: { status: { enumValues: ["draft", "active", "archived"] } } },
  },
];

function queries(records: readonly PlainRecord[]) {
  return [
    {
      query: { ...QUERY, search: String(records[1]?.["display_name"] ?? records[1]?.["name"]) },
      records: [records[1]!],
      total: 1,
    },
    {
      query: { ...QUERY, filters: [{ field: "status", op: "eq" as const, value: "draft" }] },
      records: [records[1]!],
      total: 1,
    },
    {
      query: { ...QUERY, sort: [{ field: "name", dir: "desc" as const }] },
      records: [records[2]!, records[1]!, records[0]!],
      total: 3,
    },
  ];
}

function largeLookup(records: readonly PlainRecord[]) {
  const missing = Array.from({ length: MAX_IDS_PER_REQUEST }, (_, index) => `missing-${index}`);
  const id = records[0]?.["id"];
  if (typeof id !== "string" && typeof id !== "number") throw new Error("Missing fixture id");
  return { ids: [...missing, id], records: [records[0]!], missing };
}

function lumenHarness(persistValidation = false): AdapterContractHarness {
  const config = introspectOpenApi(lumenSpec, {
    specUrl: BASE + "/docs/api.json",
    baseUrl: BASE,
    mapping: "laravel",
  });
  const resource = config.resources.find((resource) => resource.name === "products")!;
  const fixture = restFixture({
    baseUrl: BASE,
    path: "/products",
    records: LUMEN_RECORDS,
    shape: "lumen",
    nativeBulk: true,
    persistValidation,
  });
  server.use(...fixture.handlers);
  return {
    mode: "fixture",
    adapter: createRestAdapter(config, { fetch, mapping: "laravel", validateOnly: "precognition" }),
    resource,
    records: LUMEN_RECORDS,
    missingId: 999,
    getMany: largeLookup(LUMEN_RECORDS),
    bulk: {
      query: { ...QUERY, filters: [{ field: "status", op: "eq", value: "active" }] },
      except: [3],
      ids: [1],
    },
    queries: [
      ...queries(LUMEN_RECORDS),
      {
        query: { ...QUERY, filters: [{ field: "id", op: "eq", value: 2 }] },
        records: [LUMEN_RECORDS[1]!],
        total: 1,
      },
      {
        query: { ...QUERY, filters: [{ field: "id", op: "in", value: [1, 3] }] },
        records: [LUMEN_RECORDS[0]!, LUMEN_RECORDS[2]!],
        total: 2,
      },
      {
        query: { ...QUERY, filters: [{ field: "category_id", op: "eq", value: 2 }] },
        records: [LUMEN_RECORDS[2]!],
        total: 1,
      },
      {
        query: { ...QUERY, filters: [{ field: "category_id", op: "in", value: [1] }] },
        records: [LUMEN_RECORDS[0]!, LUMEN_RECORDS[1]!],
        total: 2,
      },
      {
        query: { ...QUERY, filters: [{ field: "tags", op: "hasAny", value: [7] }] },
        records: [LUMEN_RECORDS[1]!],
        total: 1,
      },
      {
        query: { ...QUERY, filters: [{ field: "rating", op: "eq", value: 5 }] },
        records: [LUMEN_RECORDS[2]!],
        total: 1,
      },
      {
        query: { ...QUERY, filters: [{ field: "name", op: "eq", value: "birch" }] },
        records: [LUMEN_RECORDS[1]!],
        total: 1,
      },
      {
        query: { ...QUERY, filters: [{ field: "name", op: "in", value: ["amber", "cobalt"] }] },
        records: [LUMEN_RECORDS[0]!, LUMEN_RECORDS[2]!],
        total: 2,
      },
      {
        query: { ...QUERY, filters: [{ field: "description", op: "eq", value: "glass" }] },
        records: [LUMEN_RECORDS[0]!, LUMEN_RECORDS[2]!],
        total: 2,
      },
      {
        query: { ...QUERY, filters: [{ field: "description", op: "in", value: ["wood", "blue"] }] },
        records: [LUMEN_RECORDS[1]!, LUMEN_RECORDS[2]!],
        total: 2,
      },
      ...["id", "price", "units_sold", "revenue", "created_at"].map((field) => ({
        query: { ...QUERY, sort: [{ field, dir: "desc" as const }] },
        records: [LUMEN_RECORDS[2]!, LUMEN_RECORDS[1]!, LUMEN_RECORDS[0]!],
        total: 3,
      })),
      {
        query: { ...QUERY, sort: [{ field: "rating", dir: "desc" as const }] },
        records: [LUMEN_RECORDS[2]!, LUMEN_RECORDS[0]!, LUMEN_RECORDS[1]!],
        total: 3,
      },
    ],
    writes: {
      create: {
        name: { en: "Dune lamp" },
        description: { en: "Sand glass" },
        price: 17.51,
        status: "draft",
        category_id: 1,
      },
      update: {
        name: { en: "Dune lamp revised" },
        description: { en: "Sand glass, revised" },
        price: 19.01,
      },
    },
    observeState: fixture.observeState,
    failures: fixture.failures,
  };
}

const WIDGET_RECORDS = [
  { id: "w-1", name: "Amber", status: "active", rank: 30 },
  { id: "w-2", name: "Birch", status: "draft", rank: 10 },
  { id: "w-3", name: "Cobalt", status: "active", rank: 20 },
];

const widgetOptions: NonNullable<RestAdapterOptions["resources"]>[string] = {
  mapping: {
    ...presets.generic,
    response: {
      itemsPath: "results",
      totalPath: "count",
      itemEnvelope: { key: "result", siblings: [] },
    },
  },
  filterOps: ["eq"],
  total: true,
  listParams(query) {
    if (query.page.kind !== "offset") throw new Error("Cursor paging is not supported");
    const params: Record<string, string> = {
      offset: String((query.page.page - 1) * query.page.perPage),
      limit: String(query.page.perPage),
    };
    for (const filter of query.filters) {
      params[`filter_${filter.field}`] = Array.isArray(filter.value)
        ? filter.value.join("|")
        : String(filter.value);
    }
    const sort = query.sort[0];
    if (sort) {
      params["sort_by"] = sort.field;
      params["sort_direction"] = sort.dir;
    }
    return params;
  },
  decode(raw) {
    const record = raw as {
      key: string;
      attributes: { label: string; status: string; rank: number };
    };
    return {
      id: record.key,
      name: record.attributes.label,
      status: record.attributes.status,
      rank: record.attributes.rank,
    };
  },
  encode(record) {
    const attributes: Record<string, unknown> = { ...record };
    const name = attributes["name"];
    delete attributes["name"];
    delete attributes["id"];
    return { attributes: { ...attributes, ...(name !== undefined && { label: name }) } };
  },
};

function irregularHarness(options: Partial<typeof widgetOptions> = {}) {
  const widgets = restFixture({
    baseUrl: BASE,
    path: "/widgets",
    records: irregular.widgets,
    shape: "offset",
  });
  const notes = restFixture({
    baseUrl: BASE,
    path: "/notes",
    records: irregular.notes,
    shape: "plain",
    validation: "query",
  });
  server.use(...widgets.handlers, ...notes.handlers);
  const fields = [
    makeField({ name: "id", type: "string", readOnly: true, filterOps: [] }),
    makeField({ name: "name", sortable: true, filterOps: [] }),
    makeField({ name: "status", filterOps: ["eq"], sortable: false }),
  ];
  const config = {
    dataSource: { kind: "rest" as const, baseUrl: BASE },
    operations: [],
    resources: [
      makeResource({ name: "widgets", path: "/widgets", fields }),
      makeResource({ name: "notes", path: "/notes", fields }),
    ],
  };
  const adapter = createRestAdapter(config, {
    fetch,
    mapping: {
      ...presets.generic,
      response: {
        ...presets.generic.response,
        itemEnvelope: presets.laravel.response.itemEnvelope,
      },
    },
    validateOnly: { query: { dry_run: "1" }, confirm: { header: "X-Validated", value: "true" } },
    resources: { widgets: { ...widgetOptions, ...options } },
  });
  const harness: AdapterContractHarness = {
    mode: "fixture",
    adapter,
    resource: makeResource({ name: "widgets", path: "/widgets", fields }),
    records: WIDGET_RECORDS,
    missingId: "w-999",
    queries: queries(WIDGET_RECORDS),
    writes: {
      create: { name: "Dune", status: "draft", rank: 40 },
      update: { name: "Dune revised", rank: 41 },
    },
    observeState: widgets.observeState,
    failures: widgets.failures,
  };
  return { harness, config, fields, notes };
}

function shapeHarness(): AdapterContractHarness {
  const fixture = restFixture({
    baseUrl: BASE,
    path: "/catalog",
    records: shapes.wireRecords,
    shape: "shape",
  });
  server.use(...fixture.handlers);
  const resource = makeResource({
    name: "catalog",
    path: "/catalog",
    fields: [
      makeField({ name: "id", type: "string", readOnly: true, filterOps: ["in"] }),
      makeField({ name: "name", sortable: true, filterOps: [] }),
      makeField({ name: "status", filterOps: ["eq"], sortable: false }),
      makeField({
        name: "dimensions",
        type: "object",
        fields: [
          makeField({ name: "width", type: "number" }),
          makeField({ name: "height", type: "number" }),
          makeField({ name: "unit" }),
          makeField({
            name: "package",
            type: "object",
            fields: [
              makeField({ name: "fragile", type: "boolean" }),
              makeField({ name: "weight", type: "number" }),
            ],
          }),
        ],
      }),
      makeField({
        name: "variants",
        type: "list",
        items: makeField({
          name: "variant",
          type: "object",
          fields: [
            makeField({ name: "id", type: "integer", readOnly: true }),
            makeField({ name: "sku" }),
            makeField({ name: "options", type: "object" }),
            makeField({
              name: "stock",
              type: "list",
              items: makeField({ name: "stock", type: "object" }),
            }),
          ],
        }),
      }),
      makeField({
        name: "translations",
        type: "translatable",
        locales: ["en", "pt"],
        items: makeField({
          name: "translation",
          type: "object",
          fields: [
            makeField({ name: "title" }),
            makeField({ name: "description", nullable: true }),
          ],
        }),
      }),
      makeField({
        name: "owner",
        type: "relation",
        nullable: true,
        relation: {
          kind: "belongsTo",
          polymorphic: {
            location: "value",
            typeField: "type",
            idField: "id",
            resources: { suppliers: "suppliers", makers: "makers" },
          },
        },
      }),
      makeField({
        name: "tags",
        type: "list",
        items: makeField({
          name: "tag",
          label: "Tag",
          type: "relation",
          relation: { kind: "belongsTo", resource: "tags", embedding: "object" },
          fields: [
            makeField({ name: "id", type: "integer", readOnly: true }),
            makeField({ name: "name" }),
            makeField({
              name: "pivot",
              type: "object",
              fields: [
                makeField({ name: "position", type: "integer" }),
                makeField({ name: "featured", type: "boolean" }),
              ],
            }),
          ],
        }),
      }),
      makeField({
        name: "price_cents",
        type: "money",
        money: { scale: "minor", currency: "EUR", fractionDigits: 2 },
      }),
    ].map((field) => ({ filterOps: [], ...field })),
  });
  return {
    mode: "fixture",
    adapter: createRestAdapter(
      { dataSource: { kind: "rest", baseUrl: BASE }, operations: [], resources: [resource] },
      {
        fetch,
        mapping: {
          ...presets.generic,
          response: {
            ...presets.generic.response,
            itemEnvelope: presets.laravel.response.itemEnvelope,
          },
        },
        validateOnly: "precognition",
        resources: {
          catalog: {
            mapping: shapeMapping,
            list: shapeList,
            decode: shapeDecode,
            encode: shapeEncode,
          },
        },
      },
    ),
    resource,
    wire: { records: shapes.wireRecords, decode: shapeDecode, encode: shapeEncode },
    getMany: largeLookup(shapes.records),
    records: shapes.records,
    missingId: "PT:999",
    queries: [
      ...queries(shapes.records),
      {
        query: { ...QUERY, filters: [{ field: "id", op: "in", value: ["PT:1", "PT:3"] }] },
        records: [shapes.records[0]!, shapes.records[2]!],
        total: 2,
      },
    ],
    writes: { create: shapes.create, update: shapes.update },
    observeState: fixture.observeState,
    failures: fixture.failures,
  };
}

describe("REST adapter contract over HTTP", () => {
  it("should_require_a_nonmatching_control_when_query_fixture_matches_every_record", async () => {
    const harness = lumenHarness();
    await expect(
      checkBulk(
        {
          ...harness,
          bulk: {
            query: { ...QUERY, filters: [{ field: "id", op: "in", value: [1, 2, 3] }] },
            except: [3],
            ids: [1, 2],
          },
        },
        harness.adapter.capabilities(harness.resource),
        [1, 2, 3],
      ),
    ).rejects.toThrow(/bulk.query.*nonmatching/);
  });

  it("should_reject_the_fixture_before_delete_when_update_changes_query_membership", async () => {
    const harness = lumenHarness();
    let deletes = 0;
    const deleteMany = harness.adapter.deleteMany!;
    harness.adapter.deleteMany = async (...args) => {
      deletes += 1;
      return deleteMany(...args);
    };
    await expect(
      checkBulk(
        {
          ...harness,
          writes: { ...harness.writes, update: { status: "draft" } },
        },
        harness.adapter.capabilities(harness.resource),
        [1, 2, 3],
      ),
    ).rejects.toThrow(/bulk.query.fixture.*preserve.*membership/);
    expect(deletes).toBe(0);
  });

  it("should_reject_oversized_lookup_when_adapter_sends_every_id_in_one_request", async () => {
    const harness = lumenHarness();
    harness.adapter.getMany = async (resource, requested) => {
      const ids = [...new Set(requested)];
      if (ids.length === 0) return { records: [], missing: [] };
      const result = await harness.adapter.list(resource, {
        ...QUERY,
        filters: [{ field: resource.idField, op: "in", value: ids }],
        page: { kind: "offset", page: 1, perPage: ids.length },
      });
      const byId = new Map(
        result.items.map((record) => [String(record[resource.idField]), record]),
      );
      return {
        records: ids.flatMap((id) => {
          const record = byId.get(String(id));
          return record === undefined ? [] : [record];
        }),
        missing: ids.filter((id) => !byId.has(String(id))),
      };
    };
    await expect(assertAdapterContract(harness)).rejects.toThrow(/getMany.large/);
  });

  it("should_preserve_partial_native_outcomes_when_rows_fail_or_are_unreported", async () => {
    const harness = lumenHarness();
    await checkFailures(
      {
        ...harness,
        failures: {
          ...harness.failures,
          bulk: {
            prepare() {
              server.use(
                http.post(
                  BASE + "/products/bulk-update",
                  async () => {
                    await harness.adapter.update!(harness.resource, 1, harness.writes!.update!);
                    return HttpResponse.json({
                      succeeded: [1],
                      failed: [{ id: 2, message: "Invalid product", status: 422 }],
                    });
                  },
                  { once: true },
                ),
              );
            },
            succeeded: [1],
            failed: [2],
            unconfirmed: [3],
          },
        },
      },
      harness.adapter.capabilities(harness.resource),
    );
  });

  it("should_reject_ignored_exclusions_when_bulk_query_updates_matching_records", async () => {
    const harness = lumenHarness();
    const updateMany = harness.adapter.updateMany!;
    harness.adapter.updateMany = (resource, selection, data) =>
      updateMany(
        resource,
        selection.kind === "query" ? { ...selection, except: [] } : selection,
        data,
      );
    await expect(assertAdapterContract(harness)).rejects.toThrow(/updateMany/);
  });

  it("should_reject_ignored_filter_when_bulk_query_deletes_matching_records", async () => {
    const harness = lumenHarness();
    const deleteMany = harness.adapter.deleteMany!;
    harness.adapter.deleteMany = (resource, selection) =>
      deleteMany(
        resource,
        selection.kind === "query"
          ? { ...selection, query: { ...selection.query, filters: [] } }
          : selection,
      );
    await expect(assertAdapterContract(harness)).rejects.toThrow(/deleteMany/);
  });
  it("should_return_link_pagination_when_shape_backend_uses_headers", async () => {
    const harness = shapeHarness();
    const result = await harness.adapter.list(harness.resource, {
      ...QUERY,
      page: { kind: "offset", page: 1, perPage: 1 },
    });
    expect(result.pagination?.next).toEqual({ kind: "offset", page: 2, perPage: 1 });
  });

  it("should_decode_composite_keys_when_shape_backend_returns_wire_records", async () => {
    const harness = shapeHarness();
    const result = await harness.adapter.list(harness.resource, QUERY);
    expect(result.items[0]?.["id"]).toBe("PT:1");
    expect(harness.wire?.records.length).toBe(3);
  });
  it("should_satisfy_contract_when_using_lumen_spec_and_native_bulk", async () => {
    const harness = lumenHarness();
    expect(harness.adapter.capabilities(harness.resource)).toMatchObject({
      bulk: "native",
      validateOnly: true,
    });
    await assertAdapterContract(harness);
    expect(await harness.observeState!()).toEqual([LUMEN_RECORDS[1], LUMEN_RECORDS[2]]);
  });

  it("should_satisfy_contract_when_resource_hooks_translate_irregular_api", async () => {
    const { harness } = irregularHarness();
    await assertAdapterContract(harness);
    expect(await harness.observeState!()).toEqual([irregular.widgets[2]]);
  });

  it("should_use_default_mapping_when_other_resource_has_custom_hooks", async () => {
    const { harness, fields, notes } = irregularHarness();
    await assertAdapterContract(harness);
    const resource = makeResource({
      name: "notes",
      path: "/notes",
      fields: fields.map((field) =>
        field.name === "id" ? { ...field, type: "integer", filterOps: ["in"] } : field,
      ),
    });
    await assertAdapterContract({
      mode: "fixture",
      adapter: harness.adapter,
      resource,
      getMany: largeLookup(irregular.notes),
      records: irregular.notes,
      missingId: 999,
      queries: [
        ...queries(irregular.notes),
        {
          query: {
            ...QUERY,
            filters: [{ field: "id", op: "in", value: [irregular.notes[0]!.id] }],
          },
          records: [irregular.notes[0]!],
        },
      ],
      writes: { create: { name: "Return", status: "draft" }, update: { name: "Return revised" } },
      observeState: notes.observeState,
      failures: notes.failures,
    });
    expect(notes.observeState()).toEqual([irregular.notes[2]]);
  });

  it("should_preserve_structured_values_when_shape_backend_uses_wire_codecs", async () => {
    const harness = shapeHarness();
    await assertAdapterContract(harness);
    expect(await harness.observeState!()).toEqual([shapes.wireRecords[2]]);
  });

  it("should_preserve_nested_ids_and_unknown_keys_when_shape_form_is_validated", () => {
    const { resource } = shapeHarness();
    const create = buildFormSchema(resource, "create");
    for (const record of shapes.records) {
      const writable: PlainRecord = { ...record };
      delete writable["id"];
      expect(create.safeParse(writable).data).toEqual(writable);
    }
    expect(create.safeParse(shapes.create).data).toEqual(shapes.create);
    expect(buildFormSchema(resource, "update").safeParse(shapes.update).data).toEqual(
      shapes.update,
    );
  });

  it("should_reject_contract_when_list_params_use_wrong_pagination_dialect", async () => {
    const { harness } = irregularHarness({ listParams: undefined });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/list/);
  });

  it("should_reject_contract_when_wire_records_are_not_decoded", async () => {
    const { harness } = irregularHarness({ decode: undefined });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/list/);
  });

  it("should_reject_contract_when_canonical_writes_are_not_encoded", async () => {
    const { harness } = irregularHarness({ encode: undefined });
    await expect(assertAdapterContract(harness)).rejects.toThrow(/validate.create/);
  });

  it("should_reject_validation_when_server_confirms_persisted_data", async () => {
    await expect(assertAdapterContract(lumenHarness(true))).rejects.toThrow(
      /validate.create.*persist/,
    );
  });

  it("should_reject_contract_when_adapter_changes_cents_into_decimal_money", async () => {
    const harness = shapeHarness();
    const list = harness.adapter.list;
    harness.adapter.list = async (resource, query) => {
      const result = await list(resource, query);
      return {
        ...result,
        items: result.items.map((record) => ({
          ...record,
          price_cents: Number(record["price_cents"]) / 100,
        })),
      };
    };
    await expect(assertAdapterContract(harness)).rejects.toThrow(/list/);
  });

  it("should_reject_contract_when_adapter_loses_embedded_pivot", async () => {
    const harness = shapeHarness();
    const get = harness.adapter.get;
    harness.adapter.get = async (resource, id) => {
      const record = await get(resource, id);
      const tags = record["tags"] as { id: number; name: string; pivot: unknown }[];
      return { ...record, tags: tags.map(({ id, name }) => ({ id, name })) };
    };
    await expect(assertAdapterContract(harness)).rejects.toThrow(/get/);
  });
});
